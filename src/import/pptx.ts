// Import PowerPoint (.pptx) : textes, listes, images, tableaux, graphiques, notes, ordre des diapositives.
import JSZip from 'jszip';
import type { Chart, ChartType } from '../core/model';
import { asset, emptyDoc, plain, type Doc, type DocNode } from './doc';
import { find, findAll, kid, kids, parseRels, parseXml, textOf, type XNode } from './xml';

export interface ImageOpts {
  /** Convertit une image embarquée (réduction de taille par exemple). Par défaut : data URL. */
  image?: (bytes: Uint8Array, mime: string) => Promise<string>;
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

export const mimeOf = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''];

function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function zipImage(zip: JSZip, path: string, opts: ImageOpts, warnings: string[]): Promise<string | null> {
  const f = zip.file(path);
  const mime = mimeOf(path);
  if (!f) return null;
  if (!mime) {
    warnings.push(`Image au format non pris en charge ignorée (${path.split('/').pop() ?? path}).`);
    return null;
  }
  const bytes = await f.async('uint8array');
  return opts.image ? opts.image(bytes, mime) : `data:${mime};base64,${b64(bytes)}`;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Paragraphe DrawingML (a:p) vers texte riche. */
export function runsToRich(p: XNode): string {
  let out = '';
  for (const c of kids(p)) {
    if (c.name === 'a:br') out += '<br>';
    else if (c.name === 'a:r' || c.name === 'a:fld') {
      const t = esc(textOf(kid(c, 'a:t')));
      if (!t) continue;
      const pr = kid(c, 'a:rPr')?.attrs ?? {};
      let s = t;
      if (pr.b === '1' || pr.b === 'true') s = `<b>${s}</b>`;
      if (pr.i === '1' || pr.i === 'true') s = `<i>${s}</i>`;
      if (pr.u && pr.u !== 'none') s = `<u>${s}</u>`;
      out += s;
    }
  }
  return out.replace(/<\/b><b>|<\/i><i>|<\/u><u>/g, '').replace(/(<br>)+$/, '').trim();
}

interface Para {
  text: string;
  level: number;
  bullet: 'none' | 'dot' | 'number' | 'inherit';
  /** Taille de police en centièmes de point (0 si héritée). */
  size: number;
}

function paraSize(p: XNode): number {
  const sizes = [...findAll(p, 'a:rPr'), ...findAll(p, 'a:endParaRPr'), ...findAll(kid(p, 'a:pPr'), 'a:defRPr')].map((r) => Number(r.attrs.sz) || 0);
  return Math.max(0, ...sizes);
}

function paras(sp: XNode): Para[] {
  const body = kid(sp, 'p:txBody') ?? kid(sp, 'a:txBody');
  return kids(body, 'a:p')
    .map((p) => {
      const pr = kid(p, 'a:pPr');
      const bullet: Para['bullet'] = kid(pr, 'a:buNone') ? 'none' : kid(pr, 'a:buAutoNum') ? 'number' : kid(pr, 'a:buChar') ? 'dot' : 'inherit';
      return { text: runsToRich(p), level: Number(pr?.attrs.lvl ?? 0) || 0, bullet, size: paraSize(p) };
    })
    .filter((p) => plain(p.text));
}

const CHART_KINDS: Record<string, ChartType> = {
  'c:barChart': 'bar',
  'c:bar3DChart': 'bar',
  'c:lineChart': 'line',
  'c:line3DChart': 'line',
  'c:areaChart': 'area',
  'c:area3DChart': 'area',
  'c:pieChart': 'pie',
  'c:pie3DChart': 'pie',
  'c:doughnutChart': 'donut',
};

function cache(n: XNode | undefined): string[] {
  const multi = find(n, 'c:multiLvlStrCache');
  // Catégories sur plusieurs niveaux : le premier niveau porte les libellés.
  const c = multi ? find(multi, 'c:lvl') : (find(n, 'c:strCache') ?? find(n, 'c:numCache'));
  const pts = kids(c, 'c:pt');
  const out: string[] = [];
  for (const pt of pts) out[Number(pt.attrs.idx ?? out.length)] = textOf(kid(pt, 'c:v'));
  return Array.from(out, (v) => v ?? '');
}

/** Graphique DrawingML (chartN.xml) vers graphique natif. */
export function parseChart(xml: string): Chart | null {
  const plot = find(parseXml(xml), 'c:plotArea');
  const group = kids(plot).find((k) => k.name in CHART_KINDS);
  if (!group) return null;
  let type = CHART_KINDS[group.name] ?? 'bar';
  if (type === 'bar' && kid(group, 'c:barDir')?.attrs.val === 'bar') type = 'hbar';
  const sers = kids(group, 'c:ser');
  let labels: string[] = [];
  const series = sers.map((s, i) => {
    const cat = cache(kid(s, 'c:cat'));
    if (cat.length > labels.length) labels = cat;
    const name = textOf(find(kid(s, 'c:tx'), 'c:v')) || `Série ${i + 1}`;
    return { name, values: cache(kid(s, 'c:val')).map((v) => Number(v) || 0) };
  });
  if (!series.length) return null;
  const n = Math.max(...series.map((s) => s.values.length));
  if (labels.length < n) labels = Array.from({ length: n }, (_, i) => labels[i] ?? String(i + 1));
  const fmt = find(plot, 'c:numFmt')?.attrs.formatCode ?? '';
  return { type, labels, series: type === 'pie' || type === 'donut' ? series.slice(0, 1) : series, ...(fmt.includes('%') ? { unit: '%' } : {}) };
}

function tableRows(tbl: XNode): string[][] {
  return kids(tbl, 'a:tr').map((tr) =>
    kids(tr, 'a:tc')
      .filter((tc) => tc.attrs.hMerge !== '1' && tc.attrs.vMerge !== '1')
      .map((tc) => plain(kids(kid(tc, 'a:txBody'), 'a:p').map(runsToRich).join(' '))),
  );
}

const SKIP_PH = new Set(['dt', 'ftr', 'sldNum', 'hdr', 'sldImg']);

interface Shape {
  /** Zone de texte libre (sans espace réservé), candidate au rôle de titre. */
  free?: { paras: Para[]; size: number };
  y: number;
  x: number;
  order: number;
  nodes: DocNode[];
  title?: boolean;
}

function pos(n: XNode): { x: number; y: number } | null {
  const off = find(kid(n, 'p:spPr') ?? kid(n, 'p:xfrm') ?? kid(n, 'p:grpSpPr'), 'a:off');
  return off ? { x: Number(off.attrs.x) || 0, y: Number(off.attrs.y) || 0 } : null;
}

/** Part de la diapositive couverte par une image (0 à 1), null si inconnue. */
function picShare(n: XNode, size: { cx: number; cy: number } | null): number | null {
  const ext = find(kid(n, 'p:spPr'), 'a:ext');
  if (!ext || !size) return null;
  return ((Number(ext.attrs.cx) || 0) * (Number(ext.attrs.cy) || 0)) / (size.cx * size.cy);
}

async function readSlide(zip: JSZip, path: string, opts: ImageOpts, doc: Doc, index: number, size: { cx: number; cy: number } | null): Promise<DocNode[]> {
  const xml = await zip.file(path)?.async('string');
  if (!xml) return [];
  const dir = path.replace(/[^/]+$/, '');
  const relsPath = `${dir}_rels/${path.split('/').pop() ?? ''}.rels`;
  const rels = parseRels((await zip.file(relsPath)?.async('string')) ?? null, dir);
  const root = parseXml(xml);
  const tree = find(root, 'p:spTree');
  const shapes: Shape[] = [];
  let order = 0;

  const walk = async (parent: XNode | undefined) => {
    for (const n of kids(parent)) {
      const at = pos(n);
      const sh: Shape = { y: at?.y ?? -1, x: at?.x ?? 0, order: order++, nodes: [] };
      if (n.name === 'p:grpSp') {
        await walk(n);
        continue;
      }
      if (n.name === 'p:sp') {
        const ph = find(kid(n, 'p:nvSpPr'), 'p:ph');
        const type = ph ? (ph.attrs.type ?? 'body') : null;
        if (type && SKIP_PH.has(type)) continue;
        const ps = paras(n);
        if (!ps.length) continue;
        if (type === 'title' || type === 'ctrTitle') {
          sh.title = true;
          sh.y = -2;
          sh.nodes.push({ t: 'h', level: type === 'ctrTitle' ? 1 : 2, text: ps.map((p) => p.text).join(' ') });
        } else if (type === 'subTitle') {
          ps.forEach((p) => sh.nodes.push({ t: 'p', text: p.text }));
        } else {
          // Corps : liste à puces par défaut (héritée du masque), texte libre : paragraphes.
          const isBody = type !== null;
          const listy = ps.filter((p) => p.bullet === 'dot' || p.bullet === 'number' || (isBody && p.bullet === 'inherit')).length;
          const asList = listy > 0 && (ps.length > 1 || ps[0]?.bullet === 'dot' || ps[0]?.bullet === 'number');
          for (const p of ps) {
            // Numéro de page posé en zone de texte : ignoré.
            if (!isBody && ps.length === 1 && /^\s*(\d{1,3}|[A-Za-z])\s*$/.test(plain(p.text))) continue;
            if (asList && p.bullet !== 'none') sh.nodes.push({ t: 'li', text: p.text, level: p.level, ordered: p.bullet === 'number' });
            else sh.nodes.push({ t: 'p', text: p.text });
          }
          if (!isBody && !asList) sh.free = { paras: ps, size: Math.max(...ps.map((p) => p.size)) };
        }
      } else if (n.name === 'p:pic') {
        const id = find(n, 'a:blip')?.attrs['r:embed'];
        const rel = id ? rels.get(id) : undefined;
        if (rel && !rel.external) {
          // Icônes et puces graphiques (moins de 2 % de la surface) : ignorées.
          // Fonds et décors plein cadre (plus de 60 %) : gardés dans la bibliothèque seulement.
          const share = picShare(n, size);
          const src = share !== null && share < 0.02 ? null : await zipImage(zip, rel.target, opts, doc.warnings);
          if (src) {
            const alt = find(kid(n, 'p:nvPicPr'), 'p:cNvPr')?.attrs.descr ?? '';
            if (share === null || share <= 0.6) sh.nodes.push({ t: 'img', src, ...(alt ? { alt } : {}) });
            doc.assets.push(asset(src, alt || `Diapositive ${index}`));
          }
        }
      } else if (n.name === 'p:graphicFrame') {
        const tbl = find(n, 'a:tbl');
        if (tbl) {
          const rows = tableRows(tbl);
          if (rows.length) sh.nodes.push({ t: 'table', rows });
        }
        const ch = find(n, 'c:chart');
        const rel = ch ? rels.get(ch.attrs['r:id'] ?? '') : undefined;
        if (rel) {
          const cx = await zip.file(rel.target)?.async('string');
          const chart = cx ? parseChart(cx) : null;
          if (chart) sh.nodes.push({ t: 'chart', chart });
          else doc.warnings.push(`Diapositive ${index} : un graphique n’a pas pu être lu.`);
        }
        if (find(n, 'dgm:relIds')) doc.warnings.push(`Diapositive ${index} : un SmartArt a été ignoré.`);
      }
      if (sh.nodes.length) shapes.push(sh);
    }
  };
  await walk(tree);

  let kicker = '';
  // Sans espace réservé de titre : la zone de texte courte au plus gros corps devient le titre.
  if (!shapes.some((x) => x.title)) {
    const free = shapes.filter((x) => x.free && x.free.size > 0);
    const big = free.reduce<Shape | null>((m, x) => (!m || (x.free?.size ?? 0) > (m.free?.size ?? 0) ? x : m), null);
    const others = shapes.flatMap((x) => (x === big ? [] : (x.free?.paras ?? []).map((p) => p.size))).filter(Boolean);
    const body = others.length ? Math.max(...others) : 0;
    const f = big?.free;
    if (big && f && f.size >= 2400 && f.size >= body * 1.25) {
      const main = f.paras.filter((p) => p.size >= f.size - 1);
      const rest = f.paras.filter((p) => p.size < f.size - 1);
      const words = plain(main.map((p) => p.text).join(' ')).split(' ').length;
      if (words <= 20) {
        big.title = true;
        const titleY = big.y;
        big.y = -2;
        // Zone très courte juste au-dessus du titre : sur-titre (« Partie 2 », « Exposé »).
        const above = shapes.filter((x) => x !== big && x.free && x.y >= 0 && x.y < titleY && x.free.paras.length === 1 && plain(x.free.paras[0]?.text ?? '').split(' ').length <= 4);
        const kick = above.sort((a, b) => b.y - a.y)[0];
        if (kick) {
          kicker = plain(kick.free?.paras[0]?.text ?? '');
          kick.nodes = [];
        }
        big.nodes = [{ t: 'h', level: f.size >= 4000 ? 1 : 2, text: main.map((p) => p.text).join(' '), ...(kicker ? { kicker } : {}) }, ...rest.map((p) => ({ t: 'p' as const, text: p.text }))];
      }
    }
  }

  // Ordre de lecture : titre, puis de haut en bas (formes sans position : ordre du fichier).
  shapes.sort((a, b) => (a.title === b.title ? (a.y < 0 || b.y < 0 ? a.order - b.order : a.y - b.y || a.x - b.x) : a.title ? -1 : 1));
  // Zones d'une ligne en colonne ou en grille (3 ou plus, même taille, textes courts) : une liste.
  const flat: Shape[] = [];
  for (let i = 0; i < shapes.length; i++) {
    const a = shapes[i] as Shape;
    const one = (x: Shape | undefined) => !!x && !x.title && x.free?.paras.length === 1 && x.nodes.length === 1 && x.nodes[0]?.t === 'p' && plain(x.free.paras[0]?.text ?? '').split(' ').length <= 14;
    let j = i;
    const near = (b: Shape) => Math.abs(b.x - a.x) < 200000 || plain(b.free?.paras[0]?.text ?? '').split(' ').length <= 8;
    while (one(shapes[j + 1]) && one(a) && near(shapes[j + 1] as Shape) && Math.abs(((shapes[j + 1] as Shape).free?.size ?? 0) - (a.free?.size ?? 0)) < 1) j++;
    if (j - i >= 2) {
      flat.push({ ...a, nodes: shapes.slice(i, j + 1).map((x) => ({ t: 'li', text: x.nodes[0]?.t === 'p' ? x.nodes[0].text : '', level: 0, ordered: false })) });
      i = j;
    } else flat.push(a);
  }
  const out = flat.flatMap((s) => s.nodes);

  // Notes d'orateur.
  const notesRel = [...rels.values()].find((r) => r.type.endsWith('/notesSlide'));
  const nx = notesRel ? await zip.file(notesRel.target)?.async('string') : undefined;
  if (nx) {
    const text = findAll(parseXml(nx), 'p:sp')
      .filter((sp) => find(sp, 'p:ph')?.attrs.type === 'body')
      .flatMap((sp) => kids(kid(sp, 'p:txBody'), 'a:p').map((p) => plain(runsToRich(p))))
      .filter(Boolean)
      .join('\n');
    if (text) out.push({ t: 'notes', text });
  }
  return out;
}

export async function parsePptx(data: ArrayBuffer | Uint8Array, opts: ImageOpts = {}): Promise<Doc> {
  const zip = await JSZip.loadAsync(data);
  const pres = await zip.file('ppt/presentation.xml')?.async('string');
  if (!pres) throw new Error('Ce fichier ne ressemble pas à une présentation PowerPoint.');
  const rels = parseRels((await zip.file('ppt/_rels/presentation.xml.rels')?.async('string')) ?? null, 'ppt/');
  const doc = emptyDoc('slides');
  const core = await zip.file('docProps/core.xml')?.async('string');
  doc.title = core ? plain(textOf(find(parseXml(core), 'dc:title'))) : '';

  const presXml = parseXml(pres);
  const sz = find(presXml, 'p:sldSz');
  const size = sz ? { cx: Number(sz.attrs.cx) || 12192000, cy: Number(sz.attrs.cy) || 6858000 } : null;
  const ids = findAll(find(presXml, 'p:sldIdLst'), 'p:sldId');
  let index = 0;
  let hidden = 0;
  for (const s of ids) {
    const rel = rels.get(s.attrs['r:id'] ?? '');
    if (!rel) continue;
    index++;
    const sx = await zip.file(rel.target)?.async('string');
    if (sx && /<p:sld\b[^>]*\bshow="(0|false)"/.test(sx)) {
      hidden++;
      continue;
    }
    const nodes = await readSlide(zip, rel.target, opts, doc, index, size);
    doc.nodes.push({ t: 'break' }, ...nodes);
  }
  if (hidden) doc.warnings.push(`${hidden} diapositive${hidden > 1 ? 's masquées ignorées' : ' masquée ignorée'}.`);
  if (!index) doc.warnings.push('Aucune diapositive trouvée.');
  return doc;
}
