// Markdown et texte brut vers document intermédiaire.
import { asset, emptyDoc, plain, type Doc, type DocNode } from './doc';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Mise en forme en ligne : gras, italique, surlignage, liens, code. */
export function inline(md: string): string {
  let s = esc(md);
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a: string | undefined, b: string | undefined) => `<b>${a ?? b ?? ''}</b>`);
  s = s.replace(/==(.+?)==/g, '<mark>$1</mark>');
  s = s.replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
  s = s.replace(/(^|[\s(])_(?!\s)(.+?)_(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
  return s.trim();
}

const IMG = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)$/;
const LI = /^(\s*)([-*+•–—]|\d+[.)])\s+(.*)$/;

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => plain(inline(c.trim())));
}

/**
 * Analyse du Markdown. Les séparateurs « --- » (au moins deux) découpent en diapositives,
 * comme Marp ou les exports de Gamma.
 */
export function parseMarkdown(md: string, fallbackTitle = ''): Doc {
  const text = md.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, (fm) => (/^---\n(\w+:.*\n)+---\n$/.test(fm) ? '' : fm));
  const lines = text.split('\n');
  const rules = lines.filter((l) => /^\s*(---+|\*\*\*+|___+)\s*$/.test(l)).length;
  const doc = emptyDoc(rules >= 2 ? 'slides' : 'document');
  const nodes: DocNode[] = doc.nodes;
  let para: string[] = [];
  let quote: string[] = [];
  let inCode = false;
  let inNotes = false;

  const flushPara = () => {
    if (para.length) nodes.push({ t: 'p', text: inline(para.join(' ')) });
    para = [];
  };
  const flushQuote = () => {
    if (!quote.length) return;
    const all = quote.join(' ');
    const m = all.match(/^(.*?)\s*(?:[—–]|--)\s*([^—–]+)$/);
    nodes.push(m?.[1] && m[2] ? { t: 'quote', text: m[1], author: m[2].trim() } : { t: 'quote', text: all });
    quote = [];
  };
  const flush = () => {
    flushPara();
    flushQuote();
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      flush();
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      if (line.trim()) nodes.push({ t: 'p', text: esc(line.trim()) });
      continue;
    }
    // Notes d'orateur : bloc <!-- … --> ou ligne « Notes : … ».
    if (/^\s*<!--/.test(line)) {
      flush();
      let body = line.replace(/^\s*<!--/, '');
      inNotes = !body.includes('-->');
      while (inNotes && i + 1 < lines.length) {
        i++;
        body += '\n' + (lines[i] ?? '');
        if ((lines[i] ?? '').includes('-->')) inNotes = false;
      }
      const t = body.replace(/-->[\s\S]*$/, '').replace(/^\s*notes?\s*:?/i, '').trim();
      if (t) nodes.push({ t: 'notes', text: t });
      continue;
    }
    const notes = line.match(/^\s*notes?\s*:\s*(.+)$/i);
    if (notes?.[1]) {
      flush();
      nodes.push({ t: 'notes', text: notes[1] });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
      flush();
      if (doc.kind === 'slides') nodes.push({ t: 'break' });
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (h?.[1] && h[2] !== undefined) {
      flush();
      const level = Math.min(3, h[1].length) as 1 | 2 | 3;
      nodes.push({ t: 'h', level, text: inline(h[2]) });
      continue;
    }
    // Titres soulignés (=== ou ---) : la ligne précédente est un titre.
    if (/^=+\s*$/.test(line) && para.length === 1) {
      nodes.push({ t: 'h', level: 1, text: inline(para[0] ?? '') });
      para = [];
      continue;
    }
    const img = line.trim().match(IMG);
    if (img?.[2]) {
      flush();
      const src = img[2];
      if (/^(https?:|data:image\/)/.test(src)) {
        nodes.push({ t: 'img', src, ...(img[1] ? { alt: img[1] } : {}) });
        doc.assets.push(asset(src, img[1] || 'Image'));
      } else doc.warnings.push(`Image locale ignorée : ${src}`);
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      const rows: string[][] = [];
      let j = i;
      while (j < lines.length && /^\s*\|/.test(lines[j] ?? '')) {
        const l = lines[j] ?? '';
        if (!/^\s*\|?\s*:?-{2,}/.test(l)) rows.push(splitRow(l));
        j++;
      }
      i = j - 1;
      if (rows.length) nodes.push({ t: 'table', rows });
      continue;
    }
    const q = line.match(/^\s*>\s?(.*)$/);
    if (q) {
      flushPara();
      if (q[1]?.trim()) quote.push(q[1].trim());
      continue;
    }
    const li = line.match(LI);
    if (li?.[3] !== undefined && (li[2] !== '*' || !/\*\s*$/.test(li[3]))) {
      flush();
      const indent = (li[1] ?? '').replace(/\t/g, '  ').length;
      nodes.push({ t: 'li', text: inline(li[3]), level: Math.min(2, Math.floor(indent / 2)), ordered: /\d/.test(li[2] ?? '') });
      continue;
    }
    // Suite d'un élément de liste sur la ligne suivante (indentée).
    const last = nodes[nodes.length - 1];
    if (last?.t === 'li' && /^\s{2,}\S/.test(raw) && !para.length) {
      last.text += ' ' + inline(line.trim());
      continue;
    }
    flushQuote();
    para.push(line.trim());
  }
  flush();

  const firstH = nodes.find((n) => n.t === 'h');
  doc.title = firstH && firstH.t === 'h' && firstH.level === 1 ? plain(firstH.text) : fallbackTitle;
  return doc;
}

/**
 * Texte brut (copié d'un document, d'une page web) : repère les titres probables
 * (lignes courtes isolées, sans ponctuation finale) puis passe par l'analyse Markdown.
 */
export function parsePlainText(text: string, fallbackTitle = ''): Doc {
  const src = text.replace(/\r\n?/g, '\n');
  if (/^#{1,3}\s/m.test(src) || /^\s*[-*]\s/m.test(src)) return parseMarkdown(src, fallbackTitle);
  const blocks = src.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];
  blocks.forEach((b, i) => {
    const lines = b.split('\n').map((l) => l.trim());
    const one = lines.length === 1 ? (lines[0] ?? '') : '';
    const looksTitle = one.length > 0 && one.length <= 80 && !/[.!?:;,]$/.test(one) && one.split(' ').length <= 12;
    if (looksTitle) out.push(`${i === 0 ? '#' : '##'} ${one}`);
    else out.push(lines.map((l) => (/^[•·▪◦‣]\s*/.test(l) ? l.replace(/^[•·▪◦‣]\s*/, '- ') : l)).join('\n'));
  });
  return parseMarkdown(out.join('\n\n'), fallbackTitle);
}
