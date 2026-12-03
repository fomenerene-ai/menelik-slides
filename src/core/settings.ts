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
  persistSecrets(s);
  try {
    localStorage.setItem(KEY, JSON.stringify(vault ? withoutSecrets(s) : s));
  } catch {
    // stockage indisponible (navigation privée) : réglages perdus à la fermeture
  }
}

/** Clés API : rangées dans le coffre du système quand l'application tourne sur ordinateur ou tablette. */
export const SECRET_FIELDS = ['apiKey', 'unsplashKey', 'openaiKey'] as const;
type SecretField = (typeof SECRET_FIELDS)[number];

export interface SecretStore {
  get(name: SecretField): Promise<string>;
  set(name: SecretField, value: string): Promise<void>;
}

let vault: SecretStore | null = null;
const written = new Map<SecretField, string>();

function withoutSecrets(s: Settings): Settings {
  const copy: Settings = { ...s, apiKey: '' };
  delete copy.unsplashKey;
  delete copy.openaiKey;
  return copy;
}

/** Branche le coffre, récupère les clés et y déplace celles encore stockées en clair. */
export async function attachSecretStore(store: SecretStore, current: Settings): Promise<Settings> {
  vault = store;
  const next: Settings = { ...current };
  for (const k of SECRET_FIELDS) {
    const stored = await store.get(k).catch(() => '');
    const plain = current[k] ?? '';
    if (plain && plain !== stored) await store.set(k, plain);
    const v = plain || stored;
    written.set(k, v);
    if (v) next[k] = v;
  }
  storeSettings(next);
  return next;
}

function persistSecrets(s: Settings) {
  if (!vault) return;
  for (const k of SECRET_FIELDS) {
    const v = s[k] ?? '';
    if (written.get(k) === v) continue;
    written.set(k, v);
    void vault.set(k, v).catch(() => undefined);
  }
}
