import type { Deck as DeckV1, Slide as SlideV1 } from './model-v1';
import { block, newFrame, uid, type Block, type Deck, type Frame } from './model';
import { plainToRich } from './rich';
import { arrange } from './arrange';

const THEME_MAP: Record<string, string> = { corporate: 'corporate', academic: 'academie', dark: 'minuit', brand: 'brand' };

function slideToFrame(s: SlideV1): Frame {
  const blocks: Block[] = [];
  const h = (text: string, level: 1 | 2 | 3 = 2, kicker?: string) => {
    if (text) blocks.push(block('heading', { text: plainToRich(text), level, ...(kicker ? { kicker } : {}) }));
  };
  const f: Partial<Frame> = { id: s.id, notes: s.notes ?? '', build: s.build, transition: s.transition === 'zoom' ? 'auto' : s.transition };
  switch (s.layout) {
    case 'title':
    case 'closing':
      h(s.title, 1);
      if (s.subtitle) blocks.push(block('text', { text: plainToRich(s.subtitle), size: 'lg' }));
      Object.assign(f, { layout: 'center', tone: 'hero' });
      break;
    case 'section':
      h(s.title, 1, 'Partie');
      if (s.subtitle) blocks.push(block('text', { text: plainToRich(s.subtitle), size: 'lg' }));
      Object.assign(f, { layout: 'center', tone: 'hero' });
      break;
    case 'agenda':
      h(s.title);
      blocks.push(block('bullets', { items: (s.bullets ?? []).map(plainToRich), style: 'number' }));
      break;
    case 'bullets':
      h(s.title);
      if (s.subtitle) blocks.push(block('text', { text: plainToRich(s.subtitle), size: 'md' }));
      blocks.push(block('bullets', { items: (s.bullets ?? []).map(plainToRich), style: 'dot' }));
      if (s.image) Object.assign(f, { layout: 'split', media: s.image });
      break;
    case 'twoColumns':
      h(s.title);
      blocks.push(
        block('cards', {
          variant: 'compare',
          items: [s.left, s.right].map((c) => ({ title: c?.heading ?? '', text: (c?.bullets ?? []).map(plainToRich).join('<br>') })),
        }),
      );
      break;
    case 'image':
      h(s.title);
      blocks.push(block('image', { src: s.image ?? '', fit: 'contain', ...(s.imageCaption ? { caption: s.imageCaption } : {}) }));
      break;
    case 'quote':
      if (s.title) h(s.title, 3);
      blocks.push(block('quote', { text: s.quote?.text ?? '', author: s.quote?.author ?? '' }));
      f.layout = 'center';
      break;
    case 'stats':
      h(s.title);
      blocks.push(block('stats', { items: s.stats ?? [], variant: 'big' }));
      break;
    case 'chart':
      h(s.title);
      if (s.chart) blocks.push(block('chart', { chart: { ...s.chart } }));
      break;
    case 'timeline':
      h(s.title);
      blocks.push(block('timeline', { items: s.timeline ?? [], variant: 'horizontal' }));
      break;
    case 'quiz':
      if (s.quiz) blocks.push(block('quiz', { quiz: s.quiz }));
      break;
    case 'poll':
      if (s.poll) blocks.push(block('poll', { poll: s.poll }));
      break;
    case 'video':
      h(s.title);
      blocks.push(block('video', { url: s.video ?? '' }));
      break;
  }
  if (s.links?.length) blocks.push(block('buttons', { items: s.links.map((l) => ({ label: l.label, targetId: l.targetId })) }));
  return newFrame({ ...f, blocks });
}

export function isV2(x: unknown): x is Deck {
  return !!x && typeof x === 'object' && (x as { version?: unknown }).version === 2;
}

/** Convertit une présentation V1 (slides) en V2 (toile + blocs). */
export function migrateV1(d: DeckV1): Deck {
  const frames = d.slides.map(slideToFrame);
  const deck: Deck = {
    id: d.id ?? uid(),
    version: 2,
    title: d.title,
    themeId: THEME_MAP[d.themeId] ?? 'corporate',
    ...(d.footer ? { footer: d.footer } : {}),
    frames,
    path: frames.map((f) => f.id),
    canvas: { elements: [] },
    createdAt: d.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  };
  return arrange(deck, 'row');
}

export function upgrade(x: unknown): Deck {
  return isV2(x) ? x : migrateV1(x as DeckV1);
}
