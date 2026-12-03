// Sources d'images : illustrations SVG dessinées par Claude, photos Unsplash, images générées par OpenAI.
// Chaque clé reste dans le navigateur et n'est envoyée qu'à son propre service.
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { Credit } from '../core/model';
import type { Settings } from '../core/settings';
import type { Theme } from '../core/themes';
import { AiError, client, explain } from '../ai/generate';
import { imageFileToDataUrl } from '../ui/media';
import { sanitizeSvg, svgDataUrl } from './svg';

export type Ratio = 'landscape' | 'portrait' | 'square';
export type ImageSource = 'svg' | 'unsplash' | 'openai';

export const SOURCE_LABELS: Record<ImageSource, string> = {
  svg: 'Illustration Claude',
  unsplash: 'Photo Unsplash',
  openai: 'Image OpenAI',
};

export interface Picked {
  src: string;
  alt: string;
  credit?: Credit;
  /** Vignette légère pour l'aperçu. */
  thumb?: string;
  /** Unsplash : signale l'utilisation de la photo (obligation des conditions d'utilisation). */
  track?: () => void;
}

export class ImageError extends Error {}

const VIEWBOX: Record<Ratio, string> = { landscape: '0 0 1600 900', portrait: '0 0 900 1200', square: '0 0 1000 1000' };

const IllustrationSchema = z.object({ svg: z.string(), alt: z.string() });

/** Illustration vectorielle dans les couleurs du thème. */
export async function claudeIllustration(settings: Settings, idea: string, theme: Theme, ratio: Ratio, signal?: AbortSignal): Promise<Picked> {
  const c = theme.colors;
  try {
    const stream = client(settings).beta.messages.stream(
      {
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        model: settings.model,
        max_tokens: 24000,
        output_config: { effort: 'medium', format: betaZodOutputFormat(IllustrationSchema) },
        system:
          'Tu es illustrateur. Tu dessines des illustrations vectorielles élégantes et modernes (style éditorial plat, formes géométriques, aplats et dégradés doux), lisibles en grand sur un écran de présentation. Jamais de texte ni de lettres dans l’image.',
        messages: [
          {
            role: 'user',
            content: `Dessine en SVG : ${idea}
Contraintes :
- élément racine <svg viewBox="${VIEWBOX[ratio]}"> qui remplit tout le cadre (fond compris) ;
- palette : principale ${c.primary}, accent ${c.accent}, fond ${c.bg}, surface ${c.surface}, texte ${c.text} (nuances permises) ;
- éléments autorisés : formes, chemins, groupes, dégradés, masques, filtres simples ; aucune image, aucun script, aucun lien externe, aucun texte ;
- 30 à 120 éléments, composition équilibrée, sujet immédiatement reconnaissable.
Donne aussi un texte alternatif court (alt) en français.`,
          },
        ],
      },
      { signal },
    );
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé cette illustration.');
    const out = msg.parsed_output;
    const svg = out ? sanitizeSvg(out.svg) : null;
    if (!out || !svg) throw new AiError('Illustration illisible. Réessaie.');
    return { src: svgDataUrl(svg), alt: out.alt };
  } catch (e) {
    throw explain(e);
  }
}

const KeywordsSchema = z.object({ queries: z.array(z.string()) });

/** Idées d'images (souvent en français, détaillées) vers requêtes courtes en anglais pour Unsplash. */
export async function searchQueries(settings: Settings, ideas: string[], signal?: AbortSignal): Promise<string[]> {
  if (!settings.apiKey || !ideas.length) return ideas;
  try {
    const stream = client(settings).beta.messages.stream(
      {
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        model: settings.model,
        max_tokens: 4000,
        output_config: { effort: 'low', format: betaZodOutputFormat(KeywordsSchema) },
        messages: [
          {
            role: 'user',
            content: `Pour chaque description d’image ci-dessous, donne une requête de recherche de photo en anglais (2 à 4 mots concrets, ce qui se voit sur la photo). Une requête par ligne, même ordre, même nombre (${ideas.length}).\n\n${ideas.map((x, i) => `${i + 1}. ${x}`).join('\n')}`,
          },
        ],
      },
      { signal },
    );
    const msg = await stream.finalMessage();
    const q = msg.parsed_output?.queries ?? [];
    return ideas.map((idea, i) => q[i]?.trim() || idea);
  } catch {
    return ideas;
  }
}

export interface UnsplashPhoto extends Picked {
  id: string;
}

interface UnsplashRaw {
  id: string;
  alt_description: string | null;
  description: string | null;
  urls: { regular: string; small: string };
  links: { download_location: string };
  user: { name: string; links: { html: string } };
}

const UTM = 'utm_source=menelik_slides&utm_medium=referral';

export function unsplashPhoto(r: UnsplashRaw, key: string): UnsplashPhoto {
  return {
    id: r.id,
    thumb: r.urls.small,
    // Les conditions d'Unsplash imposent d'afficher l'image depuis leur adresse (pas de copie).
    src: r.urls.regular,
    alt: r.alt_description ?? r.description ?? '',
    credit: { name: r.user.name, url: `${r.user.links.html}?${UTM}`, source: 'Unsplash' },
    track: () => {
      void fetch(r.links.download_location, { headers: { Authorization: `Client-ID ${key}` } }).catch(() => undefined);
    },
  };
}

export async function unsplashSearch(settings: Settings, query: string, ratio: Ratio, page = 1, signal?: AbortSignal): Promise<UnsplashPhoto[]> {
  const key = settings.unsplashKey;
  if (!key) throw new ImageError('Ajoute ta clé Unsplash dans les Réglages.');
  const u = new URL('https://api.unsplash.com/search/photos');
  u.searchParams.set('query', query);
  u.searchParams.set('per_page', '24');
  u.searchParams.set('page', String(page));
  u.searchParams.set('content_filter', 'high');
  u.searchParams.set('orientation', ratio === 'square' ? 'squarish' : ratio);
  let res: Response;
  try {
    res = await fetch(u, { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' }, signal });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new ImageError('Unsplash injoignable. Vérifie ta connexion.');
  }
  if (res.status === 401) throw new ImageError('Clé Unsplash refusée. Vérifie-la dans les Réglages.');
  if (res.status === 403) throw new ImageError('Limite horaire d’Unsplash atteinte. Réessaie plus tard.');
  if (!res.ok) throw new ImageError(`Erreur Unsplash (${res.status}).`);
  const data = (await res.json()) as { results: UnsplashRaw[] };
  return data.results.map((r) => unsplashPhoto(r, key));
}

const SIZES: Record<Ratio, string> = { landscape: '1536x1024', portrait: '1024x1536', square: '1024x1024' };

/** Image générée par OpenAI (réduite ensuite à 1600 px en JPEG). */
export async function openaiImage(settings: Settings, prompt: string, ratio: Ratio, signal?: AbortSignal): Promise<Picked> {
  const key = settings.openaiKey;
  if (!key) throw new ImageError('Ajoute ta clé OpenAI dans les Réglages.');
  let res: Response;
  try {
    res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.openaiModel ?? 'gpt-image-2.6-flare',
        prompt: `${prompt}\n\nImage pour une présentation professionnelle : composition claire, sans texte ni logo.`,
        size: SIZES[ratio],
        quality: settings.openaiQuality ?? 'medium',
        output_format: 'jpeg',
        n: 1,
      }),
      signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new ImageError('OpenAI injoignable. Vérifie ta connexion.');
  }
  const data = (await res.json().catch(() => ({}))) as { data?: { b64_json?: string }[]; error?: { message?: string; code?: string } };
  if (res.status === 401) throw new ImageError('Clé OpenAI refusée. Vérifie-la dans les Réglages.');
  if (res.status === 429) throw new ImageError('Limite ou crédit OpenAI atteint.');
  if (!res.ok) throw new ImageError(data.error?.code === 'moderation_blocked' ? 'Demande refusée par la modération d’OpenAI. Reformule.' : `Erreur OpenAI : ${data.error?.message ?? res.status}`);
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new ImageError('OpenAI n’a renvoyé aucune image.');
  const bin = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  const src = await imageFileToDataUrl(new File([bin], 'image.jpg', { type: 'image/jpeg' }), 1600).catch(() => `data:image/jpeg;base64,${b64}`);
  return { src, alt: prompt.slice(0, 140) };
}

export function available(settings: Settings): Record<ImageSource, boolean> {
  return { svg: !!settings.apiKey, unsplash: !!settings.unsplashKey, openai: !!settings.openaiKey };
}
