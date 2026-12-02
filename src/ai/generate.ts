import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { Slide } from '../core/model';
import type { Settings } from '../core/settings';
import { AiDeckSchema, AiOneSlideSchema, fromSlide, toSlide } from './schema';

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
}

const SYSTEM = `Tu es un concepteur de présentations de niveau cabinet de conseil et jury universitaire.
Tu produis des présentations claires, structurées et mémorables.

Principes :
- Une idée par slide. Titres affirmatifs qui énoncent le message (« Les coûts baissent de 18 % en deux ans »), pas des étiquettes (« Coûts »).
- Puces courtes : 3 à 5 par slide, 12 mots maximum chacune, pas de phrases complètes inutiles.
- Varie les mises en page. N'enchaîne pas plus de deux slides à puces.
- Structure : slide « title », puis « agenda », puis des sections (« section ») qui découpent le propos, puis « closing ».
- Les détails, chiffres sources et transitions orales vont dans « notes » (notes de l'orateur, 2 à 5 phrases, toujours remplies).
- N'invente jamais de chiffres présentés comme réels. Si les notes fournies n'en donnent pas, utilise des ordres de grandeur clairement présentés comme illustratifs dans les notes, ou préfère une autre mise en page.
- transition : « fade » par défaut, « zoom » pour les slides section, « slide » pour une séquence d'étapes. build = true pour les slides à puces où le dévoilement progressif aide l'orateur.

Mises en page et champs à remplir (les autres champs restent à null) :
- title : title, subtitle
- section : title, subtitle (courte accroche)
- agenda : title, bullets (les parties)
- bullets : title, bullets
- twoColumns : title, left, right (comparaison, avant/après, forces/faiblesses)
- image : title, imageCaption (description de l'image idéale à insérer), bullets facultatives (2 maximum)
- quote : title (peut être vide), quote
- stats : title, stats (2 à 4 chiffres clés, value court comme « 42 % »)
- chart : title, chart (bar pour comparer, line pour une évolution, pie pour une répartition avec une seule série). Données cohérentes, labels courts.
- timeline : title, timeline (3 à 6 étapes)
- quiz : title, quiz (question, 3 ou 4 options, answer = index de la bonne réponse, explanation)
- poll : title, poll (question d'opinion, 2 à 5 options)
- video : title, subtitle (ce que montre la vidéo)
- closing : title (message final), subtitle (appel à l'action ou « Questions ? »)`;

function client(settings: Settings): Anthropic {
  if (!settings.apiKey) throw new AiError('Ajoute ta clé API Anthropic dans les Réglages.');
  // Clé personnelle stockée dans ce navigateur, envoyée seulement à api.anthropic.com.
  return new Anthropic({ apiKey: settings.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

export class AiError extends Error {}

function explain(e: unknown): AiError {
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
    `Langue des slides : ${b.language === 'fr' ? 'français' : 'anglais'}`,
    `Nombre de slides visé : ${b.slideCount}`,
    b.interactive
      ? 'Interactivité : intègre 1 ou 2 slides « quiz » ou « poll » bien placées pour faire participer le public en direct.'
      : 'Interactivité : aucune slide quiz ni poll.',
    b.material && `\nMatière fournie par l’orateur (à exploiter en priorité, ne pas contredire) :\n<matiere>\n${b.material}\n</matiere>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export interface GenerateResult {
  title: string;
  slides: Slide[];
}

/**
 * Génère une présentation complète. onProgress reçoit le nombre de caractères reçus
 * (la sortie est un JSON unique, on affiche une progression approximative).
 */
export async function generateDeck(
  settings: Settings,
  brief: Brief,
  onProgress: (chars: number) => void,
  signal?: AbortSignal,
): Promise<GenerateResult> {
  try {
    const stream = client(settings).beta.messages.stream(
      {
        model: settings.model,
        max_tokens: 64000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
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
    if (msg.stop_reason === 'max_tokens') throw new AiError('Réponse trop longue. Demande moins de slides.');
    const out = msg.parsed_output;
    if (!out || out.slides.length === 0) throw new AiError('Réponse illisible. Relance la génération.');
    return { title: out.title, slides: out.slides.map((s) => toSlide(s)) };
  } catch (e) {
    throw explain(e);
  }
}

/** Réécrit une slide selon une consigne (« plus concis », « en graphique »…). */
export async function rewriteSlide(
  settings: Settings,
  deckTitle: string,
  slide: Slide,
  instruction: string,
  signal?: AbortSignal,
): Promise<Slide> {
  try {
    const stream = client(settings).beta.messages.stream(
      {
        model: settings.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(AiOneSlideSchema) },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Présentation : « ${deckTitle} ».\nVoici une slide au format JSON :\n${JSON.stringify(fromSlide(slide))}\n\nConsigne : ${instruction}\nRenvoie la slide modifiée. Tu peux changer de mise en page si la consigne le demande.`,
          },
        ],
      },
      { signal },
    );
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé cette consigne.');
    const out = msg.parsed_output;
    if (!out) throw new AiError('Réponse illisible. Réessaie.');
    const next = toSlide(out.slide, slide.id);
    // Conserve les médias et liens ajoutés à la main.
    return { ...next, image: slide.image, video: slide.video, links: slide.links };
  } catch (e) {
    throw explain(e);
  }
}

export const QUICK_ACTIONS = [
  'Rends cette slide plus concise et plus percutante.',
  'Transforme le contenu en graphique ou en chiffres clés si c’est pertinent.',
  'Rédige des notes d’orateur détaillées (30 à 60 secondes de discours).',
  'Transforme cette slide en quiz pour le public.',
  'Améliore le titre pour qu’il énonce le message principal.',
  'Traduis cette slide en anglais.',
];
