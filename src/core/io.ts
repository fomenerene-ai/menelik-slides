import { z } from 'zod';
import { LAYOUTS, TRANSITIONS, CHART_TYPES, uid, type Deck } from './model';

// Validation souple des fichiers importés : champs inconnus ignorés, champs requis vérifiés.
const SlideIn = z
  .object({
    id: z.string().optional(),
    layout: z.enum(LAYOUTS),
    title: z.string().default(''),
    transition: z.enum(TRANSITIONS).default('fade'),
    build: z.boolean().default(false),
    chart: z
      .object({ type: z.enum(CHART_TYPES), labels: z.array(z.string()), series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })) })
      .passthrough()
      .optional(),
  })
  .passthrough();

const DeckIn = z.object({
  title: z.string(),
  themeId: z.enum(['corporate', 'academic', 'dark', 'brand']).default('corporate'),
  footer: z.string().optional(),
  slides: z.array(SlideIn).min(1),
});

export const FILE_FORMAT = 'menelik-slides/1';

export function deckToJson(deck: Deck): string {
  return JSON.stringify({ format: FILE_FORMAT, deck }, null, 2);
}

/** Lit un fichier exporté ; renvoie un nouveau deck (nouvel identifiant) ou lève une erreur lisible. */
export function deckFromJson(text: string): Deck {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Fichier illisible : ce n’est pas du JSON.');
  }
  const body = (raw as { deck?: unknown })?.deck ?? raw;
  const parsed = DeckIn.safeParse(body);
  if (!parsed.success) throw new Error('Ce fichier n’est pas une présentation Menelik Slides valide.');
  const d = parsed.data;
  // Les identifiants de slides sont conservés pour garder les liens internes.
  const slides = d.slides.map((s) => ({ ...s, id: s.id ?? uid() })) as Deck['slides'];
  const now = Date.now();
  return { id: uid(), title: d.title, themeId: d.themeId, ...(d.footer ? { footer: d.footer } : {}), slides, createdAt: now, updatedAt: now };
}
