// Export PowerPoint : chaque frame du parcours devient une diapositive 16:9.
// La scène (capture du rendu) est convertie en objets natifs éditables : textes, formes,
// graphiques, tableaux, images. Transitions et dévoilements sont injectés dans le XML.
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import type { Deck, Transition } from '../core/model';
import type { Theme } from '../core/themes';
import type { ChartItem, Item, Scene, TableItem, TextItem } from './scene';

// Toile de l'app : 1280 x 720 px. PowerPoint large : 13,333 x 7,5 pouces.
const IN = 13.333 / 1280;
const PT = 0.75;
const inch = (v: number) => Math.round(v * IN * 10000) / 10000;
const pt = (v: number) => Math.round(v * PT * 10) / 10;
const hex = (c: string) => c.replace('#', '').toUpperCase().slice(0, 6);
const transp = (a: number | undefined) => (a === undefined || a >= 0.995 ? undefined : Math.round((1 - Math.max(0, a)) * 100));

const STEP_PREFIX = 'MS_S';

interface Ctx {
  pptx: PptxGenJS;
  /** Identifiant de frame vers numéro de diapositive (première occurrence). */
  slideOf: Map<string, number>;
  counter: number;
}

function common(it: Item, c: Ctx) {
  const o: { x: number; y: number; w: number; h: number; rotate?: number; objectName?: string; hyperlink?: { slide: number } } = {
    x: inch(it.x),
    y: inch(it.y),
    w: inch(Math.max(0.5, it.w)),
    h: inch(Math.max(0, it.h)),
  };
  if (it.rot) o.rotate = Math.round(((it.rot % 360) + 360) % 360);
  if (it.step !== undefined) o.objectName = `${STEP_PREFIX}${it.step}_${c.counter++}`;
  const target = it.link ? c.slideOf.get(it.link) : undefined;
  if (target) o.hyperlink = { slide: target };
  return o;
}

function addText(s: PptxGenJS.Slide, it: TextItem, c: Ctx) {
  const runs: PptxGenJS.TextProps[] = [];
  it.paras.forEach((p, pi) => {
    p.runs.forEach((r, ri) => {
      const last = ri === p.runs.length - 1 && pi < it.paras.length - 1;
      const o: PptxGenJS.TextPropsOptions = {};
      if (r.bold !== undefined) o.bold = r.bold;
      if (r.italic) o.italic = true;
      if (r.underline) o.underline = { style: 'sng' };
      if (r.color && r.color !== it.color) o.color = hex(r.color);
      if (r.highlight) o.highlight = hex(r.highlight);
      const tr = transp(r.alpha);
      if (tr !== undefined) o.transparency = tr;
      if (last) o.breakLine = true;
      runs.push({ text: r.text, options: o });
    });
  });
  if (!runs.length) return;
  const tr = transp(it.alpha);
  s.addText(runs, {
    ...common(it, c),
    fontFace: it.font,
    fontSize: pt(it.size),
    color: hex(it.color),
    align: it.align,
    valign: it.valign ?? 'top',
    margin: 0,
    lineSpacingMultiple: Math.max(0.7, Math.min(2.5, it.lineHeight)),
    ...(it.tracking ? { charSpacing: Math.round(pt(it.tracking) * 10) / 10 } : {}),
    ...(tr !== undefined ? { transparency: tr } : {}),
    fit: 'none',
    wrap: true,
  });
}

function addChart(s: PptxGenJS.Slide, it: ChartItem, c: Ctx) {
  const ch = it.chart;
  const pie = ch.type === 'pie' || ch.type === 'donut';
  const type = pie ? (ch.type === 'pie' ? c.pptx.ChartType.pie : c.pptx.ChartType.doughnut) : ch.type === 'line' ? c.pptx.ChartType.line : ch.type === 'area' ? c.pptx.ChartType.area : c.pptx.ChartType.bar;
  const series = pie ? ch.series.slice(0, 1) : ch.series;
  const data = series.map((sr) => ({ name: sr.name, labels: ch.labels, values: ch.labels.map((_, i) => sr.values[i] ?? 0) }));
  if (!data.length || !ch.labels.length) return;
  const font = it.font;
  const fs = Math.max(9, Math.min(16, pt(Math.min(it.w, it.h) / 22)));
  const unit = ch.unit ? ` ${ch.unit.replace(/"/g, '')}` : '';
  s.addChart(type, data, {
    ...common(it, c),
    chartColors: it.colors.map(hex),
    ...(ch.type === 'hbar' ? { barDir: 'bar' as const } : ch.type === 'bar' ? { barDir: 'col' as const } : {}),
    barGapWidthPct: 60,
    showLegend: pie || series.length > 1,
    legendPos: pie ? 'r' : 'b',
    legendFontFace: font,
    legendFontSize: fs,
    legendColor: hex(it.text),
    catAxisLabelColor: hex(it.muted),
    catAxisLabelFontFace: font,
    catAxisLabelFontSize: fs,
    valAxisLabelColor: hex(it.muted),
    valAxisLabelFontFace: font,
    valAxisLabelFontSize: fs,
    valGridLine: { color: hex(it.grid), size: 0.75 },
    catGridLine: { style: 'none' },
    valAxisLineShow: false,
    ...(unit && !pie ? { valAxisLabelFormatCode: `#,##0"${unit}"` } : {}),
    lineSize: 3,
    lineDataSymbol: 'circle',
    lineDataSymbolSize: 8,
    ...(pie
      ? {
          showPercent: ch.type === 'pie' || !unit.includes('%'),
          showValue: false,
          dataLabelColor: 'FFFFFF',
          dataLabelFontSize: fs,
          dataLabelFontFace: font,
          holeSize: 58,
        }
      : {}),
  });
}

function addTable(s: PptxGenJS.Slide, it: TableItem, c: Ctx) {
  const rows: PptxGenJS.TableRow[] = it.rows.map((r) =>
    r.map((cell) => ({
      text: cell.text,
      options: {
        ...(cell.fill ? { fill: { color: hex(cell.fill) } } : {}),
        color: hex(cell.color),
        bold: cell.bold,
        fontSize: pt(cell.size),
        fontFace: cell.font,
        align: cell.align,
        valign: 'middle' as const,
      },
    })),
  );
  const o = common({ ...it, step: undefined }, c);
  s.addTable(rows, {
    x: o.x,
    y: o.y,
    w: o.w,
    colW: it.colW.map(inch),
    rowH: it.rowH.map(inch),
    border: { type: 'solid', pt: 0.75, color: hex(it.border) },
    margin: [4, 8, 4, 8],
  });
}

function addItem(s: PptxGenJS.Slide, it: Item, c: Ctx) {
  switch (it.t) {
    case 'shape': {
      const fill = it.fill ? { color: hex(it.fill), ...(transp(it.fillAlpha) !== undefined ? { transparency: transp(it.fillAlpha) } : {}) } : undefined;
      const line = it.line && it.lineW ? { color: hex(it.line), width: Math.max(0.25, pt(it.lineW)), ...(transp(it.lineAlpha) !== undefined ? { transparency: transp(it.lineAlpha) } : {}) } : { type: 'none' as const };
      s.addShape(it.shape, {
        ...common(it, c),
        ...(fill ? { fill } : { fill: { type: 'none' as const } }),
        line,
        ...(it.shape === 'roundRect' && it.radius ? { rectRadius: inch(Math.min(it.radius, it.w / 2, it.h / 2)) } : {}),
        ...(it.shadow ? { shadow: { type: 'outer' as const, blur: 12, offset: 4, angle: 90, color: '000000', opacity: 0.14 } } : {}),
      });
      return;
    }
    case 'line':
      s.addShape('line', {
        ...common(it, c),
        h: 0,
        line: {
          color: hex(it.color),
          width: pt(it.width),
          ...(transp(it.alpha) !== undefined ? { transparency: transp(it.alpha) } : {}),
          ...(it.dash ? { dashType: 'dash' as const } : {}),
          ...(it.arrowStart ? { beginArrowType: 'triangle' as const } : {}),
          ...(it.arrowEnd ? { endArrowType: 'triangle' as const } : {}),
        },
      });
      return;
    case 'text':
      addText(s, it, c);
      return;
    case 'image':
      if (it.data) s.addImage({ ...common(it, c), data: it.data, ...(transp(it.alpha) !== undefined ? { transparency: transp(it.alpha) } : {}) });
      return;
    case 'chart':
      addChart(s, it, c);
      return;
    case 'table':
      addTable(s, it, c);
      return;
  }
}

/** Construit le .pptx à partir des scènes capturées. */
export async function scenesToPptx(scenes: Scene[], meta: { title: string; author?: string | undefined; theme?: Theme | undefined }): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = meta.title;
  pptx.author = meta.author || 'Menelik Slides';
  pptx.company = meta.author ?? '';
  if (meta.theme) pptx.theme = { headFontFace: meta.theme.fonts.heading.replace(/ Variable$/, ''), bodyFontFace: meta.theme.fonts.body.replace(/ Variable$/, '') };
  const slideOf = new Map<string, number>();
  scenes.forEach((sc, i) => {
    if (!slideOf.has(sc.frameId)) slideOf.set(sc.frameId, i + 1);
  });
  const ctx: Ctx = { pptx, slideOf, counter: 1 };
  for (const sc of scenes) {
    const s = pptx.addSlide();
    s.background = { color: hex(sc.bg) };
    for (const it of sc.items) addItem(s, it, ctx);
    if (sc.notes.trim()) s.addNotes(sc.notes);
  }
  const buf = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  return postProcess(buf, scenes);
}

/** Capture le rendu de chaque frame du parcours puis produit le PowerPoint. */
export async function exportPptx(deck: Deck, theme: Theme, opts: { logo?: string | undefined; onProgress?: (done: number, total: number) => void } = {}): Promise<Blob> {
  const { captureDeck } = await import('./capture');
  const scenes = await captureDeck(deck, theme, opts);
  return scenesToPptx(scenes, { title: deck.title, author: deck.footer, theme });
}

// ---- Post-traitement XML : transitions et animations de dévoilement ----

export function transitionXml(t: Transition): string {
  switch (t) {
    case 'auto':
      return '<p:transition spd="slow"><p:zoom/></p:transition>';
    case 'fade':
      return '<p:transition spd="med"><p:fade/></p:transition>';
    case 'slide':
      return '<p:transition spd="med"><p:push dir="l"/></p:transition>';
    default:
      return '';
  }
}

/**
 * Animation « apparition en fondu au clic » : chaque groupe (étape) est un clic,
 * tous les objets d'un groupe apparaissent ensemble.
 */
export function buildTimingXml(groups: string[][]): string {
  let id = 3;
  const tgt = (spid: string) => `<p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl>`;
  const effect = (spid: string, first: boolean) => {
    const e = id++;
    const set = id++;
    const fx = id++;
    return (
      `<p:par><p:cTn id="${e}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="${first ? 'clickEffect' : 'withEffect'}"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
      `<p:set><p:cBhvr><p:cTn id="${set}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt(spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>` +
      `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${fx}" dur="500"/>${tgt(spid)}</p:cBhvr></p:animEffect>` +
      `</p:childTnLst></p:cTn></p:par>`
    );
  };
  const steps = groups
    .filter((g) => g.length)
    .map((g) => {
      const a = id++;
      const b = id++;
      const inner = g.map((spid, i) => effect(spid, i === 0)).join('');
      return (
        `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>` +
        `<p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>` +
        `</p:childTnLst></p:cTn></p:par>`
      );
    })
    .join('');
  if (!steps) return '';
  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>` +
    `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${steps}</p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>` +
    `</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`
  );
}

/** Groupes d'objets à dévoiler (spid par étape croissante) trouvés dans le XML d'une diapositive. */
export function buildGroups(xml: string): string[][] {
  const by = new Map<number, string[]>();
  const re = new RegExp(`<p:cNvPr id="(\\d+)" name="${STEP_PREFIX}(\\d+)_\\d+"`, 'g');
  for (const m of xml.matchAll(re)) {
    const spid = m[1];
    const step = Number(m[2]);
    if (!spid) continue;
    const g = by.get(step) ?? [];
    g.push(spid);
    by.set(step, g);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
}

/** Injecte transitions et animations dans le .pptx produit par PptxGenJS. */
export async function postProcess(buf: ArrayBuffer, scenes: Pick<Scene, 'transition'>[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(buf);
  for (let i = 0; i < scenes.length; i++) {
    const path = `ppt/slides/slide${i + 1}.xml`;
    const file = zip.file(path);
    const sc = scenes[i];
    if (!file || !sc) continue;
    let xml = await file.async('string');
    const extra = transitionXml(sc.transition) + buildTimingXml(buildGroups(xml));
    if (extra) {
      xml = xml.replace('</p:clrMapOvr>', '</p:clrMapOvr>' + extra);
      zip.file(path, xml);
    }
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}

export function fileName(title: string, ext: string): string {
  const safe = title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60);
  return `${safe || 'presentation'}.${ext}`;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
