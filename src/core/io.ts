import { z } from 'zod';
import { uid, type Deck } from './model';
import { isV2, upgrade } from './migrate';

export const FILE_FORMAT = 'menelik-slides/2';

const V1 = z.object({ title: z.string(), slides: z.array(z.object({ layout: z.string() }).passthrough()).min(1) }).passthrough();
const V2 = z
  .object({
    version: z.literal(2),
    title: z.string(),
    themeId: z.string(),
    frames: z.array(z.object({ id: z.string(), blocks: z.array(z.object({ id: z.string(), type: z.string() }).passthrough()) }).passthrough()).min(1),
    path: z.array(z.string()),
  })
  .passthrough();

export function deckToJson(deck: Deck): string {
  return JSON.stringify({ format: FILE_FORMAT, deck }, null, 2);
}

/** Lit un fichier exporté (V1 ou V2) ; renvoie un nouveau deck ou lève une erreur lisible. */
export function deckFromJson(text: string, opts?: { keepId?: boolean }): Deck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Fichier illisible : ce n’est pas du JSON.');
  }
  const body = (raw as { deck?: unknown })?.deck ?? raw;
  const ok = isV2(body) ? V2.safeParse(body).success : V1.safeParse(body).success;
  if (!ok) throw new Error('Ce fichier n’est pas une présentation Menelik Slides valide.');
  const d = upgrade(body);
  const now = Date.now();
  // Identifiants de frames conservés pour garder les liens et le parcours.
  if (opts?.keepId && typeof d.id === 'string' && d.id) return { ...d, canvas: d.canvas ?? { elements: [] }, createdAt: d.createdAt || now, updatedAt: d.updatedAt || now };
  return { ...d, id: uid(), canvas: d.canvas ?? { elements: [] }, createdAt: now, updatedAt: now };
}
