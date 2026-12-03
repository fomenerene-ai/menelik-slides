// Opérations pures sur une présentation V2 (testées unitairement).
import { uid, type Block, type Credit, type Deck, type Elem, type Frame } from './model';
import { nextSlot } from './arrange';

export function mapFrame(d: Deck, id: string, fn: (f: Frame) => Frame): Deck {
  return { ...d, frames: d.frames.map((f) => (f.id === id ? fn(f) : f)) };
}

export function mapBlock(d: Deck, frameId: string, blockId: string, fn: (b: Block) => Block): Deck {
  return mapFrame(d, frameId, (f) => ({ ...f, blocks: f.blocks.map((b) => (b.id === blockId ? fn(b) : b)) }));
}

/** frameId null = élément posé sur la toile. */
export function mapElems(d: Deck, frameId: string | null, fn: (els: Elem[]) => Elem[]): Deck {
  if (frameId === null) return { ...d, canvas: { ...d.canvas, elements: fn(d.canvas.elements) } };
  return mapFrame(d, frameId, (f) => ({ ...f, elements: fn(f.elements) }));
}

export function patchElems(d: Deck, frameId: string | null, ids: string[], patch: (e: Elem) => Partial<Elem>): Deck {
  const set = new Set(ids);
  return mapElems(d, frameId, (els) => els.map((e) => (set.has(e.id) ? { ...e, ...patch(e) } : e)));
}

/** Ajoute une frame après `afterId` dans le parcours, à côté d'elle sur la toile. */
export function addFrame(d: Deck, f: Frame, afterId?: string, place = true): Deck {
  const slot = place ? nextSlot(d, afterId) : { x: f.x, y: f.y };
  const ref = d.frames.find((x) => x.id === afterId);
  const frame = place ? { ...f, ...slot, w: ref && ref.shape === 'rect' ? ref.w : f.w } : f;
  const path = [...d.path];
  const at = afterId ? path.lastIndexOf(afterId) : -1;
  path.splice(at >= 0 ? at + 1 : path.length, 0, frame.id);
  return { ...d, frames: [...d.frames, frame], path };
}

export function removeFrame(d: Deck, id: string): Deck {
  const stripLinks = (f: Frame): Frame => ({
    ...f,
    blocks: f.blocks.map((b) => (b.type === 'buttons' ? { ...b, items: b.items.filter((i) => i.targetId !== id) } : b)),
    elements: f.elements.map((e) => (e.link === id ? { ...e, link: undefined } : e)),
  });
  const path = d.path.filter((p) => p !== id).filter((p, i, a) => i === 0 || p !== a[i - 1]);
  return { ...d, frames: d.frames.filter((f) => f.id !== id).map(stripLinks), path };
}

export function duplicateFrame(d: Deck, id: string): { deck: Deck; newId: string } {
  const f = d.frames.find((x) => x.id === id);
  if (!f) return { deck: d, newId: id };
  const copy: Frame = {
    ...structuredClone(f),
    id: uid(),
    blocks: f.blocks.map((b) => ({ ...structuredClone(b), id: uid() })),
    elements: f.elements.map((e) => ({ ...structuredClone(e), id: uid() })),
  };
  return { deck: addFrame(d, copy, id), newId: copy.id };
}

/** Déplace une étape du parcours. */
export function movePath(d: Deck, from: number, to: number): Deck {
  if (to < 0 || to >= d.path.length || from === to) return d;
  const path = [...d.path];
  const [x] = path.splice(from, 1);
  if (x) path.splice(to, 0, x);
  return { ...d, path };
}

export function moveBlock(d: Deck, frameId: string, blockId: string, delta: number): Deck {
  return mapFrame(d, frameId, (f) => {
    const i = f.blocks.findIndex((b) => b.id === blockId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= f.blocks.length) return f;
    const blocks = [...f.blocks];
    const [b] = blocks.splice(i, 1);
    if (b) blocks.splice(j, 0, b);
    return { ...f, blocks };
  });
}

export function insertBlock(d: Deck, frameId: string, b: Block, afterId?: string): Deck {
  return mapFrame(d, frameId, (f) => {
    const blocks = [...f.blocks];
    const i = afterId ? blocks.findIndex((x) => x.id === afterId) : -1;
    blocks.splice(i >= 0 ? i + 1 : blocks.length, 0, b);
    return { ...f, blocks };
  });
}

export function removeBlock(d: Deck, frameId: string, blockId: string): Deck {
  return mapFrame(d, frameId, (f) => ({ ...f, blocks: f.blocks.filter((b) => b.id !== blockId) }));
}

export function duplicateBlock(d: Deck, frameId: string, blockId: string): Deck {
  const f = d.frames.find((x) => x.id === frameId);
  const b = f?.blocks.find((x) => x.id === blockId);
  if (!b) return d;
  return insertBlock(d, frameId, { ...structuredClone(b), id: uid() }, blockId);
}

/** Ordre d'empilement : avant-plan (+1) ou arrière-plan (-1), extrêmes avec ±Infinity. */
export function reorderElems(d: Deck, frameId: string | null, ids: string[], dir: number): Deck {
  return mapElems(d, frameId, (els) => {
    const set = new Set(ids);
    const sel = els.filter((e) => set.has(e.id));
    const rest = els.filter((e) => !set.has(e.id));
    if (dir === Infinity) return [...rest, ...sel];
    if (dir === -Infinity) return [...sel, ...rest];
    const out = [...els];
    const idxs = out.map((e, i) => (set.has(e.id) ? i : -1)).filter((i) => i >= 0);
    const order = dir > 0 ? idxs.reverse() : idxs;
    for (const i of order) {
      const j = i + (dir > 0 ? 1 : -1);
      if (j < 0 || j >= out.length || set.has(out[j]?.id ?? '')) continue;
      [out[i], out[j]] = [out[j] as Elem, out[i] as Elem];
    }
    return out;
  });
}

/** Ordre des frames dans le parcours, sans doublon, puis frames hors parcours. */
export function orderedFrames(d: Deck): { inPath: Frame[]; outside: Frame[] } {
  const seen = new Set<string>();
  const inPath: Frame[] = [];
  for (const id of d.path) {
    if (seen.has(id)) continue;
    const f = d.frames.find((x) => x.id === id);
    if (f) {
      seen.add(id);
      inPath.push(f);
    }
  }
  return { inPath, outside: d.frames.filter((f) => !seen.has(f.id)) };
}

/** Image choisie (fichier, bibliothèque, Unsplash, IA) avec sa mention éventuelle. */
export interface PickedImage {
  src: string;
  alt?: string;
  credit?: Credit;
}

/** Remplit un bloc image ; la légende provisoire (idée de l'IA) disparaît. */
export function withImage(b: Block, p: PickedImage): Block {
  if (b.type !== 'image') return b;
  const { credit: _old, ...rest } = b;
  const idea = !!b.caption && b.caption === b.alt;
  return { ...rest, src: p.src, alt: p.alt || b.alt || '', ...(idea ? { caption: '' } : {}), ...(p.credit ? { credit: p.credit } : {}) };
}

export function withMedia(f: Frame, p: PickedImage): Frame {
  const { mediaCredit: _c, mediaIdea: _i, ...rest } = f;
  return { ...rest, media: p.src, ...(p.credit ? { mediaCredit: p.credit } : {}) };
}
