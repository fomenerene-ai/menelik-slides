// Partage : présentation en un seul fichier HTML (lecteur autonome, hors ligne) et PDF direct.
// Les deux partent du rendu réel des frames : styles de l'app et polices embarqués.
import { createElement, Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { buildSteps } from '../core/build';
import { bounds } from '../core/arrange';
import { frameBox, frameCenter, frameHeight, stripTags, type Deck, type Frame } from '../core/model';
import type { Theme } from '../core/themes';
import { ElemView, FrameView } from '../ui/FrameView';
import { canvasPatternCss } from '../ui/decor';
import { captureFrameElement, toDataUrl } from './capture';
import type { TextItem } from './scene';
import playerJs from './player.js?raw';

const frame2 = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

interface Opts {
  logo?: string | undefined;
  footer?: string | undefined;
  onProgress?: (done: number, total: number) => void;
}

/** Rend chaque frame hors écran et passe l'élément au rappel (allSteps : tout dévoilé, pour le PDF). */
async function eachRendered(frames: Frame[], deck: Deck, theme: Theme, opts: Opts, allSteps: boolean, cb: (el: HTMLElement, f: Frame, i: number) => Promise<void>): Promise<void> {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1280px;height:720px;overflow:hidden;pointer-events:none;';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    await document.fonts?.ready;
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i] as Frame;
      const page = deck.path.indexOf(f.id);
      flushSync(() =>
        root.render(createElement(FrameView, { frame: f, theme, footer: opts.footer ?? deck.footer, page: page >= 0 ? page + 1 : undefined, logo: opts.logo, step: f.build && !allSteps ? 0 : undefined, thumb: true })),
      );
      await frame2();
      await Promise.all(Array.from(host.querySelectorAll('img')).map((im) => (im.complete ? Promise.resolve() : im.decode().catch(() => undefined))));
      await frame2();
      const el = host.querySelector<HTMLElement>('.fv');
      if (el) await cb(el, f, i);
      opts.onProgress?.(i + 1, frames.length);
    }
  } finally {
    root.unmount();
    host.remove();
  }
}

/** Familles de polices réellement utilisées par un rendu. */
function usedFamilies(el: Element, out: Set<string>) {
  for (const n of [el, ...Array.from(el.querySelectorAll('*'))]) {
    const fam = getComputedStyle(n).fontFamily.split(',')[0]?.replace(/["']/g, '').trim();
    if (fam) out.add(fam);
  }
}

async function fileToDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((r) => {
      const fr = new FileReader();
      fr.onload = () => r(typeof fr.result === 'string' ? fr.result : null);
      fr.onerror = () => r(null);
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// Sous-ensembles latins seulement (français, langues européennes) : fichier plus léger.
const latin = (range: string) => !range || /U\+0(000|100)/i.test(range);

/** Feuilles de style de l'app, polices utilisées embarquées en data URL. */
export async function collectCss(families: Set<string>): Promise<string> {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    const base = sheet.href ?? location.href;
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule) {
        const fam = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
        if (!families.has(fam) || !latin(rule.style.getPropertyValue('unicode-range'))) continue;
        let text = rule.cssText;
        for (const m of Array.from(text.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g))) {
          const url = m[1] ?? '';
          if (url.startsWith('data:')) continue;
          const data = await fileToDataUrl(new URL(url, base).href);
          if (data) text = text.replace(m[0], `url("${data}")`);
        }
        parts.push(text);
      } else parts.push(rule.cssText);
    }
  }
  return parts.join('\n');
}

// Les conditions d'Unsplash imposent d'afficher leurs photos depuis leur adresse : pas de copie dans le fichier HTML.
const HOTLINK = /^https:\/\/images\.unsplash\.com\//;

/** Remplace les images distantes par des data URL quand le serveur l'autorise (fichier hors ligne). */
async function inlineImages(root: Element, keepHotlinks = false): Promise<void> {
  const imgs = Array.from(root.querySelectorAll('img')).filter((im) => {
    const src = im.getAttribute('src');
    return src && !src.startsWith('data:') && !(keepHotlinks && HOTLINK.test(src));
  });
  await Promise.all(
    imgs.map(async (im) => {
      const d = await toDataUrl(im.src);
      if (d) im.setAttribute('src', d);
    }),
  );
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const PLAYER_CSS = `
html,body{height:100%;margin:0;overflow:hidden;background:#000}
#ms-stage{position:fixed;inset:0;overflow:hidden;cursor:pointer;touch-action:none;user-select:none}
#ms-world{position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform}
.ms-pattern{position:absolute;inset:0;opacity:.6;pointer-events:none}
#ms-bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);display:flex;gap:2px;align-items:center;background:rgba(20,20,22,.88);backdrop-filter:blur(10px);padding:5px;border-radius:14px;z-index:30;color:#fff;transition:opacity .3s;font:600 14px system-ui,sans-serif}
#ms-bar.hide{opacity:0}
#ms-bar button{min-width:44px;height:44px;border:0;border-radius:10px;background:none;color:#fff;font:inherit;cursor:pointer;padding:0 10px}
#ms-bar button:hover{background:rgba(255,255,255,.12)}
#ms-n{padding:0 8px;font-variant-numeric:tabular-nums}
#ms-notes{display:none;position:fixed;left:0;right:0;bottom:0;max-height:32vh;overflow:auto;background:rgba(10,10,12,.94);color:#fff;padding:16px 22px 76px;font:17px/1.5 system-ui,sans-serif;white-space:pre-wrap;z-index:20}
.ms-show-notes #ms-notes{display:block}
#ms-black{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:25;transition:opacity .25s}
#ms-black.on{opacity:1;pointer-events:auto}
#ms-black.fade{animation:msFade .48s ease both}
@keyframes msFade{0%{opacity:0}45%{opacity:1}100%{opacity:0}}
`;

/** Présentation complète dans un seul fichier HTML, jouable sans l'app ni internet. */
export async function exportHtml(deck: Deck, theme: Theme, opts: Opts = {}): Promise<Blob> {
  const visible = deck.frames.filter((f) => f.shape !== 'invisible').sort((a, b) => b.w - a.w);
  const families = new Set<string>();
  const html = new Map<string, string>();
  await eachRendered(visible, deck, theme, opts, false, async (el, f) => {
    usedFamilies(el, families);
    const clone = el.cloneNode(true) as HTMLElement;
    await inlineImages(clone, true);
    const b = frameBox(f);
    html.set(
      f.id,
      `<div class="pv-frame ${f.shape === 'circle' ? 'round' : ''}" data-pframe="${f.id}" style="left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${frameHeight(f)}px;${f.rot ? `transform:rotate(${f.rot}deg);` : ''}"><div style="width:${b.w}px;height:${b.h}px;transform:scale(${f.w / b.w});transform-origin:0 0">${clone.outerHTML}</div></div>`,
    );
  });

  // Éléments libres posés directement sur la toile.
  let canvasHtml = '';
  if (deck.canvas.elements.length) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;';
    document.body.appendChild(host);
    const root = createRoot(host);
    flushSync(() => root.render(createElement(Fragment, null, ...deck.canvas.elements.map((e) => createElement(ElemView, { key: e.id, e, c: theme.colors, theme })))));
    await frame2();
    usedFamilies(host, families);
    await inlineImages(host, true);
    canvasHtml = host.innerHTML;
    root.unmount();
    host.remove();
  }

  const css = await collectCss(families);
  const path = deck.path.filter((id) => deck.frames.some((f) => f.id === id));
  const frames = Object.fromEntries(
    deck.frames.map((f) => {
      const c = frameCenter(f);
      return [f.id, { id: f.id, cx: c.x, cy: c.y, w: f.w, h: frameHeight(f), rot: f.rot, invisible: f.shape === 'invisible', round: f.shape === 'circle', steps: buildSteps(f), transition: f.transition, notes: f.notes }];
    }),
  );
  const data = { title: deck.title, path, frames, bounds: bounds(deck.frames) };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const doc = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Menelik Slides">
<title>${escHtml(deck.title)}</title>
<style>${css}</style>
<style>${PLAYER_CSS}</style>
</head>
<body>
<div id="ms-stage" style="background:${theme.canvas.bg}">
<div class="ms-pattern" style="background:${canvasPatternCss(theme.canvas.pattern, theme.canvas.ink)}"></div>
<div id="ms-world" class="present-world">${visible.map((f) => html.get(f.id) ?? '').join('')}${canvasHtml}</div>
</div>
<div id="ms-notes"></div>
<div id="ms-black"></div>
<div id="ms-bar">
<button id="ms-prev" aria-label="Précédent" title="Précédent (←)">&#8592;</button><span id="ms-n"></span><button id="ms-next" aria-label="Suivant" title="Suivant (→, espace)">&#8594;</button>
<button id="ms-ov" title="Vue d’ensemble (O)">Vue d’ensemble</button><button id="ms-notes-btn" title="Notes (N)">Notes</button><button id="ms-fs" title="Plein écran (F)">Plein écran</button>
</div>
<script type="application/json" id="ms-data">${json}</script>
<script>${playerJs}</script>
</body>
</html>`;
  return new Blob([doc], { type: 'text/html' });
}

// ---- PDF ----

const xmlSafeCss = (css: string) => css.replace(/]]>/g, ']]]]><![CDATA[>');

/** Image JPEG d'une frame (rendu via SVG foreignObject), avec le fond de la toile. */
async function rasterize(el: HTMLElement, f: Frame, css: string, bg: string, scale: number): Promise<string> {
  const clone = el.cloneNode(true) as HTMLElement;
  await inlineImages(clone);
  // Images que le serveur refuse de partager : retirées (elles bloqueraient le rendu).
  clone.querySelectorAll('img').forEach((im) => {
    if (!im.getAttribute('src')?.startsWith('data:')) im.removeAttribute('src');
  });
  const b = frameBox(f);
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${b.w}" height="${b.h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${b.w}px;height:${b.h}px"><style><![CDATA[${xmlSafeCss(css)}]]></style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = 1280 * scale;
  cv.height = 720 * scale;
  const g = cv.getContext('2d');
  if (!g) throw new Error('Canvas indisponible.');
  g.fillStyle = bg;
  g.fillRect(0, 0, cv.width, cv.height);
  const k = Math.min(1280 / b.w, 720 / b.h) * scale;
  // Deux passes : Safari applique parfois les polices au second dessin seulement.
  for (let pass = 0; pass < 2; pass++) g.drawImage(img, (cv.width - b.w * k) / 2, (cv.height - b.h * k) / 2, b.w * k, b.h * k);
  return cv.toDataURL('image/jpeg', 0.9);
}

/** Vrai fichier PDF : une page par frame du parcours, texte invisible sélectionnable et cherchable. */
export async function exportPdf(deck: Deck, theme: Theme, opts: Opts = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const seen = new Set<string>();
  const frames = deck.path
    .map((id) => deck.frames.find((f) => f.id === id))
    .filter((f): f is Frame => !!f && f.shape !== 'invisible' && !seen.has(f.id) && (seen.add(f.id), true));
  if (!frames.length) throw new Error('Le parcours ne contient aucune frame à imprimer.');
  // Polices : toutes celles du thème et des éléments, collectées sur la première frame puis complétées.
  const families = new Set<string>();
  let css = '';
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: [960, 540], compress: true });
  pdf.setProperties({ title: deck.title, creator: 'Menelik Slides' });
  const k = 960 / 1280;
  let page = 0;
  await eachRendered(frames, deck, theme, opts, true, async (el, f) => {
    const before = families.size;
    usedFamilies(el, families);
    if (!css || families.size !== before) css = await collectCss(families);
    const jpg = await rasterize(el, f, css, theme.canvas.bg, 2);
    if (page++) pdf.addPage([960, 540], 'landscape');
    pdf.addImage(jpg, 'JPEG', 0, 0, 960, 540, undefined, 'FAST');
    // Calque de texte invisible, aux positions réelles.
    const scene = await captureFrameElement(el, f, theme, theme.canvas.bg);
    const b = frameBox(f);
    const ox = (1280 - b.w * Math.min(1280 / b.w, 720 / b.h)) / 2;
    const oy = (720 - b.h * Math.min(1280 / b.w, 720 / b.h)) / 2;
    for (const it of scene.items) {
      if (it.t !== 'text') continue;
      const t = it as TextItem;
      const text = t.paras.map((p) => p.runs.map((r) => r.text).join('')).join('\n').trim();
      if (!text) continue;
      pdf.setFontSize(Math.max(4, t.size * k));
      pdf.text(stripTags(text), (ox + t.x) * k, (oy + t.y + t.size) * k, { renderingMode: 'invisible', maxWidth: Math.max(10, t.w * k) });
    }
  });
  return pdf.output('blob');
}
