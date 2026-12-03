// Nettoyage des illustrations SVG produites par l'IA : liste blanche d'éléments et d'attributs,
// aucun script, aucune ressource externe. Sans DOM (testable sous Node).
import { parseXml, type XNode } from '../import/xml';

const TAGS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'title', 'desc',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'use', 'symbol', 'filter',
  'feGaussianBlur', 'feOffset', 'feBlend', 'feColorMatrix', 'feMerge', 'feMergeNode', 'feFlood', 'feComposite', 'feDropShadow',
]);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function safeAttr(name: string, value: string): boolean {
  const n = name.toLowerCase();
  if (n.startsWith('on')) return false;
  if (n === 'href' || n === 'xlink:href') return value.startsWith('#');
  if (/javascript:|data:(?!image\/(png|jpeg|webp))/i.test(value)) return false;
  // url() seulement vers une référence interne (#dégradé, #filtre).
  if (/url\(\s*['"]?(?!#)/i.test(value)) return false;
  if (n === 'style' && /@import|expression\(/i.test(value)) return false;
  return true;
}

function out(n: XNode): string {
  if (!TAGS.has(n.name)) return '';
  const attrs = Object.entries(n.attrs)
    .filter(([k, v]) => safeAttr(k, v))
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('');
  const inner = n.children.map((c) => (typeof c === 'string' ? esc(c) : out(c))).join('');
  return `<${n.name}${attrs}>${inner}</${n.name}>`;
}

/** SVG sûr (ou null si inutilisable), avec viewBox et espace de noms garantis. */
export function sanitizeSvg(raw: string): string | null {
  const start = raw.indexOf('<svg');
  const end = raw.lastIndexOf('</svg>');
  if (start < 0 || end < start) return null;
  const root = parseXml(raw.slice(start, end + 6)).children.find((c): c is XNode => typeof c !== 'string' && c.name === 'svg');
  if (!root) return null;
  const attrs: Record<string, string> = { ...root.attrs, xmlns: 'http://www.w3.org/2000/svg' };
  if (!attrs.viewBox && attrs.width && attrs.height) attrs.viewBox = `0 0 ${parseFloat(attrs.width)} ${parseFloat(attrs.height)}`;
  if (!attrs.viewBox) return null;
  delete attrs.width;
  delete attrs.height;
  attrs.preserveAspectRatio = attrs.preserveAspectRatio ?? 'xMidYMid slice';
  const svg = out({ ...root, attrs });
  return svg.length > 60 ? svg : null;
}

export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(s)}`;
}
