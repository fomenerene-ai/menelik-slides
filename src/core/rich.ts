// Texte riche restreint : <b>, <i>, <u>, <mark>, <br>. Fonctionne sans DOM (tests, export).

const ALLOWED: Record<string, string> = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', mark: 'mark', br: 'br' };

function escapeText(s: string): string {
  return s.replace(/&(?!(amp|lt|gt|quot|#39|nbsp);)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Nettoie un HTML issu d'un contentEditable ou d'un collage. */
export function sanitize(html: string): string {
  let out = '';
  const re = /<\/?([a-zA-Z0-9]+)[^>]*>|([^<]+)/g;
  let m: RegExpExecArray | null;
  const open: string[] = [];
  // Les blocs (div, p) produits par contentEditable deviennent des retours à la ligne.
  while ((m = re.exec(html))) {
    if (m[2] !== undefined) {
      out += escapeText(m[2].replace(/&nbsp;/g, ' '));
      continue;
    }
    const tag = (m[1] ?? '').toLowerCase();
    const closing = m[0].startsWith('</');
    const mapped = ALLOWED[tag];
    if (tag === 'div' || tag === 'p' || tag === 'li') {
      if (!closing && out && !out.endsWith('<br>')) out += '<br>';
      continue;
    }
    if (!mapped) continue;
    if (mapped === 'br') {
      out += '<br>';
      continue;
    }
    if (closing) {
      const idx = open.lastIndexOf(mapped);
      if (idx >= 0) {
        for (let k = open.length - 1; k >= idx; k--) out += `</${open[k]}>`;
        open.splice(idx);
      }
    } else {
      open.push(mapped);
      out += `<${mapped}>`;
    }
  }
  for (let k = open.length - 1; k >= 0; k--) out += `</${open[k]}>`;
  return out.replace(/(<br>)+$/, '').replace(/<(b|i|u|mark)><\/\1>/g, '');
}

export interface Run {
  text: string;
  b: boolean;
  i: boolean;
  u: boolean;
  mark: boolean;
  br?: boolean;
}

function decode(s: string): string {
  return s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/** Découpe un texte riche en segments mis en forme (pour PowerPoint). */
export function toRuns(html: string): Run[] {
  const runs: Run[] = [];
  const st = { b: 0, i: 0, u: 0, mark: 0 };
  const re = /<(\/?)(b|i|u|mark|br)\s*\/?>|([^<]+)|<[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[3] !== undefined) {
      runs.push({ text: decode(m[3]), b: st.b > 0, i: st.i > 0, u: st.u > 0, mark: st.mark > 0 });
      continue;
    }
    const tag = (m[2] ?? '').toLowerCase() as keyof typeof st | 'br' | '';
    if (!tag) continue;
    if (tag === 'br') {
      runs.push({ text: '', b: false, i: false, u: false, mark: false, br: true });
      continue;
    }
    st[tag] += m[1] ? -1 : 1;
    if (st[tag] < 0) st[tag] = 0;
  }
  return runs;
}

export function plainToRich(s: string): string {
  return escapeText(s).replace(/\n/g, '<br>');
}
