import { FRAME_W, frameHeight, newFrame, type Deck, type Frame } from './model';

export type Arrangement = 'row' | 'grid' | 'spiral' | 'topics' | 'zigzag';

export const ARRANGEMENT_LABELS: Record<Arrangement, string> = {
  row: 'En ligne',
  zigzag: 'Vague',
  grid: 'Grille',
  spiral: 'Spirale',
  topics: 'Thèmes (Prezi)',
};

const GAP = 260;

/**
 * Dispose les frames du parcours sur la toile. « topics » regroupe chaque section
 * (frame dont le premier bloc est un titre de niveau 1 ou un ton « hero ») dans une bulle ronde,
 * avec ses frames enfants à l'intérieur : la présentation zoome dans chaque thème.
 * Renvoie un nouveau deck (les frames ajoutées par « topics » sont des ronds de section).
 */
export function arrange(deck: Deck, mode: Arrangement): Deck {
  const order = deck.path.map((id) => deck.frames.find((f) => f.id === id)).filter((f): f is Frame => !!f);
  const seen = new Set<string>();
  const list = order.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
  const others = deck.frames.filter((f) => !seen.has(f.id) && f.shape !== 'invisible');
  const all = [...list, ...others].filter((f) => f.shape !== 'invisible');
  const keep = (f: Frame, p: Partial<Frame>) => ({ ...f, rot: 0, w: FRAME_W, ...p });

  if (mode === 'topics') return topics(deck, all);

  const placed = all.map((f, i) => {
    switch (mode) {
      case 'row':
        return keep(f, { x: i * (FRAME_W + GAP), y: 0 });
      case 'zigzag':
        return keep(f, { x: i * (FRAME_W + GAP), y: i % 2 ? 520 : -520, rot: i % 2 ? 3 : -3 });
      case 'grid': {
        const cols = Math.ceil(Math.sqrt(all.length));
        return keep(f, { x: (i % cols) * (FRAME_W + GAP), y: Math.floor(i / cols) * (720 + GAP) });
      }
      case 'spiral': {
        const a = i * 0.9;
        const r = 900 + i * 420;
        return keep(f, { x: Math.cos(a) * r - FRAME_W / 2, y: Math.sin(a) * r - 360, rot: ((a * 180) / Math.PI) % 12 - 6 });
      }
    }
  });
  const ids = new Set(placed.map((f) => f.id));
  const invisible = deck.frames.filter((f) => f.shape === 'invisible' && !ids.has(f.id));
  // Les vues d'ensemble existantes sont recalculées pour englober la nouvelle disposition.
  const overview = invisible.map((f) => fitAround(f, placed));
  return { ...deck, frames: [...placed, ...overview] };
}

function isSection(f: Frame): boolean {
  const first = f.blocks[0];
  return f.tone === 'hero' || (first?.type === 'heading' && first.level === 1);
}

function topics(deck: Deck, all: Frame[]): Deck {
  if (all.length === 0) return deck;
  // Première frame = couverture, dernière = conclusion si « hero » ; le reste est groupé en thèmes.
  const cover = all[0] as Frame;
  const last = all.length > 2 && isSection(all[all.length - 1] as Frame) ? (all[all.length - 1] as Frame) : null;
  const body = all.slice(1, last ? -1 : undefined);
  const groups: { head: Frame | null; items: Frame[] }[] = [];
  for (const f of body) {
    if (isSection(f) || groups.length === 0) groups.push({ head: isSection(f) ? f : null, items: isSection(f) ? [] : [f] });
    else groups[groups.length - 1]?.items.push(f);
  }
  const n = groups.filter((g) => g.head).length;
  const R = 5200 + n * 700;
  const frames: Frame[] = [];
  const path: string[] = [];
  const coverW = 4200;
  frames.push({ ...cover, x: -coverW / 2, y: -frameHeight({ shape: 'rect', w: coverW }) / 2, w: coverW, rot: 0 });
  path.push(cover.id);
  const overview = newFrame({ shape: 'invisible', x: 0, y: 0, w: 1 });
  path.push(overview.id);
  const coverH = frameHeight({ shape: 'rect', w: coverW });
  const themed = groups.filter((g) => g.head);
  groups.forEach((g) => {
    if (!g.head) {
      // Frames d'introduction (avant la première section) : en ligne sous la couverture.
      const w = 1500;
      const gap = 200;
      const total = g.items.length * w + (g.items.length - 1) * gap;
      g.items.forEach((f, i) => {
        frames.push({ ...f, x: -total / 2 + i * (w + gap), y: coverH / 2 + 320, w, rot: 0 });
        path.push(f.id);
      });
      return;
    }
    const gi = themed.indexOf(g);
    const m = Math.max(1, themed.length);
    const a = -Math.PI / 2 + (gi / m) * Math.PI * 2 + Math.PI / m;
    const cx = Math.cos(a) * R;
    const cy = Math.sin(a) * R;
    const k = g.items.length;
    const D = Math.max(3600, 2400 + Math.ceil(Math.sqrt(k)) * 1500);
    // Bulle ronde du thème : titre en haut, frames enfants dans la moitié basse.
    const bubble: Frame = { ...g.head, shape: 'circle', layout: 'center', valign: k ? 'top' : 'center', x: cx - D / 2, y: cy - D / 2, w: D, rot: 0 };
    frames.push(bubble);
    path.push(bubble.id);
    const cols = Math.max(1, Math.ceil(Math.sqrt(k)));
    const rows = Math.ceil(k / cols);
    const cw = Math.min(1100, (D * 0.5) / cols);
    const ch = (cw * 9) / 16;
    const gx = cw * 1.12;
    const gy = ch * 1.18;
    g.items.forEach((f, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rowCount = row === rows - 1 ? k - row * cols : cols;
      const x = cx - (rowCount * gx - (gx - cw)) / 2 + col * gx;
      const y = cy + D * 0.17 - ch / 2 + row * gy - ((rows - 1) * gy) / 2;
      frames.push({ ...f, x, y, w: cw, rot: 0 });
      path.push(f.id);
    });
    path.push(overview.id);
  });
  if (last) {
    const w = 3000;
    frames.push({ ...last, x: -w / 2, y: R + 4200, w, rot: 0 });
    path.push(last.id);
  } else path.pop();
  const ov = fitAround(overview, frames);
  frames.push(ov);
  const used = new Set(frames.map((f) => f.id));
  const rest = deck.frames.filter((f) => !used.has(f.id) && f.shape !== 'invisible');
  return { ...deck, frames: [...frames, ...rest], path };
}

/** Recadre une frame invisible pour englober toutes les autres (vue d'ensemble). */
export function fitAround(f: Frame, frames: Frame[]): Frame {
  const vis = frames.filter((x) => x.id !== f.id && x.shape !== 'invisible');
  if (!vis.length) return f;
  const b = bounds(vis);
  const pad = 0.08;
  let w = b.w * (1 + pad * 2);
  let h = b.h * (1 + pad * 2);
  if (w / h < 16 / 9) w = (h * 16) / 9;
  else h = (w * 9) / 16;
  return { ...f, rot: 0, w, x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2 };
}

export function bounds(frames: Frame[]): { x: number; y: number; w: number; h: number } {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const f of frames) {
    const h = frameHeight(f);
    // Boîte englobante approximative si rotation : on prend la diagonale.
    const r = (Math.abs(f.rot) * Math.PI) / 180;
    const bw = f.w * Math.cos(r) + h * Math.sin(r);
    const bh = f.w * Math.sin(r) + h * Math.cos(r);
    const cx = f.x + f.w / 2;
    const cy = f.y + h / 2;
    x0 = Math.min(x0, cx - bw / 2);
    y0 = Math.min(y0, cy - bh / 2);
    x1 = Math.max(x1, cx + bw / 2);
    y1 = Math.max(y1, cy + bh / 2);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: FRAME_W, h: 720 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Position libre à droite de la frame de référence (ou de la dernière). */
export function nextSlot(deck: Deck, afterId?: string): { x: number; y: number } {
  const ref = deck.frames.find((f) => f.id === afterId) ?? deck.frames.filter((f) => f.shape !== 'invisible').at(-1);
  if (!ref) return { x: 0, y: 0 };
  const w = ref.w;
  let x = ref.x + w + GAP * (w / FRAME_W);
  const y = ref.y;
  // Décale tant qu'une frame occupe déjà la place.
  for (let k = 0; k < 50 && deck.frames.some((f) => f.shape !== 'invisible' && Math.abs(f.x - x) < w * 0.6 && Math.abs(f.y - y) < frameHeight(ref) * 0.6); k++) x += w + GAP;
  return { x, y };
}
