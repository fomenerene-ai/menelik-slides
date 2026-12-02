// Scène d'export : description à plat d'une diapositive (coordonnées en px, 1280 x 720),
// produite par la capture du rendu (capture.ts) et convertie en PowerPoint (pptx.ts).
import type { Chart, Transition } from '../core/model';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** #RRGGBB */
  color?: string;
  /** Opacité de la couleur (0 à 1). */
  alpha?: number;
  highlight?: string;
}

export interface Para {
  runs: Run[];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotation en degrés. */
  rot?: number;
  /** Étape de dévoilement (undefined : visible d'emblée). */
  step?: number;
  /** Identifiant de frame cible (lien cliquable). */
  link?: string;
}

export type ShapeName = 'rect' | 'roundRect' | 'ellipse' | 'triangle' | 'diamond' | 'star5' | 'hexagon' | 'rightArrow';

export interface ShapeItem extends Box {
  t: 'shape';
  shape: ShapeName;
  fill?: string;
  fillAlpha?: number;
  line?: string;
  lineAlpha?: number;
  lineW?: number;
  /** Rayon des coins (px), pour roundRect. */
  radius?: number;
  shadow?: boolean;
}

export interface LineItem extends Box {
  t: 'line';
  color: string;
  alpha?: number;
  width: number;
  dash?: boolean;
  arrowStart?: boolean;
  arrowEnd?: boolean;
}

export interface TextItem extends Box {
  t: 'text';
  paras: Para[];
  font: string;
  /** Taille en px. */
  size: number;
  color: string;
  alpha?: number;
  bold?: boolean;
  italic?: boolean;
  align: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle';
  /** Interligne (multiple de la taille). */
  lineHeight: number;
  /** Espacement des lettres (px). */
  tracking: number;
}

export interface ImageItem extends Box {
  t: 'image';
  /** data URL PNG ou JPEG déjà recadrée à la taille de la boîte. */
  data: string;
  alpha?: number;
}

export interface ChartItem extends Box {
  t: 'chart';
  chart: Chart;
  colors: string[];
  text: string;
  muted: string;
  grid: string;
  font: string;
}

export interface Cell {
  text: string;
  fill?: string;
  color: string;
  bold: boolean;
  size: number;
  font: string;
  align: 'left' | 'center' | 'right';
}

export interface TableItem extends Box {
  t: 'table';
  rows: Cell[][];
  colW: number[];
  rowH: number[];
  border: string;
}

export type Item = ShapeItem | LineItem | TextItem | ImageItem | ChartItem | TableItem;

export interface Scene {
  frameId: string;
  /** Couleur de fond de la diapositive. */
  bg: string;
  items: Item[];
  notes: string;
  transition: Transition;
}

// ---- Couleurs CSS calculées ----

export interface Rgba {
  hex: string;
  a: number;
}

const h2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();

/**
 * Convertit une couleur calculée par le navigateur (rgb(), rgba(), color(srgb …), #hex)
 * en hexadécimal + opacité. null si transparente ou illisible.
 */
export function parseColor(css: string | null | undefined): Rgba | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  if (s === 'transparent' || s === 'none' || s === '') return null;
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m?.[1]) {
    let v = m[1];
    if (v.length === 3 || v.length === 4) v = [...v].map((ch) => ch + ch).join('');
    const a = v.length === 8 ? parseInt(v.slice(6, 8), 16) / 255 : 1;
    return a > 0.01 ? { hex: '#' + v.slice(0, 6).toUpperCase(), a } : null;
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m?.[1]) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? (parseFloat(x) / 100) * 255 : parseFloat(x)));
    const [r = 0, g = 0, b = 0] = p;
    let a = p[3] ?? 1;
    if (m[1].split(/[\s,/]+/).filter(Boolean)[3]?.endsWith('%')) a = a / 255;
    return a > 0.01 ? { hex: '#' + h2(r) + h2(g) + h2(b), a } : null;
  }
  m = s.match(/^color\(srgb\s+([^)]+)\)$/);
  if (m?.[1]) {
    const [rgb = '', al] = m[1].split('/');
    const [r = 0, g = 0, b = 0] = rgb.trim().split(/\s+/).map(Number);
    const a = al ? parseFloat(al) : 1;
    return a > 0.01 ? { hex: '#' + h2(r * 255) + h2(g * 255) + h2(b * 255), a } : null;
  }
  return null;
}

/** Premier arrêt de couleur d'un dégradé CSS calculé. */
export function firstGradientColor(css: string): Rgba | null {
  const m = css.match(/(rgba?\([^)]+\)|color\(srgb[^)]+\)|#[0-9a-fA-F]{3,8})/);
  return m?.[1] ? parseColor(m[1]) : null;
}

/** Fusionne les runs voisins de même style et retire les paragraphes vides en bord. */
export function tidyParas(paras: Para[]): Para[] {
  const out = paras.map((p) => {
    const runs: Run[] = [];
    for (const r of p.runs) {
      const last = runs[runs.length - 1];
      if (last && last.bold === r.bold && last.italic === r.italic && last.underline === r.underline && last.color === r.color && last.alpha === r.alpha && last.highlight === r.highlight) last.text += r.text;
      else runs.push({ ...r });
    }
    const first = runs[0];
    if (first) first.text = first.text.replace(/^\s+/, '');
    const end = runs[runs.length - 1];
    if (end) end.text = end.text.replace(/\s+$/, '');
    return { runs: runs.filter((r) => r.text.length > 0) };
  });
  while (out.length && !out[0]?.runs.length) out.shift();
  while (out.length && !out[out.length - 1]?.runs.length) out.pop();
  return out;
}
