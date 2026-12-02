import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { newDeck, type Deck, type Frame } from '../core/model';
import { arrange } from '../core/arrange';
import type { Settings } from '../core/settings';
import { AiDeckSchema, AiOneFrameSchema, fromFrame, toFrame } from './schema';

export interface Brief {
  topic: string;
  /** Notes, plan, extrait de document collé par l'utilisateur. */
  material: string;
  kind: 'academic' | 'professional';
  audience: string;
  goal: string;
  slideCount: number;
  language: 'fr' | 'en';
  tone: 'formel' | 'pédagogique' | 'persuasif' | 'inspirant';
  interactive: boolean;
  /** Style de parcours souhaité (null : laisser l'IA choisir). */
  style: 'auto' | 'linear' | 'prezi';
}

export const SYSTEM = `Tu es un directeur artistique et un concepteur de présentations de très haut niveau (cabinet de conseil, keynote, jury universitaire).
Tu produis des présentations splendides, claires et mémorables, composées de « frames » posées sur une toile infinie (comme Prezi) et remplies de blocs intelligents (comme Gamma).

Principes éditoriaux :
- Une idée par frame. Titres affirmatifs qui énoncent le message (« Les coûts baissent de 18 % en deux ans »), pas des étiquettes (« Coûts »).
- Peu de texte : puces de 12 mots maximum, 3 à 5 par liste. Les détails, sources et transitions orales vont dans « notes » (2 à 5 phrases, toujours remplies).
- Varie fortement la forme : cartes avec icônes, chiffres clés, frises, diagrammes (processus, cycle, pyramide, entonnoir, matrice, Venn), graphiques, citations, encadrés, tableaux. Jamais plus de deux frames à puces d'affilée.
- N'invente jamais de chiffres présentés comme réels. Sans données fournies, préfère cartes, diagrammes ou frises ; un ordre de grandeur illustratif doit être signalé dans les notes.
- Mise en valeur : dans les textes, tu peux entourer 1 à 3 mots clés de <b>…</b> ou <mark>…</mark> (couleur d'accent). Aucune autre balise.

Structure d'une frame :
- blocks : 1 à 4 blocs, en commençant presque toujours par un « heading » (level 2 ; level 1 pour titre de présentation, sections et conclusion ; kicker = sur-titre court optionnel, ex. « Partie 2 »).
- layout : stack (colonne, par défaut), center (frame d'impact : grand chiffre, citation, question), split (texte + image à côté, renseigne imageIdea), cover (image plein cadre, une phrase forte, renseigne imageIdea).
- tone : hero pour le titre, les sections et la conclusion ; soft pour une citation ou un encadré ; default sinon.
- shape : circle seulement pour une frame de section quand arrangement = topics (bulle ronde qui contient le thème) ; rect sinon.
- valign : center par défaut, top pour les frames denses.
- build = true quand le dévoilement progressif aide l'orateur (listes, étapes, cartes).
- Bloc image : « idea » décrit précisément l'image idéale à insérer (sujet, cadrage, ambiance).

Parcours (arrangement) :
- topics : présentation structurée en 3 à 5 parties ; la première frame est le titre, chaque partie commence par une frame de section (tone hero, heading level 1) suivie de ses frames ; la caméra zoome dans chaque thème. Idéal pour soutenances, cours, rapports.
- zigzag ou spiral : narration dynamique (pitch, keynote). row : simple et linéaire. grid : catalogue, portfolio.

Ordre : frame de titre (tone hero, layout center), puis plan si plus de 8 frames, puis le développement, puis une conclusion (tone hero) avec un appel à l'action ou « Questions ? ».`;

export function client(settings: Settings): Anthropic {
  if (!settings.apiKey) throw new AiError('Ajoute ta clé API Anthropic dans les Réglages.');
  // Clé personnelle stockée dans ce navigateur, envoyée seulement à api.anthropic.com.
  return new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

export class AiError extends Error {}

export function explain(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError) return new AiError('Clé API refusée. Vérifie-la dans les Réglages.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('Cette clé n’a pas accès au modèle choisi. Change de modèle dans les Réglages.');
  if (e instanceof Anthropic.RateLimitError) return new AiError('Limite de requêtes atteinte. Réessaie dans une minute.');
  if (e instanceof Anthropic.BadRequestError) return new AiError('Requête refusée par l’API : ' + e.message);
  if (e instanceof Anthropic.APIConnectionError) return new AiError('Connexion impossible. Vérifie ta connexion internet.');
  if (e instanceof Anthropic.APIError) return new AiError(`Erreur de l’API (${e.status ?? '?'}). Réessaie.`);
  if (e instanceof Error && e.name === 'AbortError') return new AiError('Génération annulée.');
  return new AiError(e instanceof Error ? e.message : 'Erreur inconnue.');
}

function briefText(b: Brief): string {
  return [
    `Sujet : ${b.topic}`,
    `Contexte : présentation ${b.kind === 'academic' ? 'académique (cours, exposé, soutenance)' : 'professionnelle (réunion, pitch, rapport)'}`,
    b.audience && `Public : ${b.audience}`,
    b.goal && `Objectif : ${b.goal}`,
    `Ton : ${b.tone}`,
    `Langue des textes : ${b.language === 'fr' ? 'français' : 'anglais'}`,
    `Nombre de frames visé : ${b.slideCount}`,
    b.style === 'prezi' ? 'Parcours : arrangement « topics » (zoom dans les thèmes).' : b.style === 'linear' ? 'Parcours : arrangement « row » ou « zigzag ».' : 'Parcours : choisis l’arrangement le plus adapté.',
    b.interactive ? 'Interactivité : intègre 1 ou 2 frames avec un bloc quiz ou poll, bien placées, pour faire participer le public en direct.' : 'Interactivité : aucun quiz ni sondage.',
    b.material && `\nMatière fournie par l’orateur (à exploiter en priorité, ne pas contredire) :\n<matiere>\n${b.material}\n</matiere>`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Génère une présentation complète (frames, blocs, parcours).
 * onProgress reçoit le nombre de caractères reçus (progression approximative).
 */
export async function generateDeck(settings: Settings, brief: Brief, themeId: string, onProgress: (chars: number) => void, signal?: AbortSignal): Promise<Deck> {
  try {
    const stream = client(settings).beta.messages.stream(
      {
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        model: settings.model,
        max_tokens: 64000,
        output_config: { effort: settings.effort, format: betaZodOutputFormat(AiDeckSchema) },
        system: SYSTEM,
        messages: [{ role: 'user', content: briefText(brief) }],
      },
      { signal },
    );
    let chars = 0;
    stream.on('text', (t) => {
      chars += t.length;
      onProgress(chars);
    });
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé ce sujet. Reformule la demande.');
    if (msg.stop_reason === 'max_tokens') throw new AiError('Réponse trop longue. Demande moins de frames.');
    const out = msg.parsed_output;
    if (!out || out.frames.length === 0) throw new AiError('Réponse illisible. Relance la génération.');
    const frames = out.frames.map((f) => toFrame(f));
    const deck = newDeck(out.title, themeId, frames);
    return arrange(deck, out.arrangement);
  } catch (e) {
    throw explain(e);
  }
}

/** Réécrit une frame selon une consigne (« plus concis », « en diagramme »…). */
export async function rewriteFrame(settings: Settings, deckTitle: string, frame: Frame, instruction: string, signal?: AbortSignal): Promise<Frame> {
  try {
    const stream = client(settings).beta.messages.stream(
      {
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        model: settings.model,
        max_tokens: 16000,
        output_config: { effort: 'low', format: betaZodOutputFormat(AiOneFrameSchema) },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Présentation : « ${deckTitle} ».\nVoici une frame au format JSON :\n${JSON.stringify(fromFrame(frame))}\n\nConsigne : ${instruction}\nRenvoie la frame modifiée. Tu peux changer de blocs et de mise en page si la consigne le demande.`,
          },
        ],
      },
      { signal },
    );
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé cette consigne.');
    if (msg.stop_reason === 'max_tokens') throw new AiError('Réponse trop longue. Simplifie la consigne.');
    const out = msg.parsed_output;
    if (!out) throw new AiError('Réponse illisible. Réessaie.');
    return toFrame(out.frame, frame);
  } catch (e) {
    throw explain(e);
  }
}

export const QUICK_ACTIONS = [
  { label: 'Plus percutant', text: 'Rends cette frame plus concise et plus percutante, avec un titre qui énonce le message.' },
  { label: 'Plus visuel', text: 'Transforme le contenu en blocs visuels (cartes avec icônes, diagramme, frise ou chiffres clés) selon ce qui convient le mieux.' },
  { label: 'En diagramme', text: 'Transforme le contenu principal en diagramme (processus, cycle, pyramide, entonnoir ou matrice).' },
  { label: 'Enrichir', text: 'Enrichis la frame : exemple concret, encadré « à retenir » et notes d’orateur détaillées (30 à 60 secondes).' },
  { label: 'En quiz', text: 'Transforme cette frame en quiz pour le public, avec explication.' },
  { label: 'En anglais', text: 'Traduis cette frame en anglais.' },
];
