// Icônes (classiques et adaptatives) et écrans de démarrage Android, rendus depuis le logo SVG.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const res = new URL('../android/app/src/main/res/', import.meta.url).pathname;
const GRAD = '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7C6CFF"/><stop offset=".55" stop-color="#B25FE6"/><stop offset="1" stop-color="#E0569B"/></linearGradient>';
const M = (stroke = 46) => `<path d="M150 350V166l106 118 106-118v184" fill="none" stroke="#fff" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`;
const full = readFileSync(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');
const round = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${GRAD}</defs><circle cx="256" cy="256" r="256" fill="url(#g)"/>${M()}</svg>`;
// Couche avant adaptative : le M dans la zone sûre (66/108 du cadre).
const fg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(.62) translate(-256 -258)">${M(50)}</g></svg>`;
const bg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>${GRAD}</defs><rect width="512" height="512" fill="url(#g)"/></svg>`;

const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const browser = await chromium.launch();
async function render(svg, w, h, out, bgColor = 'transparent', logo = 0) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const inner = logo ? `<div style="width:${logo}px;height:${logo}px;border-radius:${logo * 0.22}px;overflow:hidden">${svg}</div>` : svg;
  await page.setContent(`<style>html,body{margin:0;background:${bgColor};width:${w}px;height:${h}px;display:grid;place-items:center}svg{width:${logo || w}px;height:${logo || h}px;display:block}</style>${inner}`);
  await page.screenshot({ path: out, omitBackground: bgColor === 'transparent' });
  await page.close();
}
const pngSize = (f) => {
  const b = readFileSync(f);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};
for (const [d, k] of Object.entries(dens)) {
  const dir = `${res}mipmap-${d}/`;
  await render(full, 48 * k, 48 * k, `${dir}ic_launcher.png`);
  await render(round, 48 * k, 48 * k, `${dir}ic_launcher_round.png`);
  await render(fg, 108 * k, 108 * k, `${dir}ic_launcher_foreground.png`);
  await render(bg, 108 * k, 108 * k, `${dir}ic_launcher_background.png`);
}
// Écrans de démarrage (Android 11 et moins) : fond sombre, logo au centre, mêmes dimensions que le modèle.
for (const dir of readdirSync(res).filter((x) => x.startsWith('drawable'))) {
  const f = `${res}${dir}/splash.png`;
  if (!existsSync(f)) continue;
  const [w, h] = pngSize(f);
  await render(full, w, h, f, '#0C0D11', Math.round(Math.min(w, h) * 0.22));
}
await browser.close();
