import type { ColorRef } from './model';

export interface Brand {
  primary: string;
  accent: string;
  background: string;
  text: string;
  headingFont: string;
  bodyFont: string;
  logo?: string;
}

export type DecorKind = 'aurora' | 'blobs' | 'mesh' | 'grid' | 'circles' | 'waves' | 'diagonal' | 'dots' | 'paper' | 'geometric' | 'glow' | 'none';
export type CardStyle = 'flat' | 'outline' | 'shadow' | 'glass';

export interface ThemeColors {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  primary: string;
  accent: string;
  heroBg: string;
  heroText: string;
  line: string;
}

export interface Theme {
  id: string;
  name: string;
  description: string;
  dark: boolean;
  colors: ThemeColors;
  /** Familles CSS (polices embarquées). */
  fonts: { heading: string; body: string };
  /** Noms à utiliser dans PowerPoint. */
  pptxFonts: { heading: string; body: string };
  radius: number;
  card: CardStyle;
  headingWeight: number;
  headingCase: 'none' | 'upper';
  headingTracking: number;
  decor: DecorKind;
  decorHero: DecorKind;
  canvas: { bg: string; pattern: 'dots' | 'grid' | 'none'; ink: string };
  chart: string[];
}

export const FONTS = {
  inter: 'Inter Variable',
  sora: 'Sora Variable',
  fraunces: 'Fraunces Variable',
  playfair: 'Playfair Display Variable',
  dmsans: 'DM Sans Variable',
  dmserif: 'DM Serif Display',
  manrope: 'Manrope Variable',
  space: 'Space Grotesk Variable',
  outfit: 'Outfit Variable',
  bricolage: 'Bricolage Grotesque Variable',
  archivo: 'Archivo Variable',
  caveat: 'Caveat Variable',
  baskerville: 'Libre Baskerville',
  sourceSerif: 'Source Serif 4',
} as const;

/** Nom PowerPoint d'une famille CSS (sans le suffixe Variable). */
export function pptxFont(css: string): string {
  return css.replace(/ Variable$/, '');
}

export const FONT_CHOICES: string[] = [...Object.values(FONTS).filter((f) => f !== FONTS.caveat), 'Arial', 'Georgia', 'Calibri'];

export const DEFAULT_BRAND: Brand = {
  primary: '#7A1F3D',
  accent: '#D9A441',
  background: '#FFFFFF',
  text: '#1C1C1E',
  headingFont: FONTS.inter,
  bodyFont: FONTS.inter,
};

function t(p: Omit<Theme, 'pptxFonts'>): Theme {
  return { ...p, pptxFonts: { heading: pptxFont(p.fonts.heading), body: pptxFont(p.fonts.body) } };
}

const THEMES: Theme[] = [
  t({
    id: 'aurore',
    name: 'Aurore',
    description: 'Nuit profonde, lueurs boréales. Keynotes marquantes.',
    dark: true,
    colors: { bg: '#0B1020', surface: '#151B31', text: '#EEF1FF', muted: '#99A3C7', primary: '#7C5CFF', accent: '#2EE6C5', heroBg: '#070A16', heroText: '#FFFFFF', line: '#252D4D' },
    fonts: { heading: FONTS.sora, body: FONTS.inter },
    radius: 22,
    card: 'glass',
    headingWeight: 700,
    headingCase: 'none',
    headingTracking: -0.02,
    decor: 'glow',
    decorHero: 'aurora',
    canvas: { bg: '#05070F', pattern: 'dots', ink: '#1C2340' },
    chart: ['#7C5CFF', '#2EE6C5', '#FF7AB6', '#FFC857', '#5AA9FF', '#99A3C7'],
  }),
  t({
    id: 'corporate',
    name: 'Corporate',
    description: 'Net, lumineux, bleu franc. Réunions et rapports.',
    dark: false,
    colors: { bg: '#FFFFFF', surface: '#F1F5FB', text: '#0F1E3D', muted: '#5B6B86', primary: '#1F5EFF', accent: '#00B3A4', heroBg: '#0F1E3D', heroText: '#FFFFFF', line: '#DCE4F0' },
    fonts: { heading: FONTS.inter, body: FONTS.inter },
    radius: 14,
    card: 'flat',
    headingWeight: 750,
    headingCase: 'none',
    headingTracking: -0.02,
    decor: 'none',
    decorHero: 'grid',
    canvas: { bg: '#E9EEF6', pattern: 'grid', ink: '#D5DDEA' },
    chart: ['#1F5EFF', '#00B3A4', '#FFB020', '#E5484D', '#8E4EC6', '#5B6B86'],
  }),
  t({
    id: 'academie',
    name: 'Académie',
    description: 'Serif élégant, ivoire et marine. Soutenances et cours.',
    dark: false,
    colors: { bg: '#FBF8F1', surface: '#F1EBDD', text: '#1B2A41', muted: '#5E6675', primary: '#1B3A6B', accent: '#A6762B', heroBg: '#1B3A6B', heroText: '#FBF8F1', line: '#E2D9C6' },
    fonts: { heading: FONTS.fraunces, body: FONTS.sourceSerif },
    radius: 6,
    card: 'outline',
    headingWeight: 600,
    headingCase: 'none',
    headingTracking: -0.01,
    decor: 'paper',
    decorHero: 'circles',
    canvas: { bg: '#EFE8D8', pattern: 'dots', ink: '#DCD1BA' },
    chart: ['#1B3A6B', '#A6762B', '#5E8C6A', '#9C3D3D', '#6C5B7B', '#5E6675'],
  }),
  t({
    id: 'minuit',
    name: 'Minuit doré',
    description: 'Noir profond, or et Playfair. Prestige.',
    dark: true,
    colors: { bg: '#0E0E10', surface: '#1A1A1E', text: '#F4F1EA', muted: '#A39E93', primary: '#E2B868', accent: '#C9A15A', heroBg: '#060607', heroText: '#F4F1EA', line: '#2A2A2F' },
    fonts: { heading: FONTS.playfair, body: FONTS.manrope },
    radius: 4,
    card: 'outline',
    headingWeight: 600,
    headingCase: 'none',
    headingTracking: -0.01,
    decor: 'none',
    decorHero: 'circles',
    canvas: { bg: '#050506', pattern: 'dots', ink: '#1E1E22' },
    chart: ['#E2B868', '#8A7650', '#F4F1EA', '#C96F4A', '#6F8F8A', '#A39E93'],
  }),
  t({
    id: 'terracotta',
    name: 'Terracotta',
    description: 'Chaleureux, terre cuite et crème. Projets humains.',
    dark: false,
    colors: { bg: '#FAF3EC', surface: '#F2E3D5', text: '#3A2418', muted: '#8A6A58', primary: '#C4562F', accent: '#2F6E62', heroBg: '#A8441F', heroText: '#FFF6EE', line: '#E8D3C1' },
    fonts: { heading: FONTS.dmserif, body: FONTS.dmsans },
    radius: 28,
    card: 'flat',
    headingWeight: 400,
    headingCase: 'none',
    headingTracking: -0.01,
    decor: 'blobs',
    decorHero: 'blobs',
    canvas: { bg: '#F1E4D6', pattern: 'dots', ink: '#E2CDB9' },
    chart: ['#C4562F', '#2F6E62', '#E9A23B', '#7D4E9E', '#3A2418', '#8A6A58'],
  }),
  t({
    id: 'ocean',
    name: 'Océan',
    description: 'Bleus profonds et vagues. Environnement, santé.',
    dark: false,
    colors: { bg: '#F4FAFC', surface: '#E3F1F6', text: '#0B2E3F', muted: '#4F7182', primary: '#0A7EA4', accent: '#F2994A', heroBg: '#0B3C5A', heroText: '#FFFFFF', line: '#CFE5EE' },
    fonts: { heading: FONTS.manrope, body: FONTS.manrope },
    radius: 18,
    card: 'shadow',
    headingWeight: 800,
    headingCase: 'none',
    headingTracking: -0.02,
    decor: 'waves',
    decorHero: 'waves',
    canvas: { bg: '#DDEEF4', pattern: 'dots', ink: '#C3DDE8' },
    chart: ['#0A7EA4', '#F2994A', '#27AE60', '#56CCF2', '#0B3C5A', '#4F7182'],
  }),
  t({
    id: 'neon',
    name: 'Néon',
    description: 'Sombre, magenta et cyan électriques. Tech et startups.',
    dark: true,
    colors: { bg: '#0A0A12', surface: '#151526', text: '#F5F5FF', muted: '#9C9CC0', primary: '#FF2E97', accent: '#21E6FF', heroBg: '#06060C', heroText: '#FFFFFF', line: '#262645' },
    fonts: { heading: FONTS.space, body: FONTS.space },
    radius: 12,
    card: 'glass',
    headingWeight: 700,
    headingCase: 'none',
    headingTracking: -0.03,
    decor: 'grid',
    decorHero: 'mesh',
    canvas: { bg: '#04040A', pattern: 'grid', ink: '#141428' },
    chart: ['#FF2E97', '#21E6FF', '#B6FF3B', '#FFB800', '#8B5CFF', '#9C9CC0'],
  }),
  t({
    id: 'papier',
    name: 'Papier',
    description: 'Grain de papier, encre et touche manuscrite. Ateliers, récits.',
    dark: false,
    colors: { bg: '#F6F1E7', surface: '#EDE5D4', text: '#22201C', muted: '#6E675C', primary: '#22201C', accent: '#E2553E', heroBg: '#F6F1E7', heroText: '#22201C', line: '#DCD2BF' },
    fonts: { heading: FONTS.baskerville, body: FONTS.dmsans },
    radius: 2,
    card: 'outline',
    headingWeight: 700,
    headingCase: 'none',
    headingTracking: -0.01,
    decor: 'paper',
    decorHero: 'paper',
    canvas: { bg: '#E9E1D0', pattern: 'dots', ink: '#D6CBB4' },
    chart: ['#22201C', '#E2553E', '#4F7CAC', '#D9A441', '#6E675C', '#8DA47E'],
  }),
  t({
    id: 'foret',
    name: 'Forêt',
    description: 'Verts naturels, sobre et apaisant. Durabilité, RSE.',
    dark: false,
    colors: { bg: '#F5F8F3', surface: '#E5EEE1', text: '#16301F', muted: '#587061', primary: '#1F7A4D', accent: '#D7A21B', heroBg: '#16301F', heroText: '#F5F8F3', line: '#D3E1CC' },
    fonts: { heading: FONTS.outfit, body: FONTS.outfit },
    radius: 20,
    card: 'flat',
    headingWeight: 700,
    headingCase: 'none',
    headingTracking: -0.02,
    decor: 'blobs',
    decorHero: 'mesh',
    canvas: { bg: '#E3ECDF', pattern: 'dots', ink: '#CCDBC5' },
    chart: ['#1F7A4D', '#D7A21B', '#6FB38A', '#2F5D8C', '#16301F', '#587061'],
  }),
  t({
    id: 'pastel',
    name: 'Pastel',
    description: 'Doux et joyeux, formes arrondies. Éducation, créatif.',
    dark: false,
    colors: { bg: '#FFFBF7', surface: '#F6EEFF', text: '#2B2340', muted: '#776E8F', primary: '#7B5CFA', accent: '#FF8A65', heroBg: '#EDE5FF', heroText: '#2B2340', line: '#EDE3F7' },
    fonts: { heading: FONTS.bricolage, body: FONTS.dmsans },
    radius: 30,
    card: 'shadow',
    headingWeight: 750,
    headingCase: 'none',
    headingTracking: -0.03,
    decor: 'blobs',
    decorHero: 'blobs',
    canvas: { bg: '#F5EFF8', pattern: 'dots', ink: '#E6DAEE' },
    chart: ['#7B5CFA', '#FF8A65', '#3CC6A5', '#FFC94D', '#5AA9FF', '#776E8F'],
  }),
  t({
    id: 'suisse',
    name: 'Suisse',
    description: 'Noir, blanc, rouge. Grille stricte et typographie forte.',
    dark: false,
    colors: { bg: '#FFFFFF', surface: '#F2F2F2', text: '#111111', muted: '#666666', primary: '#E30613', accent: '#111111', heroBg: '#E30613', heroText: '#FFFFFF', line: '#E2E2E2' },
    fonts: { heading: FONTS.archivo, body: FONTS.archivo },
    radius: 0,
    card: 'flat',
    headingWeight: 800,
    headingCase: 'none',
    headingTracking: -0.035,
    decor: 'geometric',
    decorHero: 'geometric',
    canvas: { bg: '#EDEDED', pattern: 'grid', ink: '#DDDDDD' },
    chart: ['#E30613', '#111111', '#888888', '#F5A3A8', '#444444', '#BBBBBB'],
  }),
];

export const THEME_IDS: string[] = [...THEMES.map((x) => x.id), 'brand'];

// ---- Couleurs ----

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
}

export function mix(a: string, b: string, k: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  return '#' + pa.map((v, i) => Math.round(v + ((pb[i] ?? 0) - v) * k).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function readableOn(bg: string): string {
  return contrast(bg, '#FFFFFF') >= contrast(bg, '#14141A') ? '#FFFFFF' : '#14141A';
}

export function alpha(hex: string, a: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function brandTheme(brand: Brand): Theme {
  const dark = luminance(brand.background) < 0.2;
  const heroBg = dark ? mix(brand.background, '#000000', 0.4) : brand.primary;
  return t({
    id: 'brand',
    name: 'Ma charte',
    description: 'Tes couleurs, polices et logo.',
    dark,
    colors: {
      bg: brand.background,
      surface: mix(brand.background, brand.text, 0.06),
      text: brand.text,
      muted: mix(brand.text, brand.background, 0.4),
      primary: brand.primary,
      accent: brand.accent,
      heroBg,
      heroText: readableOn(heroBg),
      line: mix(brand.background, brand.text, 0.12),
    },
    fonts: { heading: brand.headingFont, body: brand.bodyFont },
    radius: 14,
    card: 'flat',
    headingWeight: 750,
    headingCase: 'none',
    headingTracking: -0.02,
    decor: 'none',
    decorHero: 'glow',
    canvas: { bg: mix(brand.background, brand.text, 0.08), pattern: 'dots', ink: mix(brand.background, brand.text, 0.16) },
    chart: [brand.primary, brand.accent, mix(brand.primary, brand.accent, 0.5), mix(brand.primary, '#FFFFFF', 0.45), mix(brand.accent, '#000000', 0.3), brand.text],
  });
}

export function getTheme(id: string, brand: Brand): Theme {
  if (id === 'brand') return brandTheme(brand);
  return THEMES.find((x) => x.id === id) ?? (THEMES[0] as Theme);
}

/** Couleurs d'une frame selon son ton. */
export function toneColors(theme: Theme, tone: 'default' | 'hero' | 'soft'): ThemeColors {
  const c = theme.colors;
  if (tone === 'hero') {
    return {
      ...c,
      bg: c.heroBg,
      text: c.heroText,
      muted: mix(c.heroText, c.heroBg, 0.32),
      surface: mix(c.heroBg, c.heroText, 0.1),
      line: mix(c.heroBg, c.heroText, 0.2),
      primary: contrast(c.primary, c.heroBg) < 2.2 ? c.heroText : c.primary,
      accent: contrast(c.accent, c.heroBg) < 2 ? c.heroText : c.accent,
    };
  }
  if (tone === 'soft') return { ...c, bg: c.surface, surface: mix(c.surface, c.bg, 0.6) };
  return c;
}

/** Résout une couleur liée au thème. */
export function resolveColor(ref: ColorRef | undefined, c: ThemeColors, fallback = 'transparent'): string {
  switch (ref) {
    case undefined:
      return fallback;
    case 'none':
      return 'transparent';
    case 'primary':
      return c.primary;
    case 'accent':
      return c.accent;
    case 'text':
      return c.text;
    case 'muted':
      return c.muted;
    case 'surface':
      return c.surface;
    case 'bg':
      return c.bg;
    case 'white':
      return '#FFFFFF';
    case 'black':
      return '#000000';
    default:
      return ref;
  }
}
