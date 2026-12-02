// Capture d'une frame rendue dans le navigateur : parcourt le DOM de FrameView et produit
// une scène (formes, textes, images, graphiques et tableaux natifs) fidèle au rendu.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { frameBox, FRAME_H, FRAME_W, type Chart, type Deck, type Elem, type Frame } from '../core/model';
import { pptxFont, resolveColor, type Theme } from '../core/themes';
import { FrameView, frameColors } from '../ui/FrameView';
import { firstGradientColor, parseColor, tidyParas, type Cell, type Item, type Para, type Run, type Scene, type ShapeName } from './scene';

const SCALE = 2;

// ---------------- Images ----------------

/** Convertit une image distante en data URL ; null si le serveur refuse (CORS). */
export async function toDataUrl(src: string): Promise<string | null> {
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

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
}

interface Clip {
  /** Ellipse de découpe (frame ronde), en coordonnées de la boîte dessinée. */
  ellipse?: { x: number; y: number; w: number; h: number };
  radius?: number;
}

function canvas(w: number, h: number): { cv: HTMLCanvasElement; g: CanvasRenderingContext2D } | null {
  const k = Math.min(SCALE, 2560 / Math.max(1, w), 2560 / Math.max(1, h));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  const g = cv.getContext('2d');
  if (!g) return null;
  g.scale(k, k);
  return { cv, g };
}

function applyClip(g: CanvasRenderingContext2D, w: number, h: number, clip?: Clip) {
  if (clip?.ellipse) {
    const e = clip.ellipse;
    g.beginPath();
    g.ellipse(e.x + e.w / 2, e.y + e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
    g.clip();
  }
  if (clip?.radius && clip.radius > 0) {
    g.beginPath();
    g.roundRect(0, 0, w, h, Math.min(clip.radius, w / 2, h / 2));
    g.clip();
  }
}

/** Dessine une image (data URL) dans une boîte, en mode cover ou contain. */
async function drawImage(src: string, w: number, h: number, fit: 'cover' | 'contain', clip?: Clip): Promise<string | null> {
  const data = await toDataUrl(src);
  if (!data) return null;
  const img = await loadImg(data);
  if (!img || !img.naturalWidth) return null;
  const c = canvas(w, h);
  if (!c) return null;
  applyClip(c.g, w, h, clip);
  const r = fit === 'cover' ? Math.max(w / img.naturalWidth, h / img.naturalHeight) : Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * r;
  const dh = img.naturalHeight * r;
  c.g.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const jpeg = /^data:image\/jpe?g/.test(data) && fit === 'cover' && !clip?.radius && !clip?.ellipse;
  try {
    return jpeg ? c.cv.toDataURL('image/jpeg', 0.9) : c.cv.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function svgToPng(svg: string, w: number, h: number, clip?: Clip): Promise<string | null> {
  const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  if (!img) return null;
  const c = canvas(w, h);
  if (!c) return null;
  applyClip(c.g, w, h, clip);
  c.g.drawImage(img, 0, 0, w, h);
  try {
    return c.cv.toDataURL('image/png');
  } catch {
    return null;
  }
}

/** Sérialise un SVG du DOM en remplaçant currentColor par la couleur calculée. */
function svgMarkup(svg: SVGSVGElement, w: number, h: number): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.removeAttribute('class');
  clone.setAttribute('style', `color:${getComputedStyle(svg).color};overflow:visible`);
  return new XMLSerializer().serializeToString(clone);
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Boîte à fond dégradé : rendue telle quelle par le navigateur (foreignObject). */
function gradientSvg(cs: CSSStyleDeclaration, w: number, h: number): string {
  const style = `width:${w}px;height:${h}px;background-image:${cs.backgroundImage};background-color:${cs.backgroundColor};border-radius:${cs.borderRadius}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="${attr(style)}"></div></foreignObject></svg>`;
}

// ---------------- Parcours du DOM ----------------

interface Ctx {
  ox: number;
  oy: number;
  /** Décalage de la frame dans la diapositive (frame ronde centrée). */
  ox0: number;
  oy0: number;
  step: number | undefined;
  link: string | undefined;
  alpha: number;
  rot: number;
  clip: Clip | undefined;
}

interface Job {
  items: Item[];
  pending: Promise<void>[];
}

const px = (v: string) => parseFloat(v) || 0;

function rel(el: Element, c: Ctx) {
  const r = el.getBoundingClientRect();
  return { x: r.left - c.ox, y: r.top - c.oy, w: r.width, h: r.height };
}

function textColor(el: Element, cs: CSSStyleDeclaration): { hex: string; a: number } {
  const fill = parseColor(cs.getPropertyValue('-webkit-text-fill-color'));
  const col = parseColor(cs.color);
  if ((!col || !fill) && clipsText(cs)) {
    const g = firstGradientColor(cs.backgroundImage);
    if (g) return g;
  }
  if (!col || !fill) {
    // Texte en dégradé hérité (background-clip sur un parent).
    let p = el.parentElement;
    while (p && !p.hasAttribute('data-frame')) {
      const pcs = getComputedStyle(p);
      if (clipsText(pcs)) {
        const g = firstGradientColor(pcs.backgroundImage);
        if (g) return g;
      }
      p = p.parentElement;
    }
  }
  return fill ?? col ?? { hex: '#000000', a: 1 };
}

function isBlock(cs: CSSStyleDeclaration) {
  return !cs.display.startsWith('inline') && cs.display !== 'contents';
}

/** Paragraphes d'un conteneur de texte (gras, italique, couleurs par segment). */
function collectParas(root: Element, includeBlocks: boolean): Para[] {
  const paras: Para[] = [{ runs: [] }];
  const cur = () => paras[paras.length - 1] as Para;
  const brk = () => {
    if (cur().runs.length) paras.push({ runs: [] });
  };
  const visit = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const p = n.parentElement;
      if (!p) return;
      const cs = getComputedStyle(p);
      let text = (n.textContent ?? '').replace(/\s+/g, ' ');
      if (!text) return;
      if (cs.textTransform === 'uppercase') text = text.toUpperCase();
      const col = textColor(p, cs);
      const run: Run = { text, color: col.hex };
      if (col.a < 0.99) run.alpha = col.a;
      if (Number(cs.fontWeight) >= 600) run.bold = true;
      if (cs.fontStyle === 'italic') run.italic = true;
      if (cs.textDecorationLine.includes('underline')) run.underline = true;
      if (p.tagName === 'MARK') {
        const bg = parseColor(cs.backgroundColor);
        if (bg && bg.a > 0.5) run.highlight = bg.hex;
      }
      cur().runs.push(run);
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    if (n.tagName === 'BR') {
      paras.push({ runs: [] });
      return;
    }
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const block = n !== root && isBlock(cs);
    if (block && !includeBlocks) return;
    if (block) brk();
    n.childNodes.forEach(visit);
    if (block) brk();
  };
  root.childNodes.forEach(visit);
  return tidyParas(paras);
}

function hasOwnText(el: Element): boolean {
  for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim()) return true;
  return false;
}

function pushText(el: Element, cs: CSSStyleDeclaration, c: Ctx, job: Job, includeBlocks: boolean) {
  const paras = collectParas(el, includeBlocks);
  if (!paras.length) return;
  const r = rel(el, c);
  // Boîte de contenu (sans marges internes ni bordures).
  const x = r.x + px(cs.paddingLeft) + px(cs.borderLeftWidth);
  const y = r.y + px(cs.paddingTop) + px(cs.borderTopWidth);
  const w = r.w - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
  const h = r.h - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth);
  if (w <= 1 || h <= 1) return;
  const size = px(cs.fontSize);
  const lh = cs.lineHeight === 'normal' ? 1.2 : px(cs.lineHeight) / Math.max(1, size);
  const ta = cs.textAlign;
  const align: 'left' | 'center' | 'right' = ta === 'center' ? 'center' : ta === 'right' || ta === 'end' ? 'right' : 'left';
  // Marge de sécurité : les métriques de PowerPoint diffèrent légèrement de celles du navigateur.
  const extra = Math.min(60, w * 0.05 + 4);
  const nx = align === 'center' ? x - extra / 2 : align === 'right' ? x - extra : x;
  const col = textColor(el, cs);
  const family = (cs.fontFamily.split(',')[0] ?? '').replace(/["']/g, '').trim();
  const single = paras.length === 1 && h < size * lh * 1.6;
  job.items.push({
    t: 'text',
    x: nx,
    y: single ? y : y,
    w: w + extra,
    h: Math.max(h, size * lh),
    rot: c.rot || undefined,
    step: c.step,
    link: c.link,
    paras,
    font: pptxFont(family),
    size,
    color: col.hex,
    alpha: col.a < 0.99 ? col.a * c.alpha : c.alpha < 0.99 ? c.alpha : undefined,
    align,
    valign: single ? 'middle' : 'top',
    lineHeight: Math.round(lh * 100) / 100,
    tracking: cs.letterSpacing === 'normal' ? 0 : px(cs.letterSpacing),
  });
}

const clipsText = (cs: CSSStyleDeclaration) => cs.backgroundClip === 'text' || cs.getPropertyValue('-webkit-background-clip') === 'text';

function pushBox(el: Element, cs: CSSStyleDeclaration, c: Ctx, job: Job, round: boolean) {
  if (clipsText(cs)) return;
  const r = rel(el, c);
  if (r.w < 0.5 || r.h < 0.5) return;
  const bg = parseColor(cs.backgroundColor);
  const grad = cs.backgroundImage.includes('gradient');
  const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(px);
  const bc = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor].map(parseColor);
  const bs = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle];
  const sides = bw.map((w, i) => (w > 0 && bc[i] && bs[i] !== 'none' && bs[i] !== 'hidden' ? { w, c: bc[i]! } : null));
  const uniform = sides.every((s) => s && sides[0] && s.w === sides[0].w && s.c.hex === sides[0].c.hex);
  const radius = Math.min(px(cs.borderTopLeftRadius), r.w / 2, r.h / 2);
  const ellipse = round || (px(cs.borderTopLeftRadius) >= Math.min(r.w, r.h) / 2 - 0.5 && Math.abs(r.w - r.h) < 1.5 && radius > 0);
  const shape: ShapeName = ellipse ? 'ellipse' : radius > 0.5 ? 'roundRect' : 'rect';
  const shadow = cs.boxShadow !== 'none' && !cs.boxShadow.includes('0px 0px 0px');
  const base = { x: r.x, y: r.y, w: r.w, h: r.h, rot: c.rot || undefined, step: c.step, link: c.link };

  if (grad) {
    const g = firstGradientColor(cs.backgroundImage);
    const radial = cs.backgroundImage.includes('radial');
    if (radial || r.w * r.h > 40000) {
      // Grand dégradé (fond de frame) : image fidèle.
      const item = { t: 'image' as const, ...base, data: '', alpha: c.alpha < 0.99 ? c.alpha : undefined };
      job.items.push(item);
      job.pending.push(
        svgToPng(gradientSvg(cs, r.w, r.h), r.w, r.h, c.clip?.ellipse ? { ellipse: { ...c.clip.ellipse, x: c.clip.ellipse.x - r.x, y: c.clip.ellipse.y - r.y } } : undefined).then((d) => {
          if (d) item.data = d;
          else if (g) Object.assign(item, { t: 'shape', shape, fill: g.hex, fillAlpha: g.a * c.alpha });
        }),
      );
    } else if (g) {
      job.items.push({ t: 'shape', ...base, shape, radius, fill: g.hex, fillAlpha: g.a * c.alpha });
    }
  } else if (bg || (uniform && sides[0])) {
    const s0 = uniform ? sides[0] : null;
    job.items.push({
      t: 'shape',
      ...base,
      shape,
      radius,
      fill: bg?.hex,
      fillAlpha: bg ? bg.a * c.alpha : undefined,
      line: s0?.c.hex,
      lineAlpha: s0 ? s0.c.a * c.alpha : undefined,
      lineW: s0?.w,
      shadow,
    });
  }
  if (!uniform) {
    // Bordures partielles (filet gauche d'un encadré, filet haut d'une carte).
    const [t, rt, b, l] = sides;
    const add = (x: number, y: number, w: number, h: number, col: { hex: string; a: number }) =>
      job.items.push({ t: 'shape', shape: 'rect', x, y, w, h, fill: col.hex, fillAlpha: col.a * c.alpha, step: c.step, rot: c.rot || undefined });
    if (t) add(r.x, r.y, r.w, t.w, t.c);
    if (b) add(r.x, r.y + r.h - b.w, r.w, b.w, b.c);
    if (l) add(r.x, r.y, l.w, r.h, l.c);
    if (rt) add(r.x + r.w - rt.w, r.y, rt.w, r.h, rt.c);
  }
}

/** Pseudo-élément ::before décoratif (pastille des puces). */
function pushBefore(el: Element, c: Ctx, job: Job) {
  const ps = getComputedStyle(el, '::before');
  if (!ps.content || ps.content === 'none' || ps.content === 'normal') return;
  const bg = parseColor(ps.backgroundColor);
  if (!bg) return;
  const w = px(ps.width);
  const h = px(ps.height);
  if (!w || !h) return;
  const r = rel(el, c);
  const ring = ps.boxShadow.match(/(rgba?\([^)]+\)|color\(srgb[^)]+\))\s+0px\s+0px\s+0px\s+([\d.]+)px/);
  const round = px(ps.borderTopLeftRadius) >= Math.min(w, h) / 2 - 0.5;
  if (ring?.[1] && ring[2]) {
    const rc = parseColor(ring[1]);
    const s = px(ring[2]);
    if (rc) job.items.push({ t: 'shape', shape: round ? 'ellipse' : 'rect', x: r.x + (r.w - w) / 2 - s, y: r.y + (r.h - h) / 2 - s, w: w + 2 * s, h: h + 2 * s, fill: rc.hex, fillAlpha: rc.a * c.alpha, step: c.step });
  }
  job.items.push({ t: 'shape', shape: round ? 'ellipse' : 'rect', x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h, fill: bg.hex, fillAlpha: bg.a * c.alpha, step: c.step });
}

function pushRaster(el: Element, c: Ctx, job: Job) {
  const svg = el instanceof SVGSVGElement ? el : el.querySelector('svg');
  if (!svg) return;
  const r = rel(svg, c);
  if (r.w < 1 || r.h < 1) return;
  const item = { t: 'image' as const, x: r.x, y: r.y, w: r.w, h: r.h, rot: c.rot || undefined, step: c.step, link: c.link, data: '', alpha: c.alpha < 0.99 ? c.alpha : undefined };
  job.items.push(item);
  const clip = c.clip?.ellipse ? { ellipse: { ...c.clip.ellipse, x: c.clip.ellipse.x - r.x, y: c.clip.ellipse.y - r.y } } : undefined;
  job.pending.push(svgToPng(svgMarkup(svg, r.w, r.h), r.w, r.h, clip).then((d) => void (item.data = d ?? '')));
}

function pushImage(el: HTMLImageElement, cs: CSSStyleDeclaration, c: Ctx, job: Job) {
  const r = rel(el, c);
  if (r.w < 1 || r.h < 1 || !el.currentSrc) return;
  const fit = cs.objectFit === 'contain' || el.dataset.fit === 'contain' ? 'contain' : 'cover';
  // Arrondi de l'image ou de son cadre (overflow: hidden).
  let radius = px(cs.borderTopLeftRadius);
  const parent = el.parentElement;
  if (!radius && parent) {
    const pcs = getComputedStyle(parent);
    if (pcs.overflow === 'hidden') radius = px(pcs.borderTopLeftRadius);
  }
  const item = { t: 'image' as const, x: r.x, y: r.y, w: r.w, h: r.h, rot: c.rot || undefined, step: c.step, link: c.link, data: '', alpha: c.alpha < 0.99 ? c.alpha : undefined };
  job.items.push(item);
  const clip: Clip = { radius };
  if (c.clip?.ellipse) clip.ellipse = { ...c.clip.ellipse, x: c.clip.ellipse.x - r.x, y: c.clip.ellipse.y - r.y };
  job.pending.push(drawImage(el.currentSrc, r.w, r.h, fit, clip).then((d) => void (item.data = d ?? '')));
}

function pushChart(el: HTMLElement, c: Ctx, job: Job, theme: Theme, colors: { text: string; muted: string; line: string }) {
  let chart: Chart;
  try {
    chart = JSON.parse(el.dataset.chart ?? '') as Chart;
  } catch {
    return;
  }
  const r = rel(el, c);
  job.items.push({ t: 'chart', x: r.x, y: r.y, w: r.w, h: r.h, step: c.step, chart, colors: theme.chart, text: colors.text, muted: colors.muted, grid: colors.line, font: pptxFont(theme.fonts.body) });
}

function pushTable(el: HTMLTableElement, c: Ctx, job: Job) {
  const r = rel(el, c);
  const rows: Cell[][] = [];
  const rowH: number[] = [];
  let colW: number[] = [];
  let border = '#DDDDDD';
  for (const tr of Array.from(el.rows)) {
    const cells: Cell[] = [];
    rowH.push(tr.getBoundingClientRect().height);
    const ws: number[] = [];
    for (const td of Array.from(tr.cells)) {
      const cs = getComputedStyle(td);
      const inner = td.querySelector('[data-x="text"]') ?? td;
      const ics = getComputedStyle(inner);
      const fill = parseColor(cs.backgroundColor);
      const bc = parseColor(cs.borderBottomColor);
      if (bc && px(cs.borderBottomWidth) > 0) border = bc.hex;
      const ta = ics.textAlign;
      ws.push(td.getBoundingClientRect().width);
      cells.push({
        text: (inner.textContent ?? '').replace(/\s+/g, ' ').trim(),
        ...(fill ? { fill: fill.hex } : {}),
        color: textColor(inner, ics).hex,
        bold: Number(ics.fontWeight) >= 600,
        size: px(ics.fontSize),
        font: pptxFont((ics.fontFamily.split(',')[0] ?? '').replace(/["']/g, '').trim()),
        align: ta === 'center' ? 'center' : ta === 'right' ? 'right' : 'left',
      });
    }
    if (ws.length > colW.length) colW = ws;
    rows.push(cells);
  }
  if (rows.length) job.items.push({ t: 'table', x: r.x, y: r.y, w: r.w, h: r.h, step: c.step, rows, colW, rowH, border });
}

function walk(el: Element, c: Ctx, job: Job, env: Env) {
  if (!(el instanceof HTMLElement) && !(el instanceof SVGSVGElement)) return;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return;
  const alpha = c.alpha * (parseFloat(cs.opacity) || 0);
  if (alpha < 0.02) return;
  const ds = el instanceof HTMLElement ? el.dataset : (el as SVGSVGElement).dataset;
  const ctx: Ctx = {
    ...c,
    alpha,
    step: ds.step !== undefined && ds.step !== '' ? Number(ds.step) : c.step,
    link: ds.link ?? c.link,
  };
  if (el.classList.contains('fv-elems')) return;
  const kind = ds.x;
  if (el instanceof SVGSVGElement) {
    pushRaster(el, ctx, job);
    return;
  }
  switch (kind) {
    case 'chart':
      pushChart(el, ctx, job, env.theme, env.colors);
      return;
    case 'table':
      if (el instanceof HTMLTableElement) pushTable(el, ctx, job);
      return;
    case 'image':
      if (el instanceof HTMLImageElement) pushImage(el, cs, ctx, job);
      return;
    case 'raster':
    case 'icon':
      pushRaster(el, ctx, job);
      return;
    case 'bg': {
      const bg = parseColor(cs.backgroundColor);
      if (env.frame.shape === 'rect' && bg && !cs.backgroundImage.includes('gradient')) {
        env.scene.bg = bg.hex;
        return;
      }
      pushBox(el, cs, ctx, job, env.frame.shape === 'circle');
      return;
    }
  }
  if (el instanceof HTMLImageElement) {
    pushImage(el, cs, ctx, job);
    return;
  }
  pushBox(el, cs, ctx, job, false);
  pushBefore(el, ctx, job);
  if (kind === 'text') {
    pushText(el, cs, ctx, job, true);
    return;
  }
  if (hasOwnText(el)) pushText(el, cs, ctx, job, false);
  for (const child of Array.from(el.children)) {
    if (child instanceof HTMLElement && !isBlock(getComputedStyle(child)) && hasOwnText(el)) {
      // Les enfants en ligne font déjà partie du texte du parent (sauf icônes).
      if (!child.querySelector('svg') && !(child instanceof HTMLImageElement)) continue;
    }
    walk(child, ctx, job, env);
  }
}

interface Env {
  frame: Frame;
  theme: Theme;
  colors: { text: string; muted: string; line: string };
  scene: Scene;
}

// ---------------- Éléments libres (géométrie du modèle) ----------------

const NATIVE: Partial<Record<NonNullable<Elem['shape']>, ShapeName>> = {
  rect: 'rect',
  round: 'roundRect',
  ellipse: 'ellipse',
  triangle: 'triangle',
  diamond: 'diamond',
  star: 'star5',
  hexagon: 'hexagon',
  arrow: 'rightArrow',
};

function captureElem(node: HTMLElement, e: Elem, base: Ctx, job: Job, env: Env) {
  const c = frameColors(env.theme, env.frame);
  const a = (e.opacity ?? 1) * base.alpha;
  const box = { x: e.x + base.ox0, y: e.y + base.oy0, w: e.w, h: e.h, rot: e.rot || undefined, link: e.link };
  if (e.kind === 'shape' && e.shape && NATIVE[e.shape]) {
    const fill = parseColor(resolveColor(e.fill, c, c.primary));
    const stroke = e.stroke && e.stroke !== 'none' ? parseColor(resolveColor(e.stroke, c, 'none')) : null;
    job.items.push({
      t: 'shape',
      ...box,
      shape: NATIVE[e.shape]!,
      radius: e.shape === 'round' ? (e.radius ?? 24) : undefined,
      fill: fill?.hex,
      fillAlpha: fill ? fill.a * a : undefined,
      line: stroke?.hex,
      lineAlpha: stroke ? stroke.a * a : undefined,
      lineW: stroke ? (e.strokeW ?? 4) : undefined,
    });
    return;
  }
  if (e.kind === 'line') {
    const col = parseColor(resolveColor(e.stroke, c, c.primary)) ?? { hex: '#000000', a: 1 };
    const sw = e.strokeW ?? 6;
    job.items.push({ t: 'line', x: box.x + sw, y: box.y + e.h / 2, w: Math.max(1, e.w - 2 * sw), h: 0, rot: box.rot, color: col.hex, alpha: col.a * a, width: sw, dash: e.dash, arrowStart: e.arrowStart, arrowEnd: e.arrowEnd });
    return;
  }
  // Texte, image, icône, forme libre : capture du DOM sans la rotation, puis rotation native.
  const prev = node.style.transform;
  node.style.transform = 'none';
  const ctx: Ctx = { ...base, alpha: a, rot: e.rot, link: e.link, step: undefined };
  if (e.kind === 'text') {
    const t = node.querySelector('[data-x="text"]');
    if (t) pushText(t, getComputedStyle(t), ctx, job, true);
  } else if (e.kind === 'image') {
    const img = node.querySelector('img');
    if (img) pushImage(img, getComputedStyle(img), ctx, job);
  } else {
    const svg = node.querySelector('svg');
    if (svg) pushRaster(svg, ctx, job);
  }
  node.style.transform = prev;
}

// ---------------- Rendu hors écran ----------------

const frame2 = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** Capture d'une frame déjà rendue (élément racine .fv). */
export async function captureFrameElement(root: HTMLElement, frame: Frame, theme: Theme, canvasBg: string): Promise<Scene> {
  const box = frameBox(frame);
  const dx = (FRAME_W - box.w) / 2;
  const dy = (FRAME_H - box.h) / 2;
  const rr = root.getBoundingClientRect();
  const colors = frameColors(theme, frame);
  const scene: Scene = { frameId: frame.id, bg: frame.shape === 'rect' ? colors.bg : canvasBg, items: [], notes: frame.notes, transition: frame.transition };
  const env: Env = { frame, theme, colors: { text: colors.text, muted: colors.muted, line: colors.line }, scene };
  const job: Job = { items: scene.items, pending: [] };
  const clip: Clip | undefined = frame.shape === 'circle' ? { ellipse: { x: dx, y: dy, w: box.w, h: box.h } } : undefined;
  const base: Ctx = { ox: rr.left - dx, oy: rr.top - dy, ox0: dx, oy0: dy, step: undefined, link: undefined, alpha: 1, rot: 0, clip };
  for (const child of Array.from(root.children)) walk(child, base, job, env);
  for (const node of Array.from(root.querySelectorAll<HTMLElement>('.fv-elems > .el[data-elem]'))) {
    const e = frame.elements.find((x) => x.id === node.dataset.elem);
    if (e) captureElem(node, e, base, job, env);
  }
  await Promise.all(job.pending);
  scene.items = scene.items.filter((i) => i.t !== 'image' || i.data);
  return scene;
}

/** Rend chaque frame du parcours hors écran et capture sa scène. */
export async function captureDeck(deck: Deck, theme: Theme, opts: { logo?: string | undefined; onProgress?: (done: number, total: number) => void } = {}): Promise<Scene[]> {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;height:720px;overflow:hidden;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  const scenes: Scene[] = [];
  try {
    await document.fonts?.ready;
    // Les zones invisibles sont des étapes de caméra : pas de diapositive propre.
    const ids = deck.path.filter((id) => deck.frames.some((f) => f.id === id && f.shape !== 'invisible'));
    for (let i = 0; i < ids.length; i++) {
      const f = deck.frames.find((x) => x.id === ids[i]);
      if (!f) continue;
      flushSync(() => root.render(createElement(FrameView, { frame: f, theme, footer: deck.footer, page: i + 1, logo: opts.logo, thumb: true })));
      await frame2();
      const imgs = Array.from(host.querySelectorAll('img'));
      await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : im.decode().catch(() => undefined))));
      await frame2();
      const el = host.querySelector<HTMLElement>('.fv');
      if (el) scenes.push(await captureFrameElement(el, f, theme, theme.canvas.bg));
      opts.onProgress?.(i + 1, ids.length);
    }
  } finally {
    root.unmount();
    host.remove();
  }
  return scenes;
}
