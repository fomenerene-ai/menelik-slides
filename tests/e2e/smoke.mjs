// Test de bout en bout : build servi par `vite preview`, API Anthropic simulée.
// Usage : npm run build && npm run test:e2e   (Chromium de Playwright requis)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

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

const fakeDeck = {
  title: 'La transition énergétique en Afrique',
  slides: [
    { layout: 'title', title: 'La transition énergétique en Afrique', subtitle: 'Enjeux et leviers', bullets: null, left: null, right: null, quote: null, stats: null, chart: null, timeline: null, quiz: null, poll: null, imageCaption: null, notes: 'Accueil.', transition: 'fade', build: false },
    { layout: 'agenda', title: 'Sommaire', subtitle: null, bullets: ['Constat', 'Leviers', 'Feuille de route'], left: null, right: null, quote: null, stats: null, chart: null, timeline: null, quiz: null, poll: null, imageCaption: null, notes: 'Plan.', transition: 'fade', build: true },
    { layout: 'chart', title: 'Le solaire progresse vite', subtitle: null, bullets: null, left: null, right: null, quote: null, stats: null, chart: { type: 'bar', labels: ['2020', '2022', '2024'], series: [{ name: 'GW', values: [10, 14, 21] }], unit: 'GW' }, timeline: null, quiz: null, poll: null, imageCaption: null, notes: 'Chiffres illustratifs.', transition: 'fade', build: false },
    { layout: 'quiz', title: 'Quiz', subtitle: null, bullets: null, left: null, right: null, quote: null, stats: null, chart: null, timeline: null, quiz: { question: 'Quelle source croît le plus vite ?', options: ['Charbon', 'Solaire', 'Fioul'], answer: 1, explanation: 'Le solaire.' }, poll: null, imageCaption: null, notes: 'Interaction.', transition: 'zoom', build: false },
    { layout: 'closing', title: 'Agissons maintenant', subtitle: 'Questions ?', bullets: null, left: null, right: null, quote: null, stats: null, chart: null, timeline: null, quiz: null, poll: null, imageCaption: null, notes: 'Fin.', transition: 'fade', build: false },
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
  await page.getByRole('button', { name: '⚙ Réglages' }).click();
  await page.getByPlaceholder('sk-ant-…').fill('sk-ant-test');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: '← Retour' }).click();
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
  await page.screenshot({ path: OUT + '3-editor.png' });

  // Édition : ajout d'une slide stats, modification du titre, annulation
  await page.getByRole('button', { name: '+ Slide' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Chiffres clés', exact: true }).click();
  const titleField = page.locator('.ed-panel label.field', { hasText: 'Titre' }).locator('input').first();
  await titleField.fill('Trois chiffres');
  assert.equal(await page.locator('.ed-thumb').count(), 6);
  await page.getByRole('tab', { name: 'Style' }).click();
  await page.screenshot({ path: OUT + '4-style.png' });
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  assert.equal(await page.locator('.ed-thumb').count(), 5);

  // Export PowerPoint
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '⤓ PowerPoint' }).click()]);
  const pptxPath = OUT + 'export.pptx';
  await dl.saveAs(pptxPath);
  assert.ok(readFileSync(pptxPath).length > 20000, 'pptx trop petit');

  // Présentation : builds, navigation, vue d'ensemble
  await page.getByRole('button', { name: 'Slide 1', exact: true }).click();
  await page.getByRole('button', { name: '▶ Présenter' }).click();
  await page.locator('.present').waitFor();
  await page.keyboard.press('ArrowRight'); // slide 2 (agenda, build)
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.present .sl-agenda li.in').count(), 0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.present .sl-agenda li.in').count(), 2);
  await page.screenshot({ path: OUT + '5-present.png' });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // chart
  await page.keyboard.press('ArrowRight'); // quiz
  await page.waitForTimeout(700);
  await page.mouse.move(600, 400);
  await page.getByRole('button', { name: 'Révéler' }).click();
  await page.screenshot({ path: OUT + '6-quiz.png' });
  await page.keyboard.press('o');
  await page.screenshot({ path: OUT + '7-overview.png' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByLabel('Titre de la présentation').waitFor();

  // Tablette en portrait
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '8-tablet.png' });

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
