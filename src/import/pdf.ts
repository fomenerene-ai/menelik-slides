// Import PDF : texte structuré en frames (titres repérés à la taille de police), chaque page aussi en image.
import { asset, emptyDoc, plain, type Doc, type DocNode } from './doc';

export interface PdfLine {
  text: string;
  size: number;
  y: number;
}

export interface PdfPage {
  lines: PdfLine[];
  landscape: boolean;
  image?: string;
}

const BULLET = /^\s*([•●▪◦‣■□➢►\-–—*]|\d{1,2}[.)])\s+/;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Taille de texte la plus fréquente (pondérée par longueur) : le corps du texte. */
export function bodySize(pages: PdfPage[]): number {
  const w = new Map<number, number>();
  for (const p of pages) for (const l of p.lines) w.set(Math.round(l.size), (w.get(Math.round(l.size)) ?? 0) + l.text.length);
  let best = 12;
  let max = -1;
  for (const [s, n] of w) if (n > max) [best, max] = [s, n];
  return best;
}

/** Pages déjà découpées en lignes vers nœuds du document. */
export function pagesToDoc(pages: PdfPage[], title = ''): Doc {
  const slides = pages.filter((p) => p.landscape).length > pages.length / 2;
  const doc = emptyDoc(slides ? 'slides' : 'document', title);
  const body = bodySize(pages);
  let textless = 0;

  pages.forEach((page, pi) => {
    if (page.image) doc.assets.push(asset(page.image, `Page ${pi + 1}`));
    if (slides) doc.nodes.push({ t: 'break' });
    const lines = page.lines.filter((l) => l.text.trim() && !/^\s*\d{1,3}\s*$/.test(l.text));
    if (!lines.length) {
      textless++;
      if (page.image) doc.nodes.push({ t: 'img', src: page.image, alt: `Page ${pi + 1}` });
      return;
    }
    const top = Math.max(...lines.map((l) => l.size));
    let para: { text: string; size: number; y: number } | null = null;
    let li: Extract<DocNode, { t: 'li' }> | null = null;
    let first = true;
    let liY = 0;
    let liSize = 0;
    let lastH: { size: number; y: number; node: Extract<DocNode, { t: 'h' }> } | null = null;
    const flush = () => {
      if (para) doc.nodes.push({ t: 'p', text: esc(para.text) });
      para = null;
      li = null;
    };

    for (const l of lines) {
      const text = l.text.replace(/\s+/g, ' ').trim();
      const ratio = l.size / body;
      // Titre : nettement plus grand que le corps, court.
      const heading = ratio >= 1.25 && text.split(' ').length <= 16;
      if (heading) {
        // Titre sur deux lignes (même taille, lignes rapprochées) : on recolle.
        if (lastH && doc.nodes[doc.nodes.length - 1] === lastH.node && Math.abs(lastH.size - l.size) < 0.5 && Math.abs(l.y - lastH.y) < l.size * 1.6) {
          lastH.node.text += ' ' + esc(text);
          lastH.y = l.y;
          continue;
        }
        flush();
        const level: 1 | 2 | 3 = slides ? (first && l.size >= top - 0.5 ? 2 : 3) : ratio >= 1.8 ? 1 : ratio >= 1.4 ? 2 : 3;
        const node: Extract<DocNode, { t: 'h' }> = { t: 'h', level: pi === 0 && first && ratio >= 1.8 ? 1 : level, text: esc(text) };
        doc.nodes.push(node);
        lastH = { size: l.size, y: l.y, node };
        first = false;
        continue;
      }
      first = false;
      const b = text.match(BULLET);
      if (b) {
        flush();
        li = { t: 'li', text: esc(text.slice(b[0].length)), level: 0, ordered: /\d/.test(b[1] ?? '') };
        liY = l.y;
        liSize = l.size;
        doc.nodes.push(li);
        continue;
      }
      // Ligne de suite : rattachée à la puce ou au paragraphe si l'écart vertical est faible.
      const gapOk = (y: number) => Math.abs(y - l.y) < l.size * 1.9;
      const curLi = li as Extract<DocNode, { t: 'li' }> | null;
      if (curLi && !para && gapOk(liY) && l.size <= liSize + 0.5) {
        curLi.text += ' ' + esc(text);
        liY = l.y;
        continue;
      }
      const cur = para as { text: string; size: number; y: number } | null;
      if (cur && gapOk(cur.y) && Math.abs(cur.size - l.size) < 1) {
        cur.text = cur.text.endsWith('-') ? cur.text.slice(0, -1) + text : `${cur.text} ${text}`;
        cur.y = l.y;
        continue;
      }
      flush();
      para = { text, size: l.size, y: l.y };
    }
    flush();
  });

  if (textless === pages.length && pages.length) {
    doc.warnings.push('Ce PDF ne contient pas de texte lisible (document scanné ?) : chaque page est importée en image.');
  } else if (textless) {
    doc.warnings.push(`${textless} page${textless > 1 ? 's sans texte importées' : ' sans texte importée'} en image.`);
  }
  if (!doc.title) {
    const h = doc.nodes.find((n) => n.t === 'h');
    doc.title = h?.t === 'h' ? plain(h.text) : '';
  }
  return doc;
}

interface RawItem {
  str: string;
  transform: number[];
  height: number;
  hasEOL?: boolean;
}

/** Regroupe les morceaux de texte d'une page en lignes (même ligne de base). */
export function itemsToLines(items: RawItem[]): PdfLine[] {
  const lines: (PdfLine & { x: number })[] = [];
  let cur: (PdfLine & { x: number }) | null = null;
  for (const it of items) {
    const [a = 0, b = 0, , , x = 0, y = 0] = it.transform;
    const size = Math.round(Math.hypot(a, b) * 10) / 10 || it.height;
    if (!it.str && !it.hasEOL) continue;
    if (cur && Math.abs(cur.y - y) < Math.max(2, size * 0.4)) {
      const sep = cur.text.endsWith(' ') || it.str.startsWith(' ') || x - cur.x < 1 ? '' : ' ';
      cur.text += sep + it.str;
      cur.size = Math.max(cur.size, size);
      cur.x = x;
    } else if (it.str.trim()) {
      cur = { text: it.str, size, y, x };
      lines.push(cur);
    }
    if (it.hasEOL) cur = null;
  }
  // Coordonnées PDF : y croissant vers le haut, on lit de haut en bas.
  return lines.map(({ text, size, y }) => ({ text: text.trim(), size, y: -y })).filter((l) => l.text);
}

const MAX_PAGES = 80;

/** Lecture complète d'un PDF dans le navigateur (pdf.js chargé à la demande). */
export async function parsePdf(data: ArrayBuffer, onProgress?: (done: number, total: number) => void): Promise<Doc> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const task = pdfjs.getDocument({ data: new Uint8Array(data) });
  const pdf = await task.promise;
  const total = Math.min(pdf.numPages, MAX_PAGES);
  const pages: PdfPage[] = [];
  let title = '';
  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as { Title?: unknown };
    if (typeof info.Title === 'string') title = info.Title.trim();
  } catch {
    /* métadonnées absentes */
  }
  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter((it): it is RawItem & typeof it => 'str' in it) as unknown as RawItem[];
    const scale = Math.min(2, 1280 / Math.max(base.width, base.height) * (base.width > base.height ? 1 : 1.2));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    let image: string | undefined;
    try {
      await page.render({ canvas, viewport: vp }).promise;
      image = canvas.toDataURL('image/jpeg', 0.85);
    } catch {
      /* page non rendue : texte seul */
    }
    pages.push({ lines: itemsToLines(items), landscape: base.width > base.height, ...(image ? { image } : {}) });
    page.cleanup();
    onProgress?.(i, total);
  }
  await task.destroy();
  const doc = pagesToDoc(pages, /^(untitled|sans titre|microsoft)/i.test(title) ? '' : title);
  if (pdf.numPages > MAX_PAGES) doc.warnings.push(`Seules les ${MAX_PAGES} premières pages ont été importées.`);
  return doc;
}
