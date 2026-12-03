import { DEFAULT_BRAND, type Brand } from './themes';

export interface Settings {
  apiKey: string;
  model: string;
  effort: 'low' | 'medium' | 'high';
  brand: Brand;
  /** Nom affiché par défaut en pied de page. */
  footer: string;
  /** Clés optionnelles (Lot 3). */
  unsplashKey?: string;
  openaiKey?: string;
  openaiModel?: string;
  openaiQuality?: 'low' | 'medium' | 'high';
}

export const IMAGE_MODELS = [
  { id: 'gpt-image-2.6-flare', label: 'GPT Image 2.6 Flare (rapide)' },
  { id: 'gpt-image-2.6-sunburst', label: 'GPT Image 2.6 Sunburst (plus détaillé)' },
];

export const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (meilleure qualité)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (rapide, moins cher)' },
];

const KEY = 'menelik-slides:settings';

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  model: 'claude-opus-5-5',
  effort: 'medium',
  brand: DEFAULT_BRAND,
  footer: '',
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...parsed, brand: { ...DEFAULT_BRAND, ...parsed.brand } };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function storeSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // stockage indisponible (navigation privée) : réglages perdus à la fermeture
  }
}
