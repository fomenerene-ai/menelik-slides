import { z } from 'zod';
import { CHART_TYPES, block, newFrame, uid, type Block, type Frame } from '../core/model';
import { sanitize } from '../core/rich';
import { ICON_NAMES } from '../ui/icons';
import type { Arrangement } from '../core/arrange';

// Schéma des sorties structurées. Champs toujours présents (null quand inutiles),
// pas de contraintes numériques (non garanties) : les bornes sont appliquées à la conversion.

// Nom d'icône libre : une énumération de 147 valeurs rend la grammaire compilée trop grosse
// (erreur 400 « compiled grammar is too large »). La liste est dans la consigne, `icon()` corrige.
const Icon = z.string();

const AiBlock = z.union([
  z.object({ type: z.literal('heading'), text: z.string(), level: z.enum(['1', '2', '3']), kicker: z.string().nullable() }),
  z.object({ type: z.literal('text'), text: z.string(), size: z.enum(['sm', 'md', 'lg']) }),
  z.object({ type: z.literal('bullets'), items: z.array(z.string()), style: z.enum(['dot', 'check', 'arrow', 'number']) }),
  z.object({ type: z.literal('cards'), variant: z.enum(['cards', 'icons', 'numbered', 'compare', 'minimal']), items: z.array(z.object({ icon: Icon, title: z.string(), text: z.string() })) }),
  z.object({ type: z.literal('stats'), variant: z.enum(['big', 'ring', 'bar']), items: z.array(z.object({ value: z.string(), label: z.string() })) }),
  z.object({
    type: z.literal('chart'),
    chartType: z.enum(CHART_TYPES),
    labels: z.array(z.string()),
    series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })),
    unit: z.string().nullable(),
  }),
  z.object({ type: z.literal('timeline'), variant: z.enum(['horizontal', 'vertical']), items: z.array(z.object({ date: z.string(), label: z.string(), text: z.string().nullable() })) }),
  z.object({ type: z.literal('diagram'), kind: z.enum(['process', 'cycle', 'pyramid', 'funnel', 'matrix', 'venn']), items: z.array(z.object({ label: z.string(), text: z.string().nullable() })) }),
  z.object({ type: z.literal('quote'), text: z.string(), author: z.string(), role: z.string().nullable() }),
  z.object({ type: z.literal('callout'), text: z.string(), tone: z.enum(['info', 'key', 'success', 'warning']) }),
  z.object({ type: z.literal('table'), rows: z.array(z.array(z.string())) }),
  z.object({ type: z.literal('quiz'), question: z.string(), options: z.array(z.string()), answer: z.number().int(), explanation: z.string().nullable() }),
  z.object({ type: z.literal('poll'), question: z.string(), options: z.array(z.string()) }),
  z.object({ type: z.literal('image'), idea: z.string() }),
]);
export type AiBlock = z.infer<typeof AiBlock>;

export const AiFrameSchema = z.object({
  layout: z.enum(['stack', 'center', 'split', 'cover']),
  shape: z.enum(['rect', 'circle']),
  tone: z.enum(['default', 'soft', 'hero']),
  valign: z.enum(['top', 'center']),
  blocks: z.array(AiBlock),
  /** Description de l'image idéale (split, cover), sinon null. */
  imageIdea: z.string().nullable(),
  notes: z.string(),
  build: z.boolean(),
});
export type AiFrame = z.infer<typeof AiFrameSchema>;

export const AiDeckSchema = z.object({
  title: z.string(),
  arrangement: z.enum(['row', 'zigzag', 'grid', 'spiral', 'topics']),
  frames: z.array(AiFrameSchema),
});
export type AiDeck = z.infer<typeof AiDeckSchema>;

export const AiOneFrameSchema = z.object({ frame: AiFrameSchema });

const clip = <T,>(a: T[], n: number) => a.slice(0, n);
const rich = (s: string) => sanitize(s);
const icon = (s: string) => ((ICON_NAMES as string[]).includes(s) ? s : 'Sparkles');

/** Bloc IA vers bloc de l'app (null si inutilisable). */
export function toBlock(a: AiBlock): Block | null {
  switch (a.type) {
    case 'heading':
      return block('heading', { text: rich(a.text), level: Number(a.level) as 1 | 2 | 3, ...(a.kicker ? { kicker: a.kicker } : {}) });
    case 'text':
      return a.text.trim() ? block('text', { text: rich(a.text), size: a.size }) : null;
    case 'bullets':
      return a.items.length ? block('bullets', { items: clip(a.items, 7).map(rich), style: a.style }) : null;
    case 'cards':
      return a.items.length ? block('cards', { variant: a.variant, items: clip(a.items, 6).map((i) => ({ icon: icon(i.icon), title: i.title, text: rich(i.text) })) }) : null;
    case 'stats':
      return a.items.length ? block('stats', { variant: a.variant, items: clip(a.items, 4) }) : null;
    case 'chart': {
      const n = a.labels.length;
      if (!n || !a.series.length) return null;
      const pie = a.chartType === 'pie' || a.chartType === 'donut';
      const series = clip(a.series, pie ? 1 : 4).map((s) => ({ name: s.name, values: Array.from({ length: n }, (_, i) => s.values[i] ?? 0) }));
      return block('chart', { chart: { type: a.chartType, labels: clip(a.labels, 12), series, ...(a.unit ? { unit: a.unit } : {}) } });
    }
    case 'timeline':
      return a.items.length ? block('timeline', { variant: a.variant, items: clip(a.items, 6).map((i) => ({ date: i.date, label: i.label, ...(i.text ? { text: i.text } : {}) })) }) : null;
    case 'diagram': {
      const max = a.kind === 'matrix' ? 4 : a.kind === 'venn' ? 3 : 6;
      return a.items.length >= 2 ? block('diagram', { kind: a.kind, items: clip(a.items, max).map((i) => ({ label: i.label, ...(i.text ? { text: i.text } : {}) })) }) : null;
    }
    case 'quote':
      return block('quote', { text: a.text, author: a.author, ...(a.role ? { role: a.role } : {}) });
    case 'callout':
      return block('callout', { text: rich(a.text), tone: a.tone });
    case 'table': {
      const rows = clip(a.rows.filter((r) => r.length), 8);
      const cols = Math.min(6, Math.max(0, ...rows.map((r) => r.length)));
      return rows.length && cols ? block('table', { header: true, rows: rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? '')) }) : null;
    }
    case 'quiz': {
      const options = clip(a.options, 6);
      if (options.length < 2) return null;
      const answer = Math.min(Math.max(0, a.answer), options.length - 1);
      return block('quiz', { quiz: { question: a.question, options, answer, ...(a.explanation ? { explanation: a.explanation } : {}) } });
    }
    case 'poll':
      return a.options.length >= 2 ? block('poll', { poll: { question: a.question, options: clip(a.options, 6) } }) : null;
    case 'image':
      // Emplacement d'image : la légende décrit l'image idéale (à remplacer).
      return block('image', { src: '', fit: 'cover', caption: a.idea, alt: a.idea });
  }
}

/** Frame IA vers frame de l'app (identifiant conservé pour une réécriture). */
export function toFrame(a: AiFrame, keep?: Frame): Frame {
  const blocks = a.blocks.map(toBlock).filter((b): b is Block => !!b);
  const base = keep ? { ...keep } : newFrame();
  const f: Frame = {
    ...base,
    id: keep?.id ?? uid(),
    layout: a.shape === 'circle' && (a.layout === 'split' || a.layout === 'cover') ? 'center' : a.layout,
    shape: keep?.shape === 'invisible' ? 'invisible' : a.shape,
    tone: a.tone,
    valign: a.valign,
    blocks: blocks.length ? blocks : [block('heading', { text: 'Sans titre', level: 2 })],
    notes: a.notes,
    build: a.build,
  };
  if (a.imageIdea && (f.layout === 'split' || f.layout === 'cover') && !f.media) f.mediaIdea = a.imageIdea;
  if (keep) {
    f.elements = keep.elements;
    if (keep.media) f.media = keep.media;
    // Les liens de navigation ajoutés à la main sont conservés.
    const links = keep.blocks.filter((b) => b.type === 'buttons');
    // Les images déjà choisies sont réattribuées dans l'ordre.
    const srcs = keep.blocks.flatMap((b) => (b.type === 'image' && b.src ? [b.src] : []));
    f.blocks = f.blocks.map((b) => (b.type === 'image' && !b.src && srcs.length ? { ...b, src: srcs.shift() ?? '' } : b));
    f.blocks = [...f.blocks, ...links];
  }
  return f;
}

/** Frame de l'app vers le format IA (réécriture). */
export function fromFrame(f: Frame): AiFrame {
  const blocks: AiBlock[] = [];
  for (const b of f.blocks) {
    switch (b.type) {
      case 'heading':
        blocks.push({ type: 'heading', text: b.text, level: String(b.level) as '1' | '2' | '3', kicker: b.kicker ?? null });
        break;
      case 'text':
        blocks.push({ type: 'text', text: b.text, size: b.size });
        break;
      case 'bullets':
        blocks.push({ type: 'bullets', items: b.items, style: b.style });
        break;
      case 'cards':
        blocks.push({ type: 'cards', variant: b.variant, items: b.items.map((i) => ({ icon: icon(i.icon ?? 'Sparkles'), title: i.title, text: i.text })) });
        break;
      case 'stats':
        blocks.push({ type: 'stats', variant: b.variant, items: b.items });
        break;
      case 'chart':
        blocks.push({ type: 'chart', chartType: b.chart.type, labels: b.chart.labels, series: b.chart.series, unit: b.chart.unit ?? null });
        break;
      case 'timeline':
        blocks.push({ type: 'timeline', variant: b.variant, items: b.items.map((i) => ({ ...i, text: i.text ?? null })) });
        break;
      case 'diagram':
        blocks.push({ type: 'diagram', kind: b.kind, items: b.items.map((i) => ({ ...i, text: i.text ?? null })) });
        break;
      case 'quote':
        blocks.push({ type: 'quote', text: b.text, author: b.author, role: b.role ?? null });
        break;
      case 'callout':
        blocks.push({ type: 'callout', text: b.text, tone: b.tone });
        break;
      case 'table':
        blocks.push({ type: 'table', rows: b.rows });
        break;
      case 'quiz':
        blocks.push({ type: 'quiz', question: b.quiz.question, options: b.quiz.options, answer: b.quiz.answer, explanation: b.quiz.explanation ?? null });
        break;
      case 'poll':
        blocks.push({ type: 'poll', question: b.poll.question, options: b.poll.options });
        break;
      case 'image':
        blocks.push({ type: 'image', idea: b.caption ?? b.alt ?? 'image' });
        break;
      default:
        break;
    }
  }
  return {
    layout: f.layout,
    shape: f.shape === 'circle' ? 'circle' : 'rect',
    tone: f.tone,
    valign: f.valign,
    blocks,
    imageIdea: null,
    notes: f.notes,
    build: f.build,
  };
}

export function toArrangement(a: AiDeck['arrangement']): Arrangement {
  return a;
}
