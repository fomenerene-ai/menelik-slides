// Modèle commun : une présentation est une liste de slides typées par mise en page.
// Tous les champs de contenu sont optionnels ; chaque mise en page lit ceux qui la concernent.

export const LAYOUTS = [
  'title',
  'section',
  'agenda',
  'bullets',
  'twoColumns',
  'image',
  'quote',
  'stats',
  'chart',
  'timeline',
  'quiz',
  'poll',
  'video',
  'closing',
] as const;
export type Layout = (typeof LAYOUTS)[number];

export const TRANSITIONS = ['none', 'fade', 'slide', 'zoom'] as const;
export type Transition = (typeof TRANSITIONS)[number];

export const CHART_TYPES = ['bar', 'line', 'pie'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export interface Stat {
  value: string;
  label: string;
}

export interface ChartSeries {
  name: string;
  values: number[];
}

export interface Chart {
  type: ChartType;
  labels: string[];
  series: ChartSeries[];
  unit?: string;
}

export interface TimelineStep {
  date: string;
  label: string;
}

export interface Quiz {
  question: string;
  options: string[];
  /** Index de la bonne réponse. */
  answer: number;
  explanation?: string;
}

export interface Poll {
  question: string;
  options: string[];
}

/** Lien de navigation non linéaire vers une autre slide. */
export interface SlideLink {
  label: string;
  targetId: string;
}

export interface Slide {
  id: string;
  layout: Layout;
  title: string;
  subtitle?: string;
  bullets?: string[];
  left?: { heading: string; bullets: string[] };
  right?: { heading: string; bullets: string[] };
  quote?: { text: string; author: string };
  stats?: Stat[];
  chart?: Chart;
  timeline?: TimelineStep[];
  quiz?: Quiz;
  poll?: Poll;
  /** Image (data URL ou https) pour la mise en page image, ou illustration secondaire. */
  image?: string;
  imageCaption?: string;
  /** Vidéo : URL YouTube, Vimeo ou fichier mp4. */
  video?: string;
  links?: SlideLink[];
  notes?: string;
  transition: Transition;
  /** Puces révélées une par une en mode présentation. */
  build: boolean;
}

export interface Brand {
  primary: string;
  accent: string;
  background: string;
  text: string;
  headingFont: string;
  bodyFont: string;
  logo?: string;
}

export type ThemeId = 'corporate' | 'academic' | 'dark' | 'brand';

export interface Deck {
  id: string;
  title: string;
  themeId: ThemeId;
  slides: Slide[];
  /** Auteur, établissement ou entreprise affiché en pied de page. */
  footer?: string;
  createdAt: number;
  updatedAt: number;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const LAYOUT_LABELS: Record<Layout, string> = {
  title: 'Titre',
  section: 'Section',
  agenda: 'Sommaire',
  bullets: 'Puces',
  twoColumns: 'Deux colonnes',
  image: 'Image',
  quote: 'Citation',
  stats: 'Chiffres clés',
  chart: 'Graphique',
  timeline: 'Frise',
  quiz: 'Quiz live',
  poll: 'Sondage live',
  video: 'Vidéo',
  closing: 'Conclusion',
};

/** Slide vide prête à remplir pour une mise en page donnée. */
export function blankSlide(layout: Layout): Slide {
  const base: Slide = { id: uid(), layout, title: LAYOUT_LABELS[layout], transition: 'fade', build: false };
  switch (layout) {
    case 'title':
      return { ...base, title: 'Titre de la présentation', subtitle: 'Sous-titre' };
    case 'agenda':
      return { ...base, title: 'Sommaire', bullets: ['Contexte', 'Analyse', 'Recommandations'] };
    case 'bullets':
      return { ...base, title: 'Titre', bullets: ['Premier point', 'Deuxième point', 'Troisième point'], build: true };
    case 'twoColumns':
      return {
        ...base,
        title: 'Comparaison',
        left: { heading: 'Avant', bullets: ['Point A'] },
        right: { heading: 'Après', bullets: ['Point B'] },
      };
    case 'quote':
      return { ...base, title: '', quote: { text: 'Une citation marquante.', author: 'Auteur' } };
    case 'stats':
      return {
        ...base,
        title: 'Chiffres clés',
        stats: [
          { value: '42 %', label: 'Indicateur 1' },
          { value: '3x', label: 'Indicateur 2' },
          { value: '120', label: 'Indicateur 3' },
        ],
      };
    case 'chart':
      return {
        ...base,
        title: 'Évolution',
        chart: { type: 'bar', labels: ['2023', '2024', '2025'], series: [{ name: 'Série', values: [10, 18, 27] }] },
      };
    case 'timeline':
      return {
        ...base,
        title: 'Calendrier',
        timeline: [
          { date: 'T1', label: 'Lancement' },
          { date: 'T2', label: 'Pilote' },
          { date: 'T3', label: 'Déploiement' },
        ],
      };
    case 'quiz':
      return {
        ...base,
        title: 'Quiz',
        quiz: { question: 'Votre question ?', options: ['Réponse A', 'Réponse B', 'Réponse C'], answer: 0 },
      };
    case 'poll':
      return { ...base, title: 'Sondage', poll: { question: 'Votre avis ?', options: ['Oui', 'Non', 'Sans avis'] } };
    case 'video':
      return { ...base, title: 'Vidéo', video: '' };
    case 'closing':
      return { ...base, title: 'Merci', subtitle: 'Questions ?' };
    default:
      return base;
  }
}

export function newDeck(title: string, themeId: ThemeId = 'corporate', slides?: Slide[]): Deck {
  const now = Date.now();
  return {
    id: uid(),
    title,
    themeId,
    slides: slides ?? [{ ...blankSlide('title'), title }],
    createdAt: now,
    updatedAt: now,
  };
}
