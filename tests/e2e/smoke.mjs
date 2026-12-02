// Test de bout en bout : build servi par `vite preview`, API Anthropic simulée.
// Usage : npm run build && npm run test:e2e   (Chromium de Playwright requis)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', '4176', '--strictPort'], { stdio: 'ignore' });
const URL_ = 'http://localhost:4176/';
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(URL_)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const h = (text, level = '2', kicker = null) => ({ type: 'heading', text, level, kicker });
const F = (p) => ({ layout: 'stack', shape: 'rect', tone: 'default', valign: 'center', imageIdea: null, notes: 'Notes.', build: false, ...p });
const fakeDeck = {
  title: 'La transition énergétique en Afrique',
  arrangement: 'zigzag',
  frames: [
    F({ layout: 'center', tone: 'hero', blocks: [h('La transition énergétique en Afrique', '1', 'Exposé'), { type: 'text', text: 'Enjeux et <b>leviers</b>', size: 'lg' }] }),
    F({ build: true, blocks: [h('Trois leviers'), { type: 'bullets', items: ['Solaire', 'Réseaux', 'Financement'], style: 'check' }] }),
    F({ blocks: [h('Le solaire progresse vite'), { type: 'chart', chartType: 'bar', labels: ['2020', '2022', '2024'], series: [{ name: 'GW', values: [10, 14, 21] }], unit: 'GW' }] }),
    F({ blocks: [{ type: 'quiz', question: 'Quelle source croît le plus vite ?', options: ['Charbon', 'Solaire', 'Fioul'], answer: 1, explanation: 'Le solaire.' }] }),
    F({ layout: 'center', tone: 'hero', blocks: [h('Agissons maintenant', '1'), { type: 'text', text: 'Questions ?', size: 'lg' }] }),
  ],
};

function sse(text) {
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const msg = { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } };
  let body = ev('message_start', { message: msg }) + ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  for (let i = 0; i < text.length; i += 400) body += ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: text.slice(i, i + 400) } });
  body += ev('content_block_stop', { index: 0 }) + ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 500 } }) + ev('message_stop', {});
  return body;
}

const browser = await chromium.launch();
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let apiBody = null;
  await page.route('https://api.anthropic.com/**', async (route) => {
    apiBody = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(JSON.stringify(fakeDeck)) });
  });

  await page.goto(URL_);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByPlaceholder('sk-ant-…').fill('sk-ant-test');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Retour' }).click();
  await page.screenshot({ path: OUT + '1-home.png' });

  // Génération IA (simulée)
  await page.getByRole('button', { name: /Générer avec l’IA/ }).click();
  await page.getByPlaceholder(/Impact de l’IA/).fill('Transition énergétique en Afrique');
  await page.screenshot({ path: OUT + '2-wizard.png', fullPage: true });
  await page.getByRole('button', { name: /Générer la présentation/ }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  assert.equal(await page.getByLabel('Titre de la présentation').inputValue(), fakeDeck.title);
  assert.equal(apiBody.model, 'claude-opus-5-5');
  assert.equal(apiBody.fallbacks, 'default');
  assert.equal(apiBody.output_config.format.type, 'json_schema');
  assert.equal(await page.locator('.rail-item').count(), 5);
  await page.screenshot({ path: OUT + '3-editor.png' });

  // Édition : insertion d'un bloc, sélection, annulation
  const blocks = () => page.locator('.stage .fv-block').count();
  const before = await blocks();
  await page.locator('.stage-tools .tool.main').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Chiffres clés' }).click();
  assert.equal(await blocks(), before + 1);
  await page.screenshot({ path: OUT + '4-block.png' });
  await page.locator('.ed-center').click({ position: { x: 10, y: 10 } });
  await page.keyboard.press('Control+z');
  assert.equal(await blocks(), before);

  // Toile infinie
  await page.getByRole('tab', { name: /Toile/ }).click();
  await page.locator('.canvas .cv-frame').first().waitFor();
  assert.equal(await page.locator('.canvas .cv-frame').count(), 5);
  await page.screenshot({ path: OUT + '5-canvas.png' });
  await page.getByRole('tab', { name: /Frame/ }).click();

  // Export PowerPoint (capture du rendu)
  await page.getByRole('button', { name: /Exporter/ }).click();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.menu-item').first().click()]);
  const pptxPath = OUT + 'export.pptx';
  await dl.saveAs(pptxPath);
  const zip = await JSZip.loadAsync(readFileSync(pptxPath));
  assert.equal(Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length, 5);
  assert.equal(Object.keys(zip.files).filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)).length, 1);
  const s2 = await zip.file('ppt/slides/slide2.xml').async('string');
  assert.ok(s2.includes('Trois leviers'), 'texte natif attendu');
  assert.equal(s2.match(/nodeType="clickEffect"/g)?.length, 3);

  // Présentation : dévoilement, navigation, vue d'ensemble
  await page.locator('.rail-item').first().click();
  await page.getByRole('button', { name: /Présenter/ }).click();
  await page.locator('.present').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(2400);
  assert.equal(await page.locator('.pv-frame.cur li.in').count(), 0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.pv-frame.cur li.in').count(), 2);
  await page.screenshot({ path: OUT + '6-present.png' });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(2400);
  await page.mouse.move(600, 400);
  assert.equal(await page.locator('.pv-frame.cur .bk-quiz.in').count(), 1);
  await page.getByRole('button', { name: 'Révéler' }).click();
  await page.locator('.pv-frame.cur .bk-opt.right').waitFor();
  await page.screenshot({ path: OUT + '7-quiz.png' });
  await page.keyboard.press('o');
  await page.waitForTimeout(2400);
  await page.screenshot({ path: OUT + '8-overview.png' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByLabel('Titre de la présentation').waitFor();

  // Tablette en portrait
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '9-tablet.png' });

  assert.deepEqual(errors, []);
  console.log('E2E OK');
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
