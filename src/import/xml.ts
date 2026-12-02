// Analyseur XML minimal (Office Open XML) : sans DOM, donc utilisable dans le navigateur et les tests.

export interface XNode {
  name: string;
  attrs: Record<string, string>;
  children: (XNode | string)[];
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e] ?? '';
  });
}

const ATTR = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

export function parseXml(xml: string): XNode {
  const root: XNode = { name: '#root', attrs: {}, children: [] };
  const stack: XNode[] = [root];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    const top = stack[stack.length - 1] as XNode;
    if (lt < 0) {
      const t = xml.slice(i);
      if (t.trim()) top.children.push(decodeEntities(t));
      break;
    }
    if (lt > i) top.children.push(decodeEntities(xml.slice(i, lt)));
    if (xml.startsWith('<!--', lt)) {
      const e = xml.indexOf('-->', lt);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const e = xml.indexOf(']]>', lt);
      top.children.push(xml.slice(lt + 9, e < 0 ? n : e));
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (xml.startsWith('<?', lt) || xml.startsWith('<!', lt)) {
      const e = xml.indexOf('>', lt);
      i = e < 0 ? n : e + 1;
      continue;
    }
    const gt = xml.indexOf('>', lt);
    if (gt < 0) break;
    const raw = xml.slice(lt + 1, gt);
    i = gt + 1;
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      // Ferme jusqu'à la balise correspondante (tolère un XML mal formé).
      for (let k = stack.length - 1; k > 0; k--) {
        if ((stack[k] as XNode).name === name) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    const self = raw.endsWith('/');
    const body = self ? raw.slice(0, -1) : raw;
    const sp = body.search(/\s/);
    const name = sp < 0 ? body : body.slice(0, sp);
    const attrs: Record<string, string> = {};
    if (sp >= 0) {
      for (const m of body.slice(sp).matchAll(ATTR)) attrs[m[1] as string] = decodeEntities(m[3] ?? m[4] ?? '');
    }
    const node: XNode = { name, attrs, children: [] };
    top.children.push(node);
    if (!self) stack.push(node);
  }
  return root;
}

const isNode = (c: XNode | string): c is XNode => typeof c !== 'string';

/** Enfants directs portant ce nom. */
export function kids(n: XNode | undefined, name?: string): XNode[] {
  if (!n) return [];
  return n.children.filter(isNode).filter((c) => !name || c.name === name);
}

export function kid(n: XNode | undefined, name: string): XNode | undefined {
  return kids(n, name)[0];
}

/** Descendants portant ce nom (ordre du document). */
export function findAll(n: XNode | undefined, name: string, out: XNode[] = []): XNode[] {
  if (!n) return out;
  for (const c of n.children) {
    if (!isNode(c)) continue;
    if (c.name === name) out.push(c);
    findAll(c, name, out);
  }
  return out;
}

export function find(n: XNode | undefined, name: string): XNode | undefined {
  if (!n) return undefined;
  for (const c of n.children) {
    if (!isNode(c)) continue;
    if (c.name === name) return c;
    const d = find(c, name);
    if (d) return d;
  }
  return undefined;
}

/** Texte de tous les descendants. */
export function textOf(n: XNode | undefined): string {
  if (!n) return '';
  return n.children.map((c) => (isNode(c) ? textOf(c) : c)).join('');
}

/** Chemin relatif d'une cible de relation (« ../media/image1.png » depuis « ppt/slides/ »). */
export function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').filter(Boolean);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** Relations d'une partie OOXML : identifiant vers chemin absolu dans l'archive. */
export function parseRels(xml: string | null, dir: string): Map<string, { target: string; type: string; external: boolean }> {
  const map = new Map<string, { target: string; type: string; external: boolean }>();
  if (!xml) return map;
  for (const r of findAll(parseXml(xml), 'Relationship')) {
    const id = r.attrs.Id;
    const t = r.attrs.Target;
    if (!id || !t) continue;
    const external = r.attrs.TargetMode === 'External';
    map.set(id, { target: external ? t : resolvePath(dir, t), type: r.attrs.Type ?? '', external });
  }
  return map;
}
