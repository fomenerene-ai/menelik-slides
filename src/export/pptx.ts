import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import type { Deck, Slide, Transition } from '../core/model';
import { mix, type Theme } from '../core/themes';
import { embedUrl } from '../ui/media';

// Canevas de l'app : 1280 x 720 px. PowerPoint large : 13,333 x 7,5 pouces.
const IN = 13.333 / 1280;
const PT = 0.75;
const px = (v: number) => v * IN;
const pt = (v: number) => Math.round(v * PT * 10) / 10;
const hex = (c: string) => c.replace('#', '').toUpperCase();

const BUILD_NAME = 'MS_BUILD';
const HERO: Slide['layout'][] = ['title', 'section', 'closing'];

interface Ctx {
  pptx: PptxGenJS;
  theme: Theme;
  deck: Deck;
  logo?: string | undefined;
  joinHint?: string | undefined;
}

type TextOpts = PptxGenJS.TextPropsOptions;

/** Convertit une image distante en data URL ; null si le serveur refuse (CORS). */
async function toDataUrl(src: string): Promise<string | null> {
  if (src.startsWith('data:')) return src;
  try {
    const r = await fetch(src);
    if (!r.ok) return null;
    const blob = await r.blob();
    return await new Promise((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => res(null);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function imgSize(data: string): Promise<{ w: number; h: number } | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
    i.onerror = () => res(null);
    i.src = data;
  });
}

/** Place une image en mode « contain » dans la boîte donnée (en px du canevas). */
async function addContainedImage(s: PptxGenJS.Slide, src: string, x: number, y: number, w: number, h: number) {
  const data = await toDataUrl(src);
  if (!data) return false;
  const size = await imgSize(data);
  let bw = w;
  let bh = h;
  if (size) {
    const r = Math.min(w / size.w, h / size.h);
    bw = size.w * r;
    bh = size.h * r;
  }
  s.addImage({ data, x: px(x + (w - bw) / 2), y: px(y + (h - bh) / 2), w: px(bw), h: px(bh) });
  return true;
}

function base(c: Ctx, slide: Slide, idx: number): PptxGenJS.Slide {
  const { pptx, theme } = c;
  const s = pptx.addSlide();
  const hero = HERO.includes(slide.layout);
  s.background = { color: hex(hero ? theme.colors.heroBackground : theme.colors.background) };
  if (!hero) {
    s.addShape('rect', { x: 0, y: 0, w: px(1280), h: px(10), fill: { color: hex(theme.colors.primary) }, line: { type: 'none' } });
    const foot: TextOpts = { y: px(684), h: px(26), fontSize: pt(18), color: hex(theme.colors.muted), fontFace: theme.bodyFont, margin: 0 };
    if (c.deck.footer) s.addText(c.deck.footer, { ...foot, x: px(80), w: px(800) });
    s.addText(`${idx + 1} / ${c.deck.slides.length}`, { ...foot, x: px(1000), w: px(200), align: 'right' });
  }
  if (slide.notes) s.addNotes(slide.notes);
  return s;
}

function title(c: Ctx, s: PptxGenJS.Slide, text: string, y = 64, h = 110) {
  s.addText(text, {
    x: px(80), y: px(y), w: px(1120), h: px(h),
    fontSize: pt(46), bold: true, fontFace: c.theme.headingFont, color: hex(c.theme.colors.text),
    valign: 'top', margin: 0, fit: 'shrink',
  });
}

function bullets(c: Ctx, s: PptxGenJS.Slide, items: string[], x: number, y: number, w: number, h: number, size = 32, build = false) {
  if (!items.length) return;
  s.addText(
    items.map((t) => ({ text: t, options: { bullet: { code: '25A0' }, paraSpaceAfter: pt(18), breakLine: true } })),
    {
      x: px(x), y: px(y), w: px(w), h: px(h),
      fontSize: pt(size), fontFace: c.theme.bodyFont, color: hex(c.theme.colors.text),
      valign: 'top', margin: 0, fit: 'shrink',
      ...(build ? { objectName: BUILD_NAME } : {}),
    },
  );
}

function card(c: Ctx, s: PptxGenJS.Slide, x: number, y: number, w: number, h: number, color?: string) {
  s.addShape('roundRect', {
    x: px(x), y: px(y), w: px(w), h: px(h), rectRadius: 0.12,
    fill: { color: hex(color ?? c.theme.colors.surface) }, line: { type: 'none' },
  });
}

async function render(c: Ctx, slide: Slide, idx: number) {
  const { theme } = c;
  const col = theme.colors;
  const s = base(c, slide, idx);
  const build = slide.build;

  switch (slide.layout) {
    case 'title':
    case 'closing':
    case 'section': {
      const center = slide.layout !== 'section';
      if (slide.layout === 'section') {
        s.addShape('rect', { x: 0, y: 0, w: px(24), h: px(720), fill: { color: hex(col.accent) }, line: { type: 'none' } });
        s.addText('PARTIE', { x: px(110), y: px(200), w: px(600), h: px(40), fontSize: pt(22), bold: true, charSpacing: 4, color: hex(col.accent), fontFace: theme.bodyFont, margin: 0 });
      }
      s.addText(slide.title, {
        x: px(110), y: px(240), w: px(1060), h: px(200),
        fontSize: pt(slide.layout === 'section' ? 80 : 72), bold: true, fontFace: theme.headingFont,
        color: hex(col.heroText), align: center ? 'center' : 'left', valign: 'middle', margin: 0, fit: 'shrink',
      });
      if (slide.subtitle)
        s.addText(slide.subtitle, {
          x: px(110), y: px(450), w: px(1060), h: px(90),
          fontSize: pt(30), fontFace: theme.bodyFont, color: hex(mix(col.heroText, col.heroBackground, 0.3)),
          align: center ? 'center' : 'left', valign: 'top', margin: 0, fit: 'shrink',
        });
      if (slide.layout === 'title')
        s.addShape('rect', { x: px(570), y: px(560), w: px(140), h: px(8), fill: { color: hex(col.accent) }, line: { type: 'none' } });
      break;
    }
    case 'agenda': {
      title(c, s, slide.title);
      const items = slide.bullets ?? [];
      const rowH = Math.min(84, 460 / Math.max(1, items.length));
      // Une zone de texte par ligne : le dévoilement se fait ici par transition de slide uniquement.
      items.forEach((b, i) => {
        const y = 190 + i * (rowH + 12);
        card(c, s, 80, y, 1120, rowH);
        s.addText([
          { text: String(i + 1).padStart(2, '0') + '   ', options: { bold: true, color: hex(col.primary), fontFace: theme.headingFont } },
          { text: b, options: { color: hex(col.text) } },
        ], { x: px(104), y: px(y), w: px(1080), h: px(rowH), fontSize: pt(Math.min(34, rowH * 0.42)), fontFace: theme.bodyFont, valign: 'middle', margin: 0 });
      });
      break;
    }
    case 'bullets': {
      title(c, s, slide.title);
      let top = 190;
      if (slide.subtitle) {
        s.addText(slide.subtitle, { x: px(80), y: px(170), w: px(1120), h: px(50), fontSize: pt(26), color: hex(col.muted), fontFace: theme.bodyFont, margin: 0 });
        top = 236;
      }
      if (slide.image) {
        bullets(c, s, slide.bullets ?? [], 80, top, 620, 640 - top, 30, build);
        await addContainedImage(s, slide.image, 750, 170, 450, 480);
      } else bullets(c, s, slide.bullets ?? [], 80, top, 1120, 640 - top, 32, build);
      break;
    }
    case 'twoColumns': {
      title(c, s, slide.title);
      [slide.left, slide.right].forEach((cl, i) => {
        const x = 80 + i * 580;
        card(c, s, x, 190, 540, 450);
        s.addShape('rect', { x: px(x), y: px(190), w: px(540), h: px(8), fill: { color: hex(i ? col.accent : col.primary) }, line: { type: 'none' } });
        s.addText(cl?.heading ?? '', { x: px(x + 36), y: px(222), w: px(470), h: px(50), fontSize: pt(32), bold: true, fontFace: theme.headingFont, color: hex(col.text), margin: 0 });
        bullets(c, s, cl?.bullets ?? [], x + 36, 290, 470, 330, 27);
      });
      break;
    }
    case 'image': {
      title(c, s, slide.title);
      const ok = slide.image ? await addContainedImage(s, slide.image, 80, 180, 1120, slide.imageCaption ? 440 : 480) : false;
      if (!ok)
        s.addText(`Image : ${slide.imageCaption ?? 'à insérer'}`, { x: px(80), y: px(180), w: px(1120), h: px(460), align: 'center', valign: 'middle', fontSize: pt(28), color: hex(col.muted), fontFace: theme.bodyFont, line: { color: hex(col.muted), dashType: 'dash', width: 2 } });
      if (ok && slide.imageCaption)
        s.addText(slide.imageCaption, { x: px(80), y: px(630), w: px(1120), h: px(40), align: 'center', fontSize: pt(22), color: hex(col.muted), fontFace: theme.bodyFont, margin: 0 });
      break;
    }
    case 'quote': {
      if (slide.title) s.addText(slide.title.toUpperCase(), { x: px(80), y: px(150), w: px(1120), h: px(40), fontSize: pt(22), bold: true, charSpacing: 4, color: hex(col.accent), fontFace: theme.bodyFont, margin: 0 });
      s.addText(`« ${slide.quote?.text ?? ''} »`, { x: px(80), y: px(200), w: px(1120), h: px(300), fontSize: pt(52), italic: true, fontFace: theme.headingFont, color: hex(col.text), valign: 'middle', margin: 0, fit: 'shrink' });
      s.addText(slide.quote?.author ?? '', { x: px(80), y: px(520), w: px(1120), h: px(50), fontSize: pt(28), bold: true, color: hex(col.primary), fontFace: theme.bodyFont, margin: 0 });
      break;
    }
    case 'stats': {
      title(c, s, slide.title);
      const st = slide.stats ?? [];
      const w = (1120 - 30 * (st.length - 1)) / Math.max(1, st.length);
      st.forEach((x, i) => {
        const left = 80 + i * (w + 30);
        card(c, s, left, 260, w, 300);
        s.addText(x.value, { x: px(left), y: px(300), w: px(w), h: px(110), align: 'center', fontSize: pt(84), bold: true, fontFace: theme.headingFont, color: hex(col.primary), margin: 0, fit: 'shrink' });
        s.addText(x.label, { x: px(left + 20), y: px(420), w: px(w - 40), h: px(110), align: 'center', valign: 'top', fontSize: pt(26), fontFace: theme.bodyFont, color: hex(col.text), margin: 0, fit: 'shrink' });
      });
      break;
    }
    case 'chart': {
      title(c, s, slide.title);
      const ch = slide.chart;
      if (ch) {
        const pie = ch.type === 'pie';
        const data = pie
          ? [{ name: ch.series[0]?.name ?? '', labels: ch.labels, values: ch.series[0]?.values ?? [] }]
          : ch.series.map((sr) => ({ name: sr.name, labels: ch.labels, values: sr.values }));
        const type = pie ? c.pptx.ChartType.pie : ch.type === 'line' ? c.pptx.ChartType.line : c.pptx.ChartType.bar;
        s.addChart(type, data, {
          x: px(80), y: px(180), w: px(1120), h: px(480),
          chartColors: theme.chart.map(hex),
          showLegend: pie || ch.series.length > 1, legendPos: pie ? 'r' : 't', legendFontSize: pt(20), legendColor: hex(col.text), legendFontFace: theme.bodyFont,
          catAxisLabelColor: hex(col.text), valAxisLabelColor: hex(col.muted), catAxisLabelFontSize: pt(22), valAxisLabelFontSize: pt(20),
          catAxisLabelFontFace: theme.bodyFont, valAxisLabelFontFace: theme.bodyFont,
          valGridLine: { color: hex(mix(col.background, col.text, 0.12)), size: 1 },
          catGridLine: { style: 'none' },
          showValue: !pie && ch.series.length <= 2, dataLabelColor: hex(col.text), dataLabelFontSize: pt(18),
          showPercent: pie, barGapWidthPct: 60, lineSize: 4, lineDataSymbolSize: 10,
          ...(ch.unit ? { valAxisTitle: ch.unit, showValAxisTitle: true, valAxisTitleColor: hex(col.muted) } : {}),
        });
      }
      break;
    }
    case 'timeline': {
      title(c, s, slide.title);
      const steps = slide.timeline ?? [];
      const w = 1120 / Math.max(1, steps.length);
      s.addShape('rect', { x: px(80), y: px(298), w: px(1120), h: px(6), fill: { color: hex(col.surface) }, line: { type: 'none' } });
      steps.forEach((t, i) => {
        const x = 80 + i * w;
        s.addShape('ellipse', { x: px(x), y: px(277), w: px(48), h: px(48), fill: { color: hex(col.primary) }, line: { color: hex(col.background), width: 6 } });
        s.addText(t.date, { x: px(x), y: px(350), w: px(w - 20), h: px(44), fontSize: pt(30), bold: true, color: hex(col.primary), fontFace: theme.headingFont, margin: 0, fit: 'shrink' });
        s.addText(t.label, { x: px(x), y: px(400), w: px(w - 20), h: px(200), fontSize: pt(25), color: hex(col.text), fontFace: theme.bodyFont, valign: 'top', margin: 0, fit: 'shrink' });
      });
      break;
    }
    case 'quiz':
    case 'poll': {
      const q = slide.layout === 'quiz' ? slide.quiz : slide.poll;
      s.addText(slide.layout === 'quiz' ? 'QUIZ' : 'SONDAGE', { x: px(80), y: px(64), w: px(400), h: px(36), fontSize: pt(22), bold: true, charSpacing: 4, color: hex(col.accent), fontFace: theme.bodyFont, margin: 0 });
      title(c, s, q?.question ?? slide.title, 106, 110);
      const opts = q?.options ?? [];
      const rowH = Math.min(80, (440 - 14 * opts.length) / Math.max(1, opts.length));
      opts.forEach((o, i) => {
        const y = 230 + i * (rowH + 14);
        card(c, s, 80, y, 1120, rowH);
        s.addShape('roundRect', { x: px(100), y: px(y + (rowH - 50) / 2), w: px(50), h: px(50), rectRadius: 0.06, fill: { color: hex(col.primary) }, line: { type: 'none' } });
        s.addText(String.fromCharCode(65 + i), { x: px(100), y: px(y + (rowH - 50) / 2), w: px(50), h: px(50), align: 'center', valign: 'middle', bold: true, color: 'FFFFFF', fontSize: pt(26), margin: 0 });
        s.addText(o, { x: px(172), y: px(y), w: px(1000), h: px(rowH), fontSize: pt(29), color: hex(col.text), fontFace: theme.bodyFont, valign: 'middle', margin: 0, fit: 'shrink' });
      });
      if (c.joinHint)
        s.addText(c.joinHint, { x: px(80), y: px(650), w: px(900), h: px(28), fontSize: pt(16), italic: true, color: hex(col.muted), fontFace: theme.bodyFont, margin: 0 });
      if (slide.layout === 'quiz' && slide.quiz) {
        const right = slide.quiz.options[slide.quiz.answer];
        s.addNotes(`${slide.notes ? slide.notes + '\n\n' : ''}Bonne réponse : ${String.fromCharCode(65 + slide.quiz.answer)}. ${right ?? ''}${slide.quiz.explanation ? '\n' + slide.quiz.explanation : ''}`);
      }
      break;
    }
    case 'video': {
      title(c, s, slide.title);
      const url = slide.video ?? '';
      s.addShape('roundRect', { x: px(240), y: px(190), w: px(800), h: px(450), rectRadius: 0.1, fill: { color: '111111' }, line: { type: 'none' } });
      s.addText(url ? '▶  Lire la vidéo' : 'Vidéo à ajouter', {
        x: px(240), y: px(190), w: px(800), h: px(450), align: 'center', valign: 'middle', fontSize: pt(40), bold: true, color: 'FFFFFF', fontFace: theme.bodyFont,
        ...(url ? { hyperlink: { url: embedUrl(url)?.replace('youtube-nocookie.com/embed/', 'youtube.com/watch?v=') ?? url, tooltip: url } } : {}),
      });
      if (slide.subtitle) s.addText(slide.subtitle, { x: px(80), y: px(645), w: px(1120), h: px(34), align: 'center', fontSize: pt(20), color: hex(col.muted), margin: 0 });
      break;
    }
  }

  // Navigation non linéaire : boutons-liens vers d'autres slides.
  const links = (slide.links ?? []).filter((l) => c.deck.slides.some((x) => x.id === l.targetId));
  links.forEach((l, i) => {
    const target = c.deck.slides.findIndex((x) => x.id === l.targetId) + 1;
    const w = Math.min(300, 18 * l.label.length + 70);
    const x = 1200 - (links.length - i) * (w + 14);
    s.addText(`${l.label} →`, {
      shape: 'roundRect', rectRadius: 0.3, x: px(x), y: px(590), w: px(w), h: px(52),
      fill: { color: hex(col.accent) }, color: 'FFFFFF', bold: true, fontSize: pt(20), align: 'center', valign: 'middle',
      hyperlink: { slide: target, tooltip: l.label },
    });
  });

  if (c.logo) {
    const hero = HERO.includes(slide.layout);
    await addContainedImage(s, c.logo, 1044, hero ? 640 : 26, 200, 54);
  }
}

// ---- Post-traitement XML : transitions et animations de dévoilement ----

export function transitionXml(t: Transition): string {
  switch (t) {
    case 'fade':
      return '<p:transition spd="med"><p:fade/></p:transition>';
    case 'slide':
      return '<p:transition spd="med"><p:push dir="l"/></p:transition>';
    case 'zoom':
      return '<p:transition spd="med"><p:zoom/></p:transition>';
    default:
      return '';
  }
}

/** Animation « apparition en fondu au clic » de chaque paragraphe de la forme spid. */
export function buildTimingXml(spid: string, paragraphs: number): string {
  let id = 3;
  const tgt = (i: number) => `<p:tgtEl><p:spTgt spid="${spid}"><p:txEl><p:pRg st="${i}" end="${i}"/></p:txEl></p:spTgt></p:tgtEl>`;
  const steps = Array.from({ length: paragraphs }, (_, i) => {
    const a = id++, b = id++, e = id++, set = id++, fx = id++;
    return (
      `<p:par><p:cTn id="${a}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst>` +
      `<p:par><p:cTn id="${b}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
      `<p:par><p:cTn id="${e}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>` +
      `<p:set><p:cBhvr><p:cTn id="${set}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${tgt(i)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>` +
      `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${fx}" dur="500"/>${tgt(i)}</p:cBhvr></p:animEffect>` +
      `</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`
    );
  }).join('');
  return (
    `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>` +
    `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${steps}</p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>` +
    `</p:childTnLst></p:cTn></p:par></p:tnLst><p:bldLst><p:bldP spid="${spid}" grpId="0" build="p"/></p:bldLst></p:timing>`
  );
}

/** Injecte transitions et animations dans le .pptx produit par PptxGenJS. */
export async function postProcess(buf: ArrayBuffer, slides: Slide[]): Promise<Blob> {
  const zip = await JSZip.loadAsync(buf);
  for (let i = 0; i < slides.length; i++) {
    const path = `ppt/slides/slide${i + 1}.xml`;
    const file = zip.file(path);
    const sl = slides[i];
    if (!file || !sl) continue;
    let xml = await file.async('string');
    let extra = transitionXml(sl.transition);
    const m = xml.match(new RegExp(`<p:cNvPr id="(\\d+)" name="${BUILD_NAME}"`));
    if (m?.[1]) {
      const sp = xml.slice(xml.indexOf(m[0]));
      const body = sp.slice(0, sp.indexOf('</p:sp>'));
      const paragraphs = (body.match(/<a:p>|<a:p /g) ?? []).length;
      if (paragraphs > 0) extra += buildTimingXml(m[1], paragraphs);
    }
    if (extra) {
      xml = xml.replace('</p:clrMapOvr>', '</p:clrMapOvr>' + extra);
      zip.file(path, xml);
    }
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}

export async function exportPptx(deck: Deck, theme: Theme, opts: { logo?: string | undefined; joinHint?: string | undefined } = {}): Promise<Blob> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = deck.title;
  pptx.company = deck.footer ?? '';
  pptx.author = deck.footer ?? 'Menelik Slides';
  pptx.theme = { headFontFace: theme.headingFont, bodyFontFace: theme.bodyFont };
  const ctx: Ctx = { pptx, theme, deck, logo: opts.logo, joinHint: opts.joinHint };
  for (let i = 0; i < deck.slides.length; i++) {
    const s = deck.slides[i];
    if (s) await render(ctx, s, i);
  }
  const buf = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  return postProcess(buf, deck.slides);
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
