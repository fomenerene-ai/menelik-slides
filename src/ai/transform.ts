// Transformations IA d'une présentation existante ou importée : refonte visuelle, restructuration,
// mode Prezi (thèmes zoomables), enrichissement. Le résultat est un deck complet à prévisualiser
// avant application ; rien n'est modifié tant que l'utilisateur ne valide pas.
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { block, newFrame, stripTags, type Deck, type Frame } from '../core/model';
import { arrange, nextSlot } from '../core/arrange';
import { orderedFrames } from '../core/ops';
import type { Settings } from '../core/settings';
import { AiError, SYSTEM, client, explain } from './generate';
import { AiDeckSchema, AiFrameSchema, AiOneFrameSchema, fromFrame, toFrame, type AiFrame } from './schema';

export type TransformKind = 'restyle' | 'restructure' | 'prezi' | 'enrich';

export const TRANSFORMS: { id: TransformKind; label: string; text: string; icon: string; whole?: boolean }[] = [
  { id: 'restyle', label: 'Refonte visuelle', icon: 'Palette', text: 'Même contenu, mise en forme splendide : cartes, chiffres clés, diagrammes, frises. Le détail passe dans les notes.' },
  { id: 'restructure', label: 'Restructuration', icon: 'ListTree', text: 'Réorganise le propos : une idée par frame, titres qui énoncent le message, découpage et ordre revus.' },
  { id: 'prezi', label: 'Mode Prezi', icon: 'Orbit', text: 'Regroupe les frames en grands thèmes : une bulle par partie, la caméra zoome de thème en thème.', whole: true },
  { id: 'enrich', label: 'Enrichissement', icon: 'Sparkles', text: 'Ajoute notes d’orateur détaillées, encadrés « à retenir » et exemples, sans rien retirer.' },
];

export interface TransformOpts {
  kind: TransformKind;
  /** Frames concernées (ordre du parcours). Vide : toute la présentation. */
  frameIds: string[];
  /** Consigne libre ajoutée par l'utilisateur. */
  instruction?: string;
  /** Enrichissement : insérer 1 ou 2 quiz pour le public. */
  quiz?: boolean;
}

export interface TransformResult {
  deck: Deck;
  /** Frames d'origine et frames produites, pour l'aperçu avant, après. */
  before: Frame[];
  after: Frame[];
  /** Aperçu frame par frame (même identifiant) plutôt qu'en deux suites. */
  pairs: boolean;
  summary: string;
}

const RESTYLE = `Refonte visuelle. Garde tout le fond (idées, chiffres, noms propres, citations, sources) et la langue d’origine, mais transforme la forme pour obtenir une frame splendide :
- titre affirmatif qui énonce le message ;
- blocs visuels adaptés au contenu (cartes avec icônes, chiffres clés, frise, diagramme, graphique seulement si les données sont fournies) ;
- texte à l’écran réduit au strict minimum ; les détails retirés de l’écran vont dans les notes, à la suite des notes existantes ;
- conserve chaque bloc image ; n’invente aucune donnée.`;

const ENRICH = `Enrichissement, sans rien retirer ni reformuler l’existant (garde blocs, ordre et langue) :
- ajoute si c’est utile un bloc callout (tone key) « À retenir » ou un exemple concret court ;
- rédige des notes d’orateur détaillées (30 à 60 secondes à l’oral), en complétant les notes existantes ;
- n’invente aucun chiffre présenté comme réel.`;

const RESTRUCTURE = `Restructuration. Réorganise ce contenu en une suite de frames claire et convaincante :
- une idée par frame, titres affirmatifs, ordre logique (problème, analyse, solution, conclusion ou équivalent) ;
- découpe les frames trop chargées, fusionne les redondances, varie fortement les blocs ;
- garde tout le fond utile et la langue d’origine ; ce qui ne tient pas à l’écran va dans les notes ;
- images : un bloc image ou un imageIdea de la forme « #3 » réutilise l’image n° 3 de la liste fournie ; réutilise toutes les images pertinentes ainsi, n’en décris pas de nouvelles ;
- n’invente aucune donnée.`;

const PlanSchema = z.object({
  parts: z.array(
    z.object({
      title: z.string(),
      subtitle: z.string().nullable(),
      frames: z.array(z.number().int()),
    }),
  ),
  conclusion: z.number().int().nullable(),
});

const QuizSchema = z.object({ inserts: z.array(z.object({ after: z.number().int(), frame: AiFrameSchema })) });

const titleOf = (f: Frame) => {
  const h = f.blocks.find((b) => b.type === 'heading');
  return h?.type === 'heading' ? stripTags(h.text).trim() : '';
};

/** Résumé court d'une frame pour donner le contexte au modèle. */
function gist(f: Frame): string {
  const text = JSON.stringify(fromFrame(f).blocks)
    .replace(/<[^>]+>/g, '')
    .replace(/"(type|level|kicker|size|style|variant|icon|tone|chartType|unit|answer)":("[^"]*"|\d+|null),?/g, '')
    .replace(/[{}[\]"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 220 ? text.slice(0, 220) + '…' : text;
}

async function ask<S extends z.ZodType>(settings: Settings, schema: S, user: string, maxTokens: number, effort: Settings['effort'], signal?: AbortSignal): Promise<z.infer<S>> {
  const stream = client(settings).beta.messages.stream(
    {
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      model: settings.model,
      max_tokens: maxTokens,
      output_config: { effort, format: betaZodOutputFormat(schema) },
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
    },
    { signal },
  );
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new AiError('Le modèle a refusé cette transformation.');
  if (msg.stop_reason === 'max_tokens') throw new AiError('Réponse trop longue. Transforme moins de frames à la fois.');
  if (msg.parsed_output == null) throw new AiError('Réponse illisible. Réessaie.');
  return msg.parsed_output as z.infer<S>;
}

/** Exécute des tâches avec un nombre limité d'appels simultanés. */
async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      if (signal?.aborted) throw new AiError('Transformation annulée.');
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

// Références d'images « #n » : le modèle réutilise les images existantes sans les voir.
export function withRefs(f: Frame, cat: string[]): AiFrame {
  const ref = (src: string) => {
    let i = cat.indexOf(src);
    if (i < 0) i = cat.push(src) - 1;
    return `#${i + 1}`;
  };
  const a = fromFrame(f);
  const imgs = f.blocks.filter((b) => b.type === 'image');
  let k = 0;
  a.blocks = a.blocks.map((b) => {
    if (b.type !== 'image') return b;
    const img = imgs[k++];
    const src = img?.type === 'image' ? img.src : '';
    return src ? { type: 'image', idea: `${ref(src)} ${img?.type === 'image' ? (img.alt ?? '') : ''}`.trim() } : b;
  });
  if (f.media) a.imageIdea = ref(f.media);
  return a;
}

const REF = /^#(\d+)\b/;

export function resolveRefs(a: AiFrame, cat: string[]): Frame {
  const m = a.imageIdea?.trim().match(REF);
  const media = m ? cat[Number(m[1]) - 1] : undefined;
  const f = toFrame({ ...a, imageIdea: m ? null : a.imageIdea });
  if (media && (f.layout === 'split' || f.layout === 'cover')) f.media = media;
  f.blocks = f.blocks.map((b) => {
    if (b.type !== 'image') return b;
    const r = (b.caption ?? '').trim().match(REF);
    const src = r ? cat[Number(r[1]) - 1] : undefined;
    if (!src) return b;
    const alt = (b.caption ?? '').replace(REF, '').trim();
    return { ...b, src, fit: 'contain', caption: '', alt };
  });
  // Image de fond demandée sans image disponible : mise en page sobre.
  if ((f.layout === 'split' || f.layout === 'cover') && !f.media) f.layout = f.layout === 'cover' ? 'center' : 'stack';
  return f;
}

/** Remplace des frames par d'autres : mêmes emplacements sur la toile, même place dans le parcours. */
export function replaceFrames(deck: Deck, oldIds: string[], next: Frame[]): Deck {
  const olds = oldIds.map((id) => deck.frames.find((f) => f.id === id)).filter((f): f is Frame => !!f);
  const placed: Frame[] = [];
  let d: Deck = { ...deck, frames: deck.frames.filter((f) => !oldIds.includes(f.id)) };
  next.forEach((f, i) => {
    const o = olds[i];
    if (o) placed.push({ ...f, x: o.x, y: o.y, w: o.w, rot: o.rot, shape: o.shape === 'invisible' ? 'rect' : f.shape === 'circle' || o.shape === 'circle' ? f.shape : o.shape });
    else {
      const ref = placed[placed.length - 1];
      const tmp: Deck = { ...d, frames: [...d.frames, ...placed] };
      const slot = nextSlot(tmp, ref?.id);
      placed.push({ ...f, ...slot, w: ref?.w ?? f.w, rot: 0 });
    }
  });
  d = { ...d, frames: [...d.frames, ...placed] };
  const first = deck.path.findIndex((id) => oldIds.includes(id));
  const path = deck.path.filter((id) => !oldIds.includes(id));
  path.splice(first >= 0 ? Math.min(first, path.length) : path.length, 0, ...placed.map((f) => f.id));
  return { ...d, path };
}

export async function transformDeck(settings: Settings, deck: Deck, opts: TransformOpts, onProgress: (done: number, total: number) => void, signal?: AbortSignal): Promise<TransformResult> {
  try {
    const { inPath } = orderedFrames(deck);
    const all = inPath.filter((f) => f.shape !== 'invisible');
    const scope = opts.frameIds.length ? all.filter((f) => opts.frameIds.includes(f.id)) : all;
    if (!scope.length) throw new AiError('Aucune frame à transformer.');
    const extra = opts.instruction?.trim() ? `\nConsigne supplémentaire de l’utilisateur : ${opts.instruction.trim()}` : '';
    const outline = all.map((f, i) => `${i + 1}. ${titleOf(f) || '(sans titre)'}`).join('\n');
    const context = `Présentation : « ${deck.title} ». Plan actuel :\n${outline}\n`;

    if (opts.kind === 'restyle' || opts.kind === 'enrich') {
      const base = opts.kind === 'restyle' ? RESTYLE : ENRICH;
      let done = 0;
      onProgress(0, scope.length);
      const after = await pool(
        scope,
        4,
        async (f) => {
          const media = f.media ? '\nCette frame a une image (media) : garde le layout split ou cover.' : '';
          const out = await ask(
            settings,
            AiOneFrameSchema,
            `${context}\nFrame n° ${all.indexOf(f) + 1}, au format JSON :\n${JSON.stringify(fromFrame(f))}\n\n${base}${media}${extra}\nRenvoie la frame transformée.`,
            16000,
            'low',
            signal,
          );
          onProgress(++done, scope.length);
          const nf = toFrame(out.frame, f);
          if (f.media && nf.layout !== 'split' && nf.layout !== 'cover') nf.layout = f.layout;
          return nf;
        },
        signal,
      );
      let next = deck;
      for (const f of after) next = { ...next, frames: next.frames.map((x) => (x.id === f.id ? f : x)) };
      const before = [...scope];
      const out = [...after];
      if (opts.kind === 'enrich' && opts.quiz) {
        onProgress(scope.length, scope.length + 1);
        const q = await ask(
          settings,
          QuizSchema,
          `${context}\nContenu des frames :\n${all.map((f, i) => `${i + 1}. ${gist(f)}`).join('\n')}\n\nPropose 1 ou 2 frames de quiz pour faire participer le public en direct (bloc quiz avec explication, ou poll), placées juste après la frame qu’elles prolongent (after = son numéro). Questions fondées uniquement sur ce contenu, dans sa langue.`,
          12000,
          'low',
          signal,
        );
        for (const ins of q.inserts.slice(0, 2)) {
          const ref = all[Math.max(0, Math.min(all.length - 1, ins.after - 1))];
          const qf = toFrame(ins.frame);
          const slot = nextSlot(next, ref?.id);
          const placed = { ...qf, ...slot, w: ref?.w ?? qf.w };
          const path = [...next.path];
          const at = ref ? path.lastIndexOf(ref.id) : -1;
          path.splice(at >= 0 ? at + 1 : path.length, 0, placed.id);
          next = { ...next, frames: [...next.frames, placed], path };
          out.push(placed);
        }
        onProgress(scope.length + 1, scope.length + 1);
      }
      const label = opts.kind === 'restyle' ? 'refondue' : 'enrichie';
      return { deck: next, before, after: out, pairs: true, summary: `${scope.length} frame${scope.length > 1 ? `s ${label}s` : ` ${label}`}${out.length > after.length ? `, ${out.length - after.length} quiz ajouté${out.length - after.length > 1 ? 's' : ''}` : ''}.` };
    }

    if (opts.kind === 'restructure') {
      onProgress(0, 1);
      const cat: string[] = [];
      const json = scope.map((f) => withRefs(f, cat));
      const images = cat.length ? `\nImages disponibles : ${cat.map((_, i) => `#${i + 1}`).join(', ')}.` : '';
      const out = await ask(
        settings,
        AiDeckSchema,
        `${context}\nFrames à restructurer (${scope.length}), au format JSON :\n${JSON.stringify(json)}${images}\n\n${RESTRUCTURE}${extra}\nRenvoie la nouvelle suite de frames${scope.length === all.length ? ', le titre et l’arrangement' : ' (le titre et l’arrangement seront ignorés : seules ces frames sont remplacées)'}.`,
        48000,
        settings.effort,
        signal,
      );
      if (!out.frames.length) throw new AiError('Réponse vide. Réessaie.');
      const frames = out.frames.map((a) => resolveRefs(a, cat));
      let next = replaceFrames(deck, scope.map((f) => f.id), frames);
      if (scope.length === all.length) next = arrange({ ...next, title: out.title || deck.title }, out.arrangement);
      onProgress(1, 1);
      return { deck: next, before: scope, after: frames, pairs: false, summary: `${scope.length} frames restructurées en ${frames.length}.` };
    }

    // Mode Prezi : plan en parties, une bulle de section par partie, disposition « thèmes ».
    onProgress(0, 1);
    const plan = await ask(
      settings,
      PlanSchema,
      `${context}\nContenu des frames :\n${all.map((f, i) => `${i + 1}. ${gist(f)}`).join('\n')}\n\nRegroupe les frames 2 à ${all.length} en 3 à 5 grandes parties cohérentes, dans l’ordre du propos (tu peux réordonner si cela clarifie). Pour chaque partie : un titre court et fort (4 mots maximum), un sous-titre d’une phrase ou null, et les numéros de ses frames. Les frames qui sont déjà des titres de section ne doivent pas être listées : elles seront remplacées par la bulle de la partie. Indique aussi le numéro de la frame de conclusion (ou null). La frame 1 reste la couverture. Écris dans la langue de la présentation.${extra}`,
      8000,
      'low',
      signal,
    );
    const cover = all[0] as Frame;
    const used = new Set<number>([1]);
    const conclusion = plan.conclusion && plan.conclusion > 1 && plan.conclusion <= all.length ? plan.conclusion : null;
    if (conclusion) used.add(conclusion);
    const isHead = (f: Frame) => f.tone === 'hero' || (f.blocks[0]?.type === 'heading' && f.blocks[0].level === 1);
    const demote = (f: Frame): Frame =>
      isHead(f) ? { ...f, tone: 'default', blocks: f.blocks.map((b, i) => (i === 0 && b.type === 'heading' && b.level === 1 ? { ...b, level: 2 } : b)) } : f;
    const parts = plan.parts.filter((p) => p.frames.length || p.title);
    const ordered: Frame[] = [cover];
    const heads: Frame[] = [];
    parts.forEach((p, pi) => {
      const head = newFrame({
        layout: 'center',
        tone: 'hero',
        shape: 'circle',
        blocks: [
          block('heading', { text: p.title, level: 1, kicker: `Partie ${pi + 1}` }),
          ...(p.subtitle ? [block('text', { text: p.subtitle, size: 'lg' as const })] : []),
        ],
      });
      heads.push(head);
      ordered.push(head);
      for (const n of p.frames) {
        const f = all[n - 1];
        if (!f || used.has(n)) continue;
        used.add(n);
        ordered.push(demote(f));
      }
    });
    // Frames oubliées par le plan : rattachées à la dernière partie (sauf anciens titres de section).
    all.forEach((f, i) => {
      if (!used.has(i + 1) && !(isHead(f) && i > 0)) ordered.push(demote(f));
    });
    const end = conclusion ? all[conclusion - 1] : undefined;
    if (end) ordered.push({ ...end, tone: 'hero' });
    const dropped = all.filter((f, i) => i > 0 && !used.has(i + 1) && isHead(f));
    const keepIds = new Set(ordered.map((f) => f.id));
    const replaced = new Map(ordered.map((f) => [f.id, f]));
    let next: Deck = {
      ...deck,
      frames: [...deck.frames.filter((f) => !keepIds.has(f.id) && !dropped.includes(f) && f.shape !== 'invisible').map((f) => replaced.get(f.id) ?? f), ...ordered],
      path: ordered.map((f) => f.id),
    };
    next = arrange(next, 'topics');
    onProgress(1, 1);
    return {
      deck: next,
      before: all,
      after: orderedFrames(next).inPath.filter((f) => f.shape !== 'invisible'),
      pairs: false,
      summary: `${heads.length} thèmes créés${dropped.length ? `, ${dropped.length} ancien${dropped.length > 1 ? 's titres de section remplacés' : ' titre de section remplacé'}` : ''}.`,
    };
  } catch (e) {
    throw explain(e);
  }
}
