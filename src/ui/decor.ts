// Décors de fond en SVG (chaîne), utilisés à l'écran et rasterisés pour PowerPoint.
import type { DecorKind, ThemeColors } from '../core/themes';
import { alpha, mix } from '../core/themes';

export function seedFrom(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function blobPath(cx: number, cy: number, r: number, rand: () => number, points = 7): string {
  const pts = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const rr = r * (0.75 + rand() * 0.5);
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr] as const;
  });
  // Courbe fermée lissée (Catmull-Rom vers Bézier).
  let d = `M ${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < points; i++) {
    const p0 = pts[(i - 1 + points) % points]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % points]!;
    const p3 = pts[(i + 2) % points]!;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)}, ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + ' Z';
}

/**
 * Décor SVG pour une frame de taille w x h.
 * hero : décor plus présent (frames de titre et de section).
 */
export function decorSvg(kind: DecorKind, c: ThemeColors, w: number, h: number, seed: number, hero: boolean): string {
  if (kind === 'none') return '';
  const r = rng(seed);
  const id = 'd' + seed.toString(36);
  const k = hero ? 1 : 0.55;
  let body = '';
  let defs = '';
  switch (kind) {
    case 'aurora': {
      defs = `<filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${Math.round(w / 12)}"/></filter>`;
      const cols = [c.primary, c.accent, mix(c.primary, c.accent, 0.5)];
      body = `<g filter="url(#${id}b)" opacity="${0.75 * k}">` +
        cols.map((col, i) => `<ellipse cx="${(w * (0.15 + r() * 0.7)).toFixed(0)}" cy="${(h * (i === 1 ? 0.85 : 0.1 + r() * 0.4)).toFixed(0)}" rx="${(w * (0.22 + r() * 0.15)).toFixed(0)}" ry="${(h * (0.18 + r() * 0.15)).toFixed(0)}" fill="${col}"/>`).join('') +
        `</g>`;
      break;
    }
    case 'glow': {
      defs = `<radialGradient id="${id}g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${c.primary}" stop-opacity="${0.35 * k}"/><stop offset="1" stop-color="${c.primary}" stop-opacity="0"/></radialGradient>`;
      const x = r() > 0.5 ? w * 0.95 : w * 0.05;
      body = `<circle cx="${x.toFixed(0)}" cy="${(h * (r() > 0.5 ? 0.05 : 0.95)).toFixed(0)}" r="${(w * 0.45).toFixed(0)}" fill="url(#${id}g)"/>`;
      break;
    }
    case 'mesh': {
      const cols = [c.primary, c.accent, mix(c.primary, '#FFFFFF', 0.3)];
      defs = cols.map((col, i) => `<radialGradient id="${id}m${i}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${col}" stop-opacity="${0.55 * k}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient>`).join('');
      body = cols.map((_, i) => `<circle cx="${(w * r()).toFixed(0)}" cy="${(h * r()).toFixed(0)}" r="${(w * (0.35 + r() * 0.2)).toFixed(0)}" fill="url(#${id}m${i})"/>`).join('');
      break;
    }
    case 'blobs': {
      const n = hero ? 3 : 2;
      const corners = [[w, 0], [0, h], [w, h], [0, 0]];
      body = Array.from({ length: n }, (_, i) => {
        const [cx, cy] = corners[(i + Math.floor(r() * 4)) % 4]!;
        const col = i % 2 ? c.accent : c.primary;
        return `<path d="${blobPath(cx!, cy!, h * (hero ? 0.38 : 0.26) * (0.8 + r() * 0.4), r)}" fill="${col}" opacity="${(hero ? 0.22 : 0.12).toFixed(2)}"/>`;
      }).join('');
      break;
    }
    case 'grid': {
      const s = Math.round(w / 24);
      defs = `<pattern id="${id}p" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><path d="M ${s} 0 L 0 0 0 ${s}" fill="none" stroke="${c.text}" stroke-opacity="${0.06 * k + 0.02}" stroke-width="1"/></pattern>
        <linearGradient id="${id}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
        <mask id="${id}k"><rect width="${w}" height="${h}" fill="url(#${id}f)"/></mask>`;
      body = `<rect width="${w}" height="${h}" fill="url(#${id}p)" mask="url(#${id}k)"/>` + (hero ? `<rect x="${w - s * 3}" y="${s * 2}" width="${s}" height="${s}" fill="${c.accent}"/>` : '');
      break;
    }
    case 'circles': {
      const cx = r() > 0.5 ? w * 0.92 : w * 0.08;
      const cy = h * (hero ? 0.5 : 0.95);
      body = Array.from({ length: 6 }, (_, i) => `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${(h * (0.12 + i * 0.11)).toFixed(0)}" fill="none" stroke="${c.accent}" stroke-opacity="${(0.35 - i * 0.045) * k}" stroke-width="${hero ? 2 : 1.5}"/>`).join('');
      break;
    }
    case 'waves': {
      const layers = hero ? 3 : 2;
      body = Array.from({ length: layers }, (_, i) => {
        const base = h * (0.82 + i * 0.05);
        const amp = h * 0.04 * (1 + r());
        const ph = r() * Math.PI * 2;
        let d = `M 0 ${base.toFixed(0)}`;
        for (let x = 0; x <= w; x += w / 16) d += ` L ${x.toFixed(0)} ${(base + Math.sin(x / (w / 3) + ph) * amp).toFixed(1)}`;
        d += ` L ${w} ${h} L 0 ${h} Z`;
        return `<path d="${d}" fill="${i % 2 ? c.accent : c.primary}" opacity="${((hero ? 0.25 : 0.1) - i * 0.03).toFixed(2)}"/>`;
      }).join('');
      break;
    }
    case 'diagonal':
      body = `<polygon points="${w * 0.72},0 ${w},0 ${w},${h} ${w * 0.55},${h}" fill="${c.primary}" opacity="${0.12 * k}"/>`;
      break;
    case 'dots': {
      const s = 26;
      defs = `<pattern id="${id}p" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.4" fill="${c.primary}" fill-opacity="${0.35 * k}"/></pattern>`;
      body = `<rect x="${w - s * 9}" y="${s}" width="${s * 8}" height="${s * 6}" fill="url(#${id}p)"/>`;
      break;
    }
    case 'paper': {
      defs = `<filter id="${id}n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed % 100}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${hero ? 0.09 : 0.06} 0"/></filter>`;
      const y = h * (0.12 + r() * 0.05);
      body = `<rect width="${w}" height="${h}" filter="url(#${id}n)"/>` +
        (hero ? `<path d="M ${w * 0.08} ${h * 0.86} C ${w * 0.3} ${h * 0.8}, ${w * 0.5} ${h * 0.92}, ${w * 0.7} ${h * 0.84}" stroke="${c.accent}" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.8"/>` : `<line x1="${w - 160}" y1="${y}" x2="${w - 70}" y2="${y - 6}" stroke="${c.accent}" stroke-width="4" stroke-linecap="round" opacity="0.6"/>`);
      break;
    }
    case 'geometric': {
      const s = h * (hero ? 0.42 : 0.16);
      body = hero
        ? `<circle cx="${w - s * 0.35}" cy="${h - s * 0.15}" r="${s}" fill="none" stroke="${c.text}" stroke-opacity="0.35" stroke-width="10"/><rect x="${w - s * 0.62 - 48}" y="48" width="${s * 0.62}" height="${s * 0.62}" fill="${c.text}" opacity="0.16"/>`
        : `<rect x="${w - 46}" y="0" width="46" height="${h * 0.22}" fill="${c.primary}"/>`;
      break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>`;
}

/** Motif de fond de la toile (vue Toile et présentation). */
export function canvasPatternCss(pattern: 'dots' | 'grid' | 'none', ink: string): string {
  if (pattern === 'dots') return `radial-gradient(${ink} 1.6px, transparent 1.6px) 0 0 / 46px 46px`;
  if (pattern === 'grid') return `linear-gradient(${ink} 1px, transparent 1px) 0 0 / 60px 60px, linear-gradient(90deg, ${ink} 1px, transparent 1px) 0 0 / 60px 60px`;
  return 'none';
}

export { alpha };
