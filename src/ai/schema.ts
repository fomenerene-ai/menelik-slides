import { z } from 'zod';
import { CHART_TYPES, LAYOUTS, TRANSITIONS, uid, type Slide } from '../core/model';

// Schéma plat pour les sorties structurées : chaque champ existe toujours, à null quand inutile.
// Pas de contraintes numériques (min, max) : non garanties par les sorties structurées.

const Column = z.object({ heading: z.string(), bullets: z.array(z.string()) });

export const AiSlideSchema = z.object({
  layout: z.enum(LAYOUTS),
  title: z.string(),
  subtitle: z.string().nullable(),
  bullets: z.array(z.string()).nullable(),
  left: Column.nullable(),
  right: Column.nullable(),
  quote: z.object({ text: z.string(), author: z.string() }).nullable(),
  stats: z.array(z.object({ value: z.string(), label: z.string() })).nullable(),
  chart: z
    .object({
      type: z.enum(CHART_TYPES),
      labels: z.array(z.string()),
      series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })),
      unit: z.string().nullable(),
    })
    .nullable(),
  timeline: z.array(z.object({ date: z.string(), label: z.string() })).nullable(),
  quiz: z
    .object({
      question: z.string(),
      options: z.array(z.string()),
      answer: z.number().int(),
      explanation: z.string().nullable(),
    })
    .nullable(),
  poll: z.object({ question: z.string(), options: z.array(z.string()) }).nullable(),
  imageCaption: z.string().nullable(),
  notes: z.string(),
  transition: z.enum(TRANSITIONS),
  build: z.boolean(),
});
export type AiSlide = z.infer<typeof AiSlideSchema>;

export const AiDeckSchema = z.object({
  title: z.string(),
  slides: z.array(AiSlideSchema),
});
export type AiDeck = z.infer<typeof AiDeckSchema>;

export const AiOneSlideSchema = z.object({ slide: AiSlideSchema });

/** Convertit une slide IA en slide de l'app, en corrigeant les incohérences courantes. */
export function toSlide(a: AiSlide, keepId?: string): Slide {
  const s: Slide = {
    id: keepId ?? uid(),
    layout: a.layout,
    title: a.title,
    transition: a.transition,
    build: a.build,
    notes: a.notes,
  };
  if (a.subtitle) s.subtitle = a.subtitle;
  if (a.bullets?.length) s.bullets = a.bullets;
  if (a.left) s.left = a.left;
  if (a.right) s.right = a.right;
  if (a.quote) s.quote = a.quote;
  if (a.stats?.length) s.stats = a.stats.slice(0, 4);
  if (a.chart && a.chart.labels.length) {
    const n = a.chart.labels.length;
    s.chart = {
      type: a.chart.type,
      labels: a.chart.labels,
      series: a.chart.series
        .filter((x) => x.values.length)
        .map((x) => ({ name: x.name, values: Array.from({ length: n }, (_, i) => x.values[i] ?? 0) })),
      ...(a.chart.unit ? { unit: a.chart.unit } : {}),
    };
    if (s.chart.type === 'pie') s.chart.series = s.chart.series.slice(0, 1);
  }
  if (a.timeline?.length) s.timeline = a.timeline.slice(0, 6);
  if (a.quiz && a.quiz.options.length >= 2) {
    const answer = Math.min(Math.max(0, a.quiz.answer), a.quiz.options.length - 1);
    s.quiz = { question: a.quiz.question, options: a.quiz.options.slice(0, 6), answer };
    if (a.quiz.explanation) s.quiz.explanation = a.quiz.explanation;
  }
  if (a.poll && a.poll.options.length >= 2) s.poll = { question: a.poll.question, options: a.poll.options.slice(0, 6) };
  if (a.imageCaption) s.imageCaption = a.imageCaption;
  // Une mise en page sans son contenu devient une slide à puces lisible.
  const missing =
    (s.layout === 'chart' && !s.chart) ||
    (s.layout === 'quiz' && !s.quiz) ||
    (s.layout === 'poll' && !s.poll) ||
    (s.layout === 'stats' && !s.stats) ||
    (s.layout === 'timeline' && !s.timeline) ||
    (s.layout === 'quote' && !s.quote) ||
    (s.layout === 'twoColumns' && !(s.left && s.right));
  if (missing) s.layout = 'bullets';
  return s;
}

/** Slide de l'app vers le format IA (pour la réécriture d'une slide). */
export function fromSlide(s: Slide): AiSlide {
  return {
    layout: s.layout,
    title: s.title,
    subtitle: s.subtitle ?? null,
    bullets: s.bullets ?? null,
    left: s.left ?? null,
    right: s.right ?? null,
    quote: s.quote ?? null,
    stats: s.stats ?? null,
    chart: s.chart ? { ...s.chart, unit: s.chart.unit ?? null } : null,
    timeline: s.timeline ?? null,
    quiz: s.quiz ? { ...s.quiz, explanation: s.quiz.explanation ?? null } : null,
    poll: s.poll ?? null,
    imageCaption: s.imageCaption ?? null,
    notes: s.notes ?? '',
    transition: s.transition,
    build: s.build,
  };
}
