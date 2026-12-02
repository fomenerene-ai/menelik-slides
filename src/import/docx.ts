// Import Word (.docx) : titres (styles), paragraphes, listes, tableaux, images, graphiques, citations.
import JSZip from 'jszip';
import { asset, emptyDoc, plain, type Doc } from './doc';
import { parseChart, zipImage, type ImageOpts } from './pptx';
import { find, findAll, kid, kids, parseRels, parseXml, textOf, type XNode } from './xml';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const on = (n: XNode | undefined) => !!n && !['0', 'false', 'none'].includes(n.attrs['w:val'] ?? '');

type Kind = { t: 'h'; level: 1 | 2 | 3 } | { t: 'title' } | { t: 'quote' } | { t: 'p' };

/** Style Word vers rôle : par nom (« heading 1 », « Title », « Quote ») ou niveau de plan. */
function styleRoles(xml: string | undefined): Map<string, Kind> {
  const map = new Map<string, Kind>();
  if (!xml) return map;
  for (const s of findAll(parseXml(xml), 'w:style')) {
    const id = s.attrs['w:styleId'];
    if (!id) continue;
    const name = (kid(s, 'w:name')?.attrs['w:val'] ?? id).toLowerCase();
    const outline = kid(kid(s, 'w:pPr'), 'w:outlineLvl')?.attrs['w:val'];
    const hm = name.match(/^(heading|titre)\s*(\d)/);
    if (name === 'title' || name === 'titre') map.set(id, { t: 'title' });
    else if (hm?.[2]) map.set(id, { t: 'h', level: Math.min(3, Number(hm[2])) as 1 | 2 | 3 });
    else if (outline !== undefined && Number(outline) < 9) map.set(id, { t: 'h', level: Math.min(3, Number(outline) + 1) as 1 | 2 | 3 });
    else if (/quote|citation/.test(name)) map.set(id, { t: 'quote' });
  }
  return map;
}

/** Numérotation : (numId, niveau) vers liste ordonnée ou non. */
function numbering(xml: string | undefined): (numId: string, lvl: number) => boolean {
  if (!xml) return () => false;
  const root = parseXml(xml);
  const abs = new Map<string, XNode>();
  for (const a of findAll(root, 'w:abstractNum')) abs.set(a.attrs['w:abstractNumId'] ?? '', a);
  const nums = new Map<string, string>();
  for (const n of findAll(root, 'w:num')) nums.set(n.attrs['w:numId'] ?? '', kid(n, 'w:abstractNumId')?.attrs['w:val'] ?? '');
  return (numId, lvl) => {
    const a = abs.get(nums.get(numId) ?? '');
    const l = kids(a, 'w:lvl').find((x) => Number(x.attrs['w:ilvl'] ?? 0) === lvl);
    const fmt = kid(l, 'w:numFmt')?.attrs['w:val'] ?? 'bullet';
    return fmt !== 'bullet' && fmt !== 'none';
  };
}

export async function parseDocx(data: ArrayBuffer | Uint8Array, opts: ImageOpts = {}): Promise<Doc> {
  const zip = await JSZip.loadAsync(data);
  const main = await zip.file('word/document.xml')?.async('string');
  if (!main) throw new Error('Ce fichier ne ressemble pas à un document Word.');
  const rels = parseRels((await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? null, 'word/');
  const roles = styleRoles(await zip.file('word/styles.xml')?.async('string'));
  const ordered = numbering(await zip.file('word/numbering.xml')?.async('string'));
  const doc = emptyDoc('document');
  const core = await zip.file('docProps/core.xml')?.async('string');
  const coreTitle = core ? plain(textOf(find(parseXml(core), 'dc:title'))) : '';
  let title = '';

  // Texte riche d'un paragraphe ; les images et graphiques rencontrés sont collectés à part.
  const runs = (p: XNode, media: XNode[]): string => {
    let out = '';
    for (const c of kids(p)) {
      if (c.name === 'w:r') {
        const pr = kid(c, 'w:rPr');
        let t = '';
        for (const k of kids(c)) {
          if (k.name === 'w:t') t += esc(textOf(k));
          else if (k.name === 'w:tab') t += ' ';
          else if (k.name === 'w:br' && k.attrs['w:type'] !== 'page') t += '<br>';
          else if (k.name === 'w:drawing' || k.name === 'w:pict') media.push(k);
        }
        if (!t) continue;
        if (on(kid(pr, 'w:b'))) t = `<b>${t}</b>`;
        if (on(kid(pr, 'w:i'))) t = `<i>${t}</i>`;
        if (on(kid(pr, 'w:u'))) t = `<u>${t}</u>`;
        if (kid(pr, 'w:highlight')) t = `<mark>${t}</mark>`;
        out += t;
      } else if (['w:hyperlink', 'w:ins', 'w:smartTag', 'w:sdt', 'w:sdtContent', 'w:fldSimple'].includes(c.name)) {
        out += runs(c, media);
      }
    }
    return out.replace(/<\/(b|i|u|mark)><\1>/g, '').replace(/(<br>)+$/, '').trim();
  };

  const addMedia = async (m: XNode) => {
    const blip = find(m, 'a:blip')?.attrs['r:embed'] ?? find(m, 'v:imagedata')?.attrs['r:id'];
    const rel = blip ? rels.get(blip) : undefined;
    if (rel && !rel.external) {
      const src = await zipImage(zip, rel.target, opts, doc.warnings);
      if (src) {
        const alt = find(m, 'wp:docPr')?.attrs.descr ?? '';
        doc.nodes.push({ t: 'img', src, ...(alt ? { alt } : {}) });
        doc.assets.push(asset(src, alt || `Image ${doc.assets.length + 1}`));
      }
      return;
    }
    const ch = find(m, 'c:chart');
    const crel = ch ? rels.get(ch.attrs['r:id'] ?? '') : undefined;
    if (crel) {
      const cx = await zip.file(crel.target)?.async('string');
      const chart = cx ? parseChart(cx) : null;
      if (chart) doc.nodes.push({ t: 'chart', chart });
    }
  };

  const para = async (p: XNode) => {
    const pr = kid(p, 'w:pPr');
    const media: XNode[] = [];
    const text = runs(p, media);
    const style = kid(pr, 'w:pStyle')?.attrs['w:val'] ?? '';
    const role = roles.get(style) ?? (/^(heading|titre)(\d)$/i.test(style) ? ({ t: 'h', level: Math.min(3, Number(style.slice(-1))) as 1 | 2 | 3 } as Kind) : style === 'Title' ? ({ t: 'title' } as Kind) : ({ t: 'p' } as Kind));
    const numPr = kid(pr, 'w:numPr');
    if (plain(text)) {
      if (role.t === 'title') {
        if (!title) title = plain(text);
        doc.nodes.push({ t: 'h', level: 1, text });
      } else if (role.t === 'h') doc.nodes.push({ t: 'h', level: role.level, text });
      else if (role.t === 'quote') doc.nodes.push({ t: 'quote', text });
      else if (numPr) {
        const lvl = Number(kid(numPr, 'w:ilvl')?.attrs['w:val'] ?? 0) || 0;
        doc.nodes.push({ t: 'li', text, level: lvl, ordered: ordered(kid(numPr, 'w:numId')?.attrs['w:val'] ?? '', lvl) });
      } else doc.nodes.push({ t: 'p', text });
    }
    for (const m of media) await addMedia(m);
  };

  const table = (tbl: XNode) => {
    const rows = kids(tbl, 'w:tr').map((tr) =>
      kids(tr, 'w:tc').map((tc) =>
        plain(
          findAll(tc, 'w:p')
            .map((p) => runs(p, []))
            .join(' '),
        ),
      ),
    );
    if (rows.some((r) => r.some(Boolean))) doc.nodes.push({ t: 'table', rows });
  };

  const walk = async (parent: XNode | undefined) => {
    for (const n of kids(parent)) {
      if (n.name === 'w:p') await para(n);
      else if (n.name === 'w:tbl') table(n);
      else if (n.name === 'w:sdt') await walk(kid(n, 'w:sdtContent'));
    }
  };
  await walk(find(parseXml(main), 'w:body'));

  doc.title = coreTitle || title;
  if (!doc.nodes.length) doc.warnings.push('Le document semble vide.');
  return doc;
}
