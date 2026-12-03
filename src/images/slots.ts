// Emplacements d'images vides d'une présentation et application des images choisies (pur).
import { stripTags, type Deck, type Frame } from '../core/model';
import { mapBlock, mapFrame, orderedFrames, withImage, withMedia, type PickedImage } from '../core/ops';
import type { Ratio } from './sources';

export interface Slot {
  key: string;
  frameId: string;
  /** Bloc image, ou null pour l'image latérale ou de fond de la frame. */
  blockId: string | null;
  idea: string;
  ratio: Ratio;
  title: string;
}

const heading = (f: Frame) => {
  const h = f.blocks.find((b) => b.type === 'heading');
  return h?.type === 'heading' ? stripTags(h.text).trim() : '';
};

/** Emplacements vides du parcours, dans l'ordre de présentation. */
export function emptySlots(deck: Deck): Slot[] {
  const out: Slot[] = [];
  for (const f of orderedFrames(deck).inPath) {
    const title = heading(f);
    if ((f.layout === 'split' || f.layout === 'cover') && !f.media && f.shape !== 'circle') {
      out.push({ key: `${f.id}:media`, frameId: f.id, blockId: null, idea: f.mediaIdea || title || deck.title, ratio: f.layout === 'split' ? 'portrait' : 'landscape', title });
    }
    for (const b of f.blocks) {
      if (b.type === 'image' && !b.src) out.push({ key: `${f.id}:${b.id}`, frameId: f.id, blockId: b.id, idea: b.caption || b.alt || title || deck.title, ratio: 'landscape', title });
    }
  }
  return out;
}

export function applySlots(deck: Deck, slots: Slot[], picks: Map<string, PickedImage>): Deck {
  let d = deck;
  for (const s of slots) {
    const p = picks.get(s.key);
    if (!p) continue;
    d = s.blockId ? mapBlock(d, s.frameId, s.blockId, (b) => withImage(b, p)) : mapFrame(d, s.frameId, (f) => withMedia(f, p));
  }
  return d;
}

