// Modèle intermédiaire commun à tous les imports (pptx, docx, PDF, Markdown, URL),
// puis conversion fidèle en frames : aucune réécriture, seulement une mise en page.
import { block, newDeck, newFrame, stripTags, uid, type Asset, type Block, type Chart, type Deck, type Frame } from '../core/model';
import { arrange } from '../core/arrange';
import { plainToRich, sanitize } from '../core/rich';

export type DocNode =
  /** Nouvelle frame forcée (diapositive ou page). */
  | { t: 'break' }
  | { t: 'h'; level: 1 | 2 | 3; text: string; kicker?: string }
  | { t: 'p'; text: string }
  | { t: 'li'; text: string; level: number; ordered: boolean }
  | { t: 'img'; src: string; alt?: string }
  | { t: 'table'; rows: string[][] }
  | { t: 'quote'; text: string; author?: string }
  | { t: 'chart'; chart: Chart }
  | { t: 'notes'; text: string };

export interface Doc {
  title: string;
  /** slides : une frame par diapositive ; document : découpage par titres. */
  kind: 'slides' | 'document';
  nodes: DocNode[];
  assets: Asset[];
  /** Avertissements à montrer (éléments ignorés, PDF scanné…). */
  warnings: string[];
}

export function emptyDoc(kind: Doc['kind'], title = ''): Doc {
  return { title, kind, nodes: [], assets: [], warnings: [] };
}

/** Texte brut vers texte riche sûr. */
export const rich = (s: string) => plainToRich(s.replace(/\s+/g, ' ').trim());
export const plain = (s: string) => stripTags(s).replace(/\s+/g, ' ').trim();
const words = (s: string) => plain(s).split(' ').filter(Boolean).length;
/** Un titre est déjà en gras : le gras qui l'enveloppe entièrement est retiré. */
const unbold = (s: string) => {
  const m = s.trim().match(/^<b>(.*)<\/b>$/s);
  return m?.[1] && !/<\/?b>/.test(m[1]) ? m[1] : s;
};

// Limites d'une frame de document (au-delà : frame « suite »).
const MAX_WORDS = 95;
const MAX_ITEMS = 7;

interface Draft {
  heading?: string;
  kicker?: string;
  level: 1 | 2;
  blocks: Block[];
  media?: string;
  notes: string[];
  words: number;
  items: number;
  heavy: number;
}

const draft = (heading?: string, level: 1 | 2 = 2, kicker?: string): Draft => ({
  ...(heading !== undefined ? { heading } : {}),
  ...(kicker !== undefined ? { kicker } : {}),
  level,
  blocks: [],
  notes: [],
  words: 0,
  items: 0,
  heavy: 0,
});

function finish(d: Draft, slides: boolean, first: boolean): Frame | null {
  const content = d.blocks;
  if (!d.heading && !content.length && !d.media) return null;
  const blocks: Block[] = [];
  if (d.heading !== undefined) blocks.push(block('heading', { text: sanitize(unbold(d.heading)), level: d.level, ...(d.kicker ? { kicker: plain(d.kicker) } : {}) }));
  blocks.push(...content);
  const onlyTitle = content.every((b) => b.type === 'text') && content.length <= 2 && content.reduce((n, b) => n + words(b.type === 'text' ? b.text : ''), 0) < 30;
  const hero = (first || d.level === 1) && onlyTitle && !d.media;
  const f = newFrame({
    blocks: blocks.length ? blocks : [block('heading', { text: '', level: 2 })],
    notes: d.notes.join('\n\n'),
    layout: hero ? 'center' : 'stack',
    tone: hero ? 'hero' : 'default',
    valign: !hero && d.words + d.items * 8 > 60 ? 'top' : 'center',
  });
  if (hero && d.heading !== undefined) {
    const h = f.blocks[0];
    if (h?.type === 'heading') f.blocks[0] = { ...h, level: 1 };
    // Sous-titre agrandi sur une frame de titre.
    f.blocks = f.blocks.map((b) => (b.type === 'text' ? { ...b, size: 'lg' } : b));
  }
  if (d.media) {
    const hasText = content.some((b) => b.type !== 'image');
    if (hasText) Object.assign(f, { layout: 'split', media: d.media, side: 'right' });
    else if (d.heading) f.blocks.push(block('image', { src: d.media, fit: slides ? 'contain' : 'cover' }));
    else Object.assign(f, { layout: 'cover', media: d.media, overlay: 0 });
  }
  return f;
}

/** Convertit un document importé en frames, fidèlement (aucune reformulation). */
export function docToFrames(doc: Doc): Frame[] {
  const frames: Frame[] = [];
  const slides = doc.kind === 'slides';
  let cur = draft();
  let list: { items: string[]; ordered: boolean } | null = null;
  let section: string | undefined;

  const push = () => {
    flushList();
    const f = finish(cur, slides, frames.length === 0);
    if (f) frames.push(f);
  };
  const flushList = () => {
    if (!list || !list.items.length) return;
    cur.blocks.push(block('bullets', { items: list.items, style: list.ordered ? 'number' : 'dot' }));
    list = null;
  };
  // Document : passe à une frame « suite » si la frame courante est pleine.
  const room = (w: number, items = 0, heavy = 0) => {
    if (slides) return;
    const full = cur.words + w > MAX_WORDS || cur.items + items > MAX_ITEMS || cur.heavy + heavy > 1 || (heavy && cur.words > 45);
    if (!full || (!cur.blocks.length && !list)) return;
    const h = cur.heading;
    push();
    cur = draft(h ? `${plain(h)} (suite)` : undefined, 2, section);
  };

  for (const n of doc.nodes) {
    switch (n.t) {
      case 'break':
        push();
        cur = draft();
        break;
      case 'h': {
        if (slides && cur.heading === undefined && !cur.blocks.length && !list) {
          cur.heading = n.text;
          cur.level = n.level === 1 ? 1 : 2;
          if (n.kicker) cur.kicker = n.kicker;
          break;
        }
        if (slides) {
          // Second titre dans une diapositive : sous-titre.
          flushList();
          cur.blocks.push(block('text', { text: n.text, size: 'lg' }));
          cur.words += words(n.text);
          break;
        }
        push();
        if (n.level === 1) section = plain(n.text);
        cur = draft(n.text, n.level === 1 ? 1 : 2, n.kicker ?? (n.level === 3 ? section : undefined));
        break;
      }
      case 'p': {
        const w = words(n.text);
        if (!w) break;
        flushList();
        room(w);
        cur.blocks.push(block('text', { text: n.text, size: w > 60 ? 'sm' : 'md' }));
        cur.words += w;
        break;
      }
      case 'li': {
        const w = words(n.text);
        if (!w) break;
        if (list && list.items.length >= MAX_ITEMS && !slides) flushList();
        if (!list) {
          room(w, 1);
          list = { items: [], ordered: n.ordered };
        }
        // Sous-niveaux aplatis : préfixe discret pour garder la hiérarchie lisible.
        list.items.push(n.level > 0 ? `<i>${n.text}</i>` : n.text);
        cur.words += w;
        cur.items += 1;
        break;
      }
      case 'img':
        flushList();
        if (!cur.media && !slides) room(0, 0, 1);
        if (!cur.media) cur.media = n.src;
        else cur.blocks.push(block('image', { src: n.src, fit: 'contain', ...(n.alt ? { alt: n.alt } : {}) }));
        cur.heavy += 1;
        break;
      case 'table':
        if (!n.rows.length) break;
        flushList();
        room(0, 0, 1);
        cur.blocks.push(block('table', { rows: n.rows.slice(0, 12).map((r) => r.slice(0, 6)), header: true }));
        cur.heavy += 1;
        break;
      case 'quote':
        flushList();
        room(words(n.text));
        cur.blocks.push(block('quote', { text: plain(n.text), author: n.author ?? '' }));
        cur.words += words(n.text);
        break;
      case 'chart':
        flushList();
        room(0, 0, 1);
        cur.blocks.push(block('chart', { chart: n.chart }));
        cur.heavy += 1;
        break;
      case 'notes':
        if (n.text.trim()) cur.notes.push(n.text.trim());
        break;
    }
  }
  push();

  // Document sans titre initial : frame de couverture avec le titre du document.
  if (!slides && doc.title) {
    const first = frames[0];
    const firstTitle = first?.blocks[0]?.type === 'heading' ? plain(first.blocks[0].text) : '';
    if (!first || first.tone !== 'hero' || firstTitle !== plain(doc.title)) {
      frames.unshift(newFrame({ layout: 'center', tone: 'hero', blocks: [block('heading', { text: rich(doc.title), level: 1 })] }));
    }
  }
  return frames;
}

/** Présentation complète issue d'un import. */
export function docToDeck(doc: Doc, themeId: string): Deck {
  const frames = docToFrames(doc);
  const head = frames[0]?.blocks.find((b) => b.type === 'heading');
  const title = plain(doc.title) || (head?.type === 'heading' ? plain(head.text) : '') || 'Présentation importée';
  const deck = newDeck(title, themeId, frames.length ? frames : undefined);
  // La bibliothèque garde toutes les images, placées ou non (pages de PDF, images secondaires).
  const assets = doc.assets.filter((a, i, all) => all.findIndex((x) => x.src === a.src) === i);
  return arrange({ ...deck, ...(assets.length ? { assets } : {}) }, 'row');
}

export function asset(src: string, label: string): Asset {
  return { id: uid(), src, label };
}
