import type { Brand, ThemeId } from './model';

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  colors: {
    background: string;
    surface: string;
    text: string;
    muted: string;
    primary: string;
    accent: string;
    /** Fond des slides titre, section et conclusion. */
    heroBackground: string;
    heroText: string;
  };
  headingFont: string;
  bodyFont: string;
  /** Palette des graphiques, du plus important au moins important. */
  chart: string[];
}

export const DEFAULT_BRAND: Brand = {
  primary: '#7A1F3D',
  accent: '#D9A441',
  background: '#FFFFFF',
  text: '#1C1C1E',
  headingFont: 'Inter',
  bodyFont: 'Inter',
};

const THEMES: Record<Exclude<ThemeId, 'brand'>, Theme> = {
  corporate: {
    id: 'corporate',
    name: 'Corporate moderne',
    description: 'Sans serif, aplats nets, accent vif. Pitchs et réunions.',
    colors: {
      background: '#FFFFFF',
      surface: '#F2F5F9',
      text: '#14213D',
      muted: '#5B6B82',
      primary: '#1F5EFF',
      accent: '#00B3A4',
      heroBackground: '#14213D',
      heroText: '#FFFFFF',
    },
    headingFont: 'Inter',
    bodyFont: 'Inter',
    chart: ['#1F5EFF', '#00B3A4', '#FFB020', '#E5484D', '#8E4EC6', '#5B6B82'],
  },
  academic: {
    id: 'academic',
    name: 'Académique sobre',
    description: 'Serif, blanc cassé, bleu marine. Soutenances et exposés.',
    colors: {
      background: '#FBF8F2',
      surface: '#F0EBE0',
      text: '#1B2A41',
      muted: '#5E6675',
      primary: '#1B3A6B',
      accent: '#A6762B',
      heroBackground: '#1B3A6B',
      heroText: '#FBF8F2',
    },
    headingFont: 'Source Serif 4',
    bodyFont: 'Source Serif 4',
    chart: ['#1B3A6B', '#A6762B', '#5E8C6A', '#9C3D3D', '#6C5B7B', '#5E6675'],
  },
  dark: {
    id: 'dark',
    name: 'Sombre élégant',
    description: 'Fond sombre, typographie fine, accent doré. Keynotes.',
    colors: {
      background: '#0F1115',
      surface: '#1A1D24',
      text: '#F2F2F0',
      muted: '#9A9FAA',
      primary: '#E2B868',
      accent: '#6FB5FF',
      heroBackground: '#06070A',
      heroText: '#F2F2F0',
    },
    headingFont: 'Inter',
    bodyFont: 'Inter',
    chart: ['#E2B868', '#6FB5FF', '#7DD3A8', '#F28C8C', '#B79CFF', '#9A9FAA'],
  },
};

/** Mélange deux couleurs hex (t = 0 donne a, t = 1 donne b). */
export function mix(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  const c = pa.map((v, i) => Math.round(v + ((pb[i] ?? 0) - v) * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as [number, number, number];
}

/** Luminance relative WCAG. */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableOn(bg: string): string {
  return luminance(bg) > 0.4 ? '#14141A' : '#FFFFFF';
}

export function brandTheme(brand: Brand): Theme {
  const dark = luminance(brand.background) < 0.2;
  return {
    id: 'brand',
    name: 'Ma charte',
    description: 'Tes couleurs, polices et logo.',
    colors: {
      background: brand.background,
      surface: mix(brand.background, brand.text, 0.06),
      text: brand.text,
      muted: mix(brand.text, brand.background, 0.4),
      primary: brand.primary,
      accent: brand.accent,
      heroBackground: dark ? mix(brand.background, '#000000', 0.4) : brand.primary,
      heroText: readableOn(dark ? brand.background : brand.primary),
    },
    headingFont: brand.headingFont,
    bodyFont: brand.bodyFont,
    chart: [brand.primary, brand.accent, mix(brand.primary, brand.accent, 0.5), mix(brand.primary, '#FFFFFF', 0.45), mix(brand.accent, '#000000', 0.3), brand.text],
  };
}

export function getTheme(id: ThemeId, brand: Brand): Theme {
  return id === 'brand' ? brandTheme(brand) : THEMES[id];
}

export const THEME_IDS: ThemeId[] = ['corporate', 'academic', 'dark', 'brand'];

export const FONT_CHOICES = ['Inter', 'Source Serif 4', 'Arial', 'Georgia', 'Calibri', 'Garamond', 'Trebuchet MS'];
