// Modèle V2 : une présentation est une toile infinie (façon Prezi) sur laquelle sont posées
// des frames. Chaque frame contient des blocs intelligents mis en page automatiquement
// (façon Gamma) et un calque d'éléments libres. Le parcours (path) fixe l'ordre de visite.

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Texte riche : HTML restreint (b, i, u, mark, br). Voir core/rich.ts. */
export type Rich = string;

/** Couleur liée au thème (restylage automatique) ou valeur hexadécimale. */
export type ColorRef = 'primary' | 'accent' | 'text' | 'muted' | 'surface' | 'bg' | 'white' | 'black' | 'none' | `#${string}`;

export const CHART_TYPES = ['bar', 'hbar', 'line', 'area', 'pie', 'donut'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface Chart {
  type: ChartType;
  labels: string[];
  series: { name: string; values: number[] }[];
  unit?: string;
}

export interface Quiz {
  question: string;
  options: string[];
  answer: number;
  explanation?: string;
}

export interface Poll {
  question: string;
  options: string[];
}

export interface CardItem {
  icon?: string;
  title: string;
  text: Rich;
}

export type BulletStyle = 'dot' | 'check' | 'arrow' | 'number';
export type CardVariant = 'cards' | 'icons' | 'numbered' | 'compare' | 'minimal';
export type StatVariant = 'big' | 'ring' | 'bar';
export type DiagramKind = 'process' | 'cycle' | 'pyramid' | 'funnel' | 'matrix' | 'venn';
export type CalloutTone = 'info' | 'key' | 'success' | 'warning';

interface B<T extends string> {
  id: string;
  type: T;
}

export type Block =
  | (B<'heading'> & { text: Rich; level: 1 | 2 | 3; kicker?: string })
  | (B<'text'> & { text: Rich; size: 'sm' | 'md' | 'lg' })
  | (B<'bullets'> & { items: Rich[]; style: BulletStyle })
  | (B<'cards'> & { items: CardItem[]; variant: CardVariant })
  | (B<'stats'> & { items: { value: string; label: string }[]; variant: StatVariant })
  | (B<'chart'> & { chart: Chart })
  | (B<'timeline'> & { items: { date: string; label: string; text?: string }[]; variant: 'horizontal' | 'vertical' })
  | (B<'diagram'> & { kind: DiagramKind; items: { label: string; text?: string }[] })
  | (B<'quote'> & { text: string; author: string; role?: string })
  | (B<'callout'> & { text: Rich; tone: CalloutTone })
  | (B<'image'> & { src: string; caption?: string; fit: 'cover' | 'contain'; alt?: string; credit?: Credit })
  | (B<'video'> & { url: string })
  | (B<'table'> & { rows: string[][]; header: boolean })
  | (B<'quiz'> & { quiz: Quiz })
  | (B<'poll'> & { poll: Poll })
  | (B<'buttons'> & { items: { label: string; targetId: string }[] })
  | (B<'divider'>);

export type BlockType = Block['type'];
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;

export type ElemKind = 'text' | 'shape' | 'image' | 'icon' | 'line';
export type ShapeKind = 'rect' | 'round' | 'ellipse' | 'triangle' | 'diamond' | 'star' | 'blob' | 'arrow' | 'hexagon';

/** Élément libre : positionné au pixel dans une frame (coordonnées 1280 x 720) ou sur la toile. */
export interface Elem {
  id: string;
  kind: ElemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  text?: Rich;
  fontSize?: number;
  font?: 'heading' | 'body' | 'hand';
  bold?: boolean;
  align?: 'left' | 'center' | 'right';
  color?: ColorRef;
  shape?: ShapeKind;
  fill?: ColorRef;
  stroke?: ColorRef;
  strokeW?: number;
  opacity?: number;
  src?: string;
  radius?: number;
  icon?: string;
  arrowStart?: boolean;
  arrowEnd?: boolean;
  dash?: boolean;
  /** Clic en présentation : aller à cette frame. */
  link?: string;
}

/** Mention obligatoire d'une photo (Unsplash : photographe et lien vers son profil). */
export interface Credit {
  name: string;
  url: string;
  source: string;
}

export type FrameShape = 'rect' | 'circle' | 'invisible';
export type FrameLayout = 'stack' | 'center' | 'split' | 'cover';
export type FrameTone = 'default' | 'hero' | 'soft';
export type Transition = 'auto' | 'fade' | 'slide' | 'none';

export interface Frame {
  id: string;
  /** Position et taille sur la toile (unités monde). Hauteur = w x ratio. */
  x: number;
  y: number;
  w: number;
  rot: number;
  shape: FrameShape;
  layout: FrameLayout;
  side: 'left' | 'right';
  valign: 'top' | 'center';
  tone: FrameTone;
  /** Image latérale (split) ou de fond (cover). */
  media?: string;
  mediaCredit?: Credit;
  /** Image idéale décrite par l'IA, en attente d'être remplie. */
  mediaIdea?: string;
  overlay: number;
  decor: boolean;
  blocks: Block[];
  elements: Elem[];
  notes: string;
  build: boolean;
  transition: Transition;
}

/** Image de la bibliothèque d'une présentation (images importées, pages de PDF). */
export interface Asset {
  id: string;
  src: string;
  label: string;
}

export interface Rehearsal {
  at: number;
  totalMs: number;
  targetMs: number;
  /** Temps passé par frame (identifiant vers millisecondes). */
  perFrame: Record<string, number>;
}

export interface Deck {
  id: string;
  version: 2;
  title: string;
  themeId: string;
  footer?: string;
  frames: Frame[];
  /** Ordre de visite (identifiants de frames, répétitions permises). */
  path: string[];
  canvas: { elements: Elem[] };
  /** Bibliothèque d'images (import). */
  assets?: Asset[];
  /** Dernière répétition chronométrée. */
  rehearsal?: Rehearsal;
  createdAt: number;
  updatedAt: number;
}

// ---- Dimensions ----

export const FRAME_W = 1280;
export const FRAME_H = 720;

/** Taille virtuelle du contenu d'une frame (le rond est carré). */
export function frameBox(f: Pick<Frame, 'shape'>): { w: number; h: number } {
  return f.shape === 'circle' ? { w: 720, h: 720 } : { w: FRAME_W, h: FRAME_H };
}

/** Hauteur monde d'une frame. */
export function frameHeight(f: Pick<Frame, 'shape' | 'w'>): number {
  const b = frameBox(f);
  return (f.w * b.h) / b.w;
}

export function frameCenter(f: Frame): { x: number; y: number } {
  return { x: f.x + f.w / 2, y: f.y + frameHeight(f) / 2 };
}

// ---- Fabriques ----

export function block<T extends BlockType>(type: T, data: Omit<BlockOf<T>, 'id' | 'type'>): BlockOf<T> {
  return { id: uid(), type, ...data } as BlockOf<T>;
}

export function newFrame(p: Partial<Frame> = {}): Frame {
  return {
    id: uid(),
    x: 0,
    y: 0,
    w: FRAME_W,
    rot: 0,
    shape: 'rect',
    layout: 'stack',
    side: 'right',
    valign: 'center',
    tone: 'default',
    overlay: 0.45,
    decor: true,
    blocks: [],
    elements: [],
    notes: '',
    build: false,
    transition: 'auto',
    ...p,
  };
}

export function newDeck(title: string, themeId = 'aurore', frames?: Frame[]): Deck {
  const now = Date.now();
  const fs = frames ?? [
    newFrame({
      layout: 'center',
      tone: 'hero',
      blocks: [block('heading', { text: title, level: 1 }), block('text', { text: 'Sous-titre de la présentation', size: 'lg' })],
    }),
  ];
  return {
    id: uid(),
    version: 2,
    title,
    themeId,
    frames: fs,
    path: fs.map((f) => f.id),
    canvas: { elements: [] },
    createdAt: now,
    updatedAt: now,
  };
}

export function newElem(kind: ElemKind, p: Partial<Elem> = {}): Elem {
  const base: Elem = { id: uid(), kind, x: 490, y: 260, w: 300, h: 200, rot: 0 };
  switch (kind) {
    case 'text':
      return { ...base, w: 420, h: 90, text: 'Ton texte', fontSize: 40, font: 'heading', bold: true, align: 'left', color: 'text', ...p };
    case 'shape':
      return { ...base, shape: 'round', fill: 'primary', opacity: 1, radius: 24, ...p };
    case 'icon':
      return { ...base, w: 140, h: 140, icon: 'Sparkles', color: 'primary', ...p };
    case 'line':
      return { ...base, w: 360, h: 24, stroke: 'primary', strokeW: 6, arrowEnd: true, ...p };
    case 'image':
      return { ...base, w: 420, h: 280, radius: 18, ...p };
  }
}

/** Libellé court d'une frame (premier titre). */
export function frameLabel(f: Frame): string {
  for (const b of f.blocks) {
    if (b.type === 'heading') return stripTags(b.text);
    if (b.type === 'quiz') return b.quiz.question;
    if (b.type === 'poll') return b.poll.question;
    if (b.type === 'quote') return b.text;
  }
  const t = f.elements.find((e) => e.kind === 'text' && e.text);
  if (t?.text) return stripTags(t.text);
  return f.shape === 'invisible' ? 'Vue d’ensemble' : 'Sans titre';
}

export function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: 'Titre',
  text: 'Paragraphe',
  bullets: 'Liste',
  cards: 'Cartes',
  stats: 'Chiffres clés',
  chart: 'Graphique',
  timeline: 'Frise',
  diagram: 'Diagramme',
  quote: 'Citation',
  callout: 'Encadré',
  image: 'Image',
  video: 'Vidéo',
  table: 'Tableau',
  quiz: 'Quiz live',
  poll: 'Sondage live',
  buttons: 'Boutons de navigation',
  divider: 'Séparateur',
};

/** Bloc par défaut prêt à remplir. */
export function defaultBlock(type: BlockType): Block {
  switch (type) {
    case 'heading':
      return block('heading', { text: 'Un titre qui dit le message', level: 2 });
    case 'text':
      return block('text', { text: 'Un paragraphe clair et court, qui développe l’idée.', size: 'md' });
    case 'bullets':
      return block('bullets', { items: ['Premier point clé', 'Deuxième point clé', 'Troisième point clé'], style: 'dot' });
    case 'cards':
      return block('cards', {
        variant: 'cards',
        items: [
          { icon: 'Lightbulb', title: 'Idée', text: 'Ce qui la rend unique.' },
          { icon: 'Target', title: 'Objectif', text: 'Ce que l’on vise.' },
          { icon: 'Rocket', title: 'Impact', text: 'Ce que cela change.' },
        ],
      });
    case 'stats':
      return block('stats', {
        variant: 'big',
        items: [
          { value: '87 %', label: 'Satisfaction' },
          { value: '3x', label: 'Plus rapide' },
          { value: '12 k', label: 'Utilisateurs' },
        ],
      });
    case 'chart':
      return block('chart', { chart: { type: 'bar', labels: ['2023', '2024', '2025', '2026'], series: [{ name: 'Croissance', values: [12, 19, 27, 41] }] } });
    case 'timeline':
      return block('timeline', {
        variant: 'horizontal',
        items: [
          { date: 'T1', label: 'Lancement' },
          { date: 'T2', label: 'Pilote' },
          { date: 'T3', label: 'Déploiement' },
          { date: 'T4', label: 'Bilan' },
        ],
      });
    case 'diagram':
      return block('diagram', { kind: 'process', items: [{ label: 'Analyser' }, { label: 'Concevoir' }, { label: 'Tester' }, { label: 'Déployer' }] });
    case 'quote':
      return block('quote', { text: 'La simplicité est la sophistication suprême.', author: 'Léonard de Vinci' });
    case 'callout':
      return block('callout', { text: '<b>À retenir :</b> une idée forte, en une phrase.', tone: 'key' });
    case 'image':
      return block('image', { src: '', fit: 'cover' });
    case 'video':
      return block('video', { url: '' });
    case 'table':
      return block('table', {
        header: true,
        rows: [
          ['Critère', 'Option A', 'Option B'],
          ['Coût', 'Faible', 'Élevé'],
          ['Délai', '3 mois', '6 mois'],
        ],
      });
    case 'quiz':
      return block('quiz', { quiz: { question: 'Votre question ?', options: ['Réponse A', 'Réponse B', 'Réponse C'], answer: 0 } });
    case 'poll':
      return block('poll', { poll: { question: 'Votre avis ?', options: ['Oui', 'Non', 'Sans avis'] } });
    case 'buttons':
      return block('buttons', { items: [] });
    case 'divider':
      return block('divider', {});
  }
}

// ---- Conversion entre blocs « listes » (comme Gamma : une liste devient cartes, frise, diagramme…) ----

export const LIST_TYPES = ['bullets', 'cards', 'timeline', 'diagram', 'stats'] as const;
type ListType = (typeof LIST_TYPES)[number];

interface Item {
  title: string;
  text: string;
  icon?: string;
}

function splitTitle(rich: string): Item {
  const plain = stripTags(rich);
  const m = plain.match(/^(.{2,60}?)\s*[:.]\s+(.+)$/);
  return m?.[1] && m[2] ? { title: m[1], text: m[2] } : { title: plain, text: '' };
}

export function blockItems(b: Block): Item[] | null {
  switch (b.type) {
    case 'bullets':
      return b.items.map(splitTitle);
    case 'cards':
      return b.items.map((i) => ({ title: i.title, text: stripTags(i.text), ...(i.icon ? { icon: i.icon } : {}) }));
    case 'timeline':
      return b.items.map((i) => ({ title: i.label, text: i.text ?? '', icon: i.date }));
    case 'diagram':
      return b.items.map((i) => ({ title: i.label, text: i.text ?? '' }));
    case 'stats':
      return b.items.map((i) => ({ title: i.value, text: i.label }));
    default:
      return null;
  }
}

const DEFAULT_ICONS = ['Lightbulb', 'Target', 'Rocket', 'ChartLine', 'Users', 'ShieldCheck', 'Globe', 'Sparkles'];

export function convertBlock(b: Block, to: ListType): Block {
  const items = blockItems(b);
  if (!items) return b;
  const id = b.id;
  switch (to) {
    case 'bullets':
      return { id, type: 'bullets', style: 'dot', items: items.map((i) => (i.text ? `<b>${i.title}</b> : ${i.text}` : i.title)) };
    case 'cards':
      return {
        id,
        type: 'cards',
        variant: 'cards',
        items: items.map((i, k) => ({ icon: i.icon && /^[A-Z]/.test(i.icon) ? i.icon : (DEFAULT_ICONS[k % DEFAULT_ICONS.length] ?? 'Sparkles'), title: i.title, text: i.text })),
      };
    case 'timeline':
      return { id, type: 'timeline', variant: 'horizontal', items: items.map((i, k) => ({ date: b.type === 'timeline' ? (i.icon ?? '') : `Étape ${k + 1}`, label: i.title, ...(i.text ? { text: i.text } : {}) })) };
    case 'diagram':
      return { id, type: 'diagram', kind: 'process', items: items.map((i) => ({ label: i.title, ...(i.text ? { text: i.text } : {}) })) };
    case 'stats':
      return { id, type: 'stats', variant: 'big', items: items.slice(0, 4).map((i) => ({ value: i.title, label: i.text || '' })) };
  }
}
