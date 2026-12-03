// Génère les icônes PNG de la PWA et des applications à partir de public/icons/icon.svg (Chromium de Playwright).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
for (const size of [192, 512, 1024]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
  // 1024 : icône des applications de bureau (electron-builder) et Android.
  const out = size === 1024 ? '../build/icon.png' : `../public/icons/icon-${size}.png`;
  await page.screenshot({ path: new URL(out, import.meta.url).pathname });
  await page.close();
}
await browser.close();
