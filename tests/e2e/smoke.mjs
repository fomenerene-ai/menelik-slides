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
  const calls = [];
  // Première génération : l'API refuse la grammaire, l'app réessaie en JSON libre.
  let grammarOnce = true;
  let strictBody = null;
  await page.route('https://api.anthropic.com/**', async (route) => {
    apiBody = JSON.parse(route.request().postData() ?? '{}');
    // Réponse selon la demande : page web, frame unique, plan de thèmes ou deck complet.
    const props = Object.keys(apiBody.output_config?.format?.schema?.properties ?? {});
    let text = JSON.stringify(fakeDeck);
    if (props.includes('svg')) {
      calls.push('svg');
      text = JSON.stringify({ svg: '<svg viewBox="0 0 1600 900" onload="alert(1)"><rect width="1600" height="900" fill="#1d2b53"/><circle cx="800" cy="450" r="220" fill="#f4a261"/><script>alert(1)</script></svg>', alt: 'Un soleil levant' });
    } else if (props.includes('queries')) {
      calls.push('queries');
      text = JSON.stringify({ queries: apiBody.messages[0].content.split('\n').filter((l) => /^\d+\./.test(l)).map(() => 'solar panels') });
    } else if (apiBody.tools?.some((t) => t.type?.startsWith('web_fetch'))) {
      calls.push('url');
      text = '# Article importé\n\nIntroduction de la page.\n\n## Les points clés\n\n- Premier point\n- Second point\n\n## Conclusion\n\nUne phrase de fin.';
    } else if (props.includes('frame')) {
      calls.push('frame');
      text = JSON.stringify({ frame: F({ blocks: [h('Refonte réussie'), { type: 'cards', variant: 'icons', items: [{ icon: 'Sparkles', title: 'Idée', text: 'Mise en forme' }, { icon: 'Rocket', title: 'Impact', text: 'Plus visuel' }] }] }) });
    } else if (props.includes('parts')) {
      calls.push('plan');
      text = JSON.stringify({ parts: [{ title: 'Partie A', subtitle: null, frames: [2] }, { title: 'Partie B', subtitle: 'Suite', frames: [3] }], conclusion: null });
    } else if (grammarOnce && apiBody.output_config?.format) {
      grammarOnce = false;
      strictBody = apiBody;
      calls.push('grammar-400');
      const error = { type: 'invalid_request_error', message: 'The compiled grammar is too large, which would cause performance issues.' };
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ type: 'error', error }) });
    } else calls.push(apiBody.output_config?.format ? 'deck' : 'deck-loose');
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse(text) });
  });

  await page.goto(URL_);
  await page.getByRole('button', { name: 'Réglages' }).click();
  await page.getByPlaceholder('sk-ant-…').fill('sk-ant-test');
  await page.getByRole('button', { name: 'Enregistrer' }).first().click();
  await page.getByPlaceholder('Access Key').fill('cle-unsplash');
  await page.getByRole('button', { name: 'Enregistrer' }).nth(1).click();
  await page.getByPlaceholder('sk-…').fill('sk-openai-test');
  await page.getByRole('button', { name: 'Enregistrer' }).nth(2).click();
  await page.getByRole('button', { name: 'Retour' }).click();
  await page.screenshot({ path: OUT + '1-home.png' });

  const toFrame = async () => {
    await page.getByRole('tab', { name: /^Frame/ }).click();
    await page.locator('.stage .stage-frame').waitFor();
  };

  // Génération IA (simulée)
  await page.getByRole('button', { name: /Générer avec l’IA/ }).click();
  await page.getByPlaceholder(/Impact de l’IA/).fill('Transition énergétique en Afrique');
  await page.screenshot({ path: OUT + '2-wizard.png', fullPage: true });
  await page.getByRole('button', { name: /Générer la présentation/ }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  assert.equal(await page.getByLabel('Titre de la présentation').inputValue(), fakeDeck.title);
  assert.equal(apiBody.model, 'claude-opus-5-5');
  assert.equal(apiBody.fallbacks, 'default');
  assert.equal(strictBody?.output_config.format.type, 'json_schema');
  assert.deepEqual(calls, ['grammar-400', 'deck-loose']);
  assert.equal(apiBody.output_config.format, undefined);
  assert.ok(apiBody.system.includes('schéma JSON'));
  assert.equal(await page.locator('.rail-item').count(), 5);
  // Un deck de plusieurs frames s'ouvre sur la toile ; on entre dans la frame courante.
  await page.locator('.canvas .cv-frame').first().waitFor();
  await page.screenshot({ path: OUT + '3-canvas-first.png' });
  await toFrame();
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

  // Export PDF direct
  await page.getByRole('button', { name: /Exporter/ }).click();
  const [dlPdf] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  const outPdf = OUT + 'export.pdf';
  await dlPdf.saveAs(outPdf);
  const pdfBuf = readFileSync(outPdf);
  assert.equal(pdfBuf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(pdfBuf.toString('latin1').match(/\/Type \/Page\b/g)?.length, 5);

  // Export HTML autonome, rejoué hors ligne
  await page.getByRole('button', { name: /Exporter/ }).click();
  const [dlHtml] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.getByRole('button', { name: /HTML autonome/ }).click()]);
  const htmlPath = OUT + 'export.html';
  await dlHtml.saveAs(htmlPath);
  const off = await browser.newContext({ viewport: { width: 1280, height: 720 }, offline: true });
  const hp = await off.newPage();
  const errs = [];
  hp.on('pageerror', (e) => errs.push(e.message));
  await hp.goto('file://' + htmlPath);
  await hp.waitForTimeout(800);
  assert.deepEqual(errs, []);
  assert.equal(await hp.locator('.pv-frame').count(), 5);
  assert.equal(await hp.locator('#ms-n').textContent(), '1 / 5');
  await hp.keyboard.press('ArrowRight');
  await hp.waitForTimeout(2400);
  await hp.keyboard.press('ArrowRight');
  assert.equal((await hp.evaluate(() => window.__ms.state())).step, 1);
  assert.equal(await hp.locator('.pv-frame.cur li.in').count(), 1);
  await hp.screenshot({ path: OUT + '5b-html.png' });
  await off.close();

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

  // Mode présentateur : console + fenêtre du public synchronisées (BroadcastChannel)
  await page.locator('.rail-item').first().click();
  await page.getByRole('button', { name: 'Autres façons de présenter' }).click();
  const [aud] = await Promise.all([ctx.waitForEvent('page', { timeout: 15000 }), page.getByRole('button', { name: /Mode présentateur/ }).click()]);
  await page.locator('.console').waitFor();
  await aud.locator('.present.follower .pv-frame.cur').waitFor({ timeout: 15000 });
  await page.getByText('Écran du public connecté.').waitFor({ timeout: 5000 });
  await page.keyboard.press('ArrowRight');
  await page.locator('.pc-label', { hasText: 'Frame 2 / 5' }).waitFor();
  await aud.waitForFunction(() => document.querySelectorAll('.pv-frame.cur [data-step]').length === 3);
  await aud.keyboard.press('ArrowRight');
  await page.locator('.pc-label', { hasText: 'étape 1 / 3' }).waitFor();
  await aud.waitForFunction(() => document.querySelectorAll('.pv-frame.cur li.in').length === 1);
  await page.screenshot({ path: OUT + '8b-console.png' });
  await aud.waitForTimeout(1600);
  await aud.screenshot({ path: OUT + '8c-public.png' });
  await Promise.all([aud.waitForEvent('close', { timeout: 5000 }), page.getByRole('button', { name: /Quitter/ }).click()]);
  await page.getByLabel('Titre de la présentation').waitFor();

  // Répétition chronométrée : bilan, objectif, enregistrement dans la présentation
  const rehearse = async () => {
    await page.getByRole('button', { name: 'Autres façons de présenter' }).click();
    await page.getByRole('button', { name: /Répéter avec chrono/ }).click();
    await page.locator('.rh-pill').waitFor();
    for (let k = 0; k < 20 && !(await page.locator('.rh').count()); k++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(120);
    }
    await page.getByRole('dialog', { name: 'Bilan de la répétition' }).waitFor();
  };
  await rehearse();
  assert.equal(await page.locator('.rh-rows li').count(), 5);
  assert.ok((await page.locator('.rh').innerText()).includes('Première répétition'));
  await page.getByLabel('Objectif (minutes)').fill('3');
  await page.screenshot({ path: OUT + '8d-rehearsal.png' });
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  await rehearse();
  assert.ok((await page.locator('.rh').innerText()).includes('Précédente'));
  assert.equal(await page.getByLabel('Objectif (minutes)').inputValue(), '3');
  await page.getByRole('button', { name: 'Quitter sans enregistrer' }).click();
  await page.getByLabel('Titre de la présentation').waitFor();

  // Import fidèle du .pptx exporté (sans IA)
  await page.getByRole('button', { name: 'Mes présentations' }).click();
  const importFile = async (path) => {
    await page.getByRole('button', { name: /^Importer/ }).click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choisir un fichier' }).click()]);
    await chooser.setFiles(path);
    await page.locator('.imp-review').waitFor({ timeout: 30000 });
  };
  await importFile(pptxPath);
  assert.ok((await page.locator('.imp-review').innerText()).includes('5 frames'));
  await page.screenshot({ path: OUT + '10-import-pptx.png' });
  await page.getByRole('button', { name: 'Ouvrir tel quel' }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  assert.equal(await page.locator('.rail-item').count(), 5);
  await toFrame();
  assert.ok((await page.locator('.stage').innerText()).includes('La transition énergétique en Afrique'));

  // Import d'un PDF paysage (texte + pages en images), puis refonte visuelle avec aperçu
  await page.getByRole('button', { name: 'Mes présentations' }).click();
  const pdfPage = await ctx.newPage();
  await pdfPage.setContent(`<style>body{font-family:sans-serif;margin:40px}section{page-break-after:always}h1{font-size:48px}h2{font-size:34px}p,li{font-size:18px}</style>
    <section><h1>Cours de physique</h1><p>Les bases de la mécanique</p></section>
    <section><h2>Objectifs du cours</h2><ul><li>Comprendre les forces</li><li>Appliquer les lois de Newton</li></ul></section>
    <section><h2>Conclusion</h2><p>Merci de votre attention.</p></section>`);
  const pdfPath = OUT + 'cours.pdf';
  await pdfPage.pdf({ path: pdfPath, landscape: true, format: 'A4' });
  await pdfPage.close();
  await importFile(pdfPath);
  const review = await page.locator('.imp-review').innerText();
  assert.ok(review.includes('3 frames') && review.includes('3 images'), review);
  await page.getByRole('button', { name: /Transformer avec l’IA/ }).click();
  await page.getByRole('radio', { name: /Refonte visuelle/ }).click();
  await page.getByRole('button', { name: /^Transformer$/ }).click();
  await page.locator('.tf-pair').first().waitFor({ timeout: 30000 });
  assert.equal(await page.locator('.tf-pair').count(), 3);
  await page.screenshot({ path: OUT + '11-transform-preview.png' });
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  await toFrame();
  assert.ok((await page.locator('.stage').innerText()).includes('Refonte réussie'));
  assert.equal(calls.filter((c) => c === 'frame').length, 3);

  // Mode Prezi dans l'éditeur : bulles de thèmes, annulable
  await page.getByRole('button', { name: /Transformer/ }).first().click();
  await page.getByRole('radio', { name: /Mode Prezi/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Transformer$/ }).click();
  await page.locator('.tf-strips').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Appliquer' }).click();
  await page.getByRole('tab', { name: /Toile/ }).click();
  await page.locator('.canvas .cv-frame.round').first().waitFor();
  assert.equal(await page.locator('.canvas .cv-frame.round').count(), 2);
  await page.screenshot({ path: OUT + '12-prezi.png' });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.canvas .cv-frame.round').count(), 0);
  await page.getByRole('tab', { name: /Frame/ }).click();

  // Import d'une page web (outil web de Claude, simulé)
  await page.getByRole('button', { name: 'Mes présentations' }).click();
  await page.getByRole('button', { name: /^Importer/ }).click();
  await page.getByRole('tab', { name: /Page web/ }).click();
  await page.getByPlaceholder('https://exemple.com/article').fill('exemple.com/article');
  await page.getByRole('button', { name: 'Lire la page' }).click();
  await page.locator('.imp-review').waitFor({ timeout: 30000 });
  assert.equal(apiBody.tools[0].type, 'web_fetch_20260209');
  assert.deepEqual(apiBody.tools[0].allowed_domains, ['exemple.com']);
  assert.ok((await page.locator('.imp-review').innerText()).includes('Article importé'));
  await page.getByRole('button', { name: 'Ouvrir tel quel' }).click();
  await page.getByLabel('Titre de la présentation').waitFor();
  assert.ok((await page.locator('.rail-item').count()) >= 3);
  await toFrame();

  // Remplir les images : photos Unsplash, illustration Claude, image OpenAI (services simulés)
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
  const tracked = [];
  const unsplashAuth = [];
  await page.route('https://api.unsplash.com/**', async (route) => {
    const u = new URL(route.request().url());
    unsplashAuth.push(route.request().headers().authorization);
    if (u.pathname.endsWith('/download')) {
      tracked.push(u.pathname);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"url":"x"}' });
    }
    const results = [1, 2, 3].map((n) => ({ id: `p${n}`, alt_description: `solar panels ${n}`, description: null, urls: { regular: `https://images.unsplash.com/photo-${n}?w=1080`, small: `https://images.unsplash.com/photo-${n}?w=400` }, links: { download_location: `https://api.unsplash.com/photos/p${n}/download` }, user: { name: `Photographe ${n}`, links: { html: `https://unsplash.com/@p${n}` } } }));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ total: 3, results }) });
  });
  await page.route('https://images.unsplash.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  let openaiBody = null;
  await page.route('https://api.openai.com/**', async (route) => {
    openaiBody = JSON.parse(route.request().postData() ?? '{}');
    assert.equal(route.request().headers().authorization, 'Bearer sk-openai-test');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ created: 1, data: [{ b64_json: PNG.toString('base64') }] }) });
  });
  const addImageBlock = async () => {
    await page.locator('.stage-tools .tool.main').click();
    await page.getByRole('dialog', { name: 'Insérer un bloc' }).getByRole('button', { name: 'Image', exact: true }).click();
    await page.getByRole('dialog', { name: 'Ajouter une image' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Ajouter une image' }).waitFor({ state: 'detached' });
  };
  const fill = async (source) => {
    await page.getByRole('button', { name: /^Images/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Remplir les images' });
    await dlg.getByRole('radio', { name: source }).click();
    await dlg.getByRole('button', { name: /Proposer des images/ }).click();
    await dlg.locator('.fill-card img').first().waitFor({ timeout: 20000 });
    return dlg;
  };
  await addImageBlock();
  assert.equal(await page.locator('.badge').innerText(), '1');
  let dlg = await fill('Photo Unsplash');
  assert.ok((await dlg.innerText()).includes('« solar panels »'));
  assert.ok((await dlg.innerText()).includes('Photo : Photographe 1'));
  await dlg.getByRole('button', { name: /Autre/ }).click();
  assert.ok((await dlg.innerText()).includes('Photo : Photographe 2'));
  await page.screenshot({ path: OUT + '11-fill-images.png' });
  await dlg.getByRole('button', { name: /Appliquer \(1\)/ }).click();
  await page.locator('.stage .bk-image img[src^="https://images.unsplash.com/photo-2"]').waitFor();
  assert.equal(await page.locator('.stage .fv-credit').first().innerText(), 'Photo : Photographe 2, Unsplash');
  await page.waitForTimeout(300);
  assert.deepEqual(tracked, ['/photos/p2/download']);
  assert.ok(unsplashAuth.every((a) => a === 'Client-ID cle-unsplash'));
  assert.equal(await page.locator('.badge').count(), 0);

  await addImageBlock();
  dlg = await fill('Illustration Claude');
  await dlg.getByRole('button', { name: /Appliquer \(1\)/ }).click();
  const svgSrc = await page.locator('.stage .bk-image img[src^="data:image/svg+xml"]').first().getAttribute('src');
  const svgText = Buffer.from(svgSrc.split(',')[1], 'base64').toString();
  assert.ok(svgText.includes('<circle') && !/script|onload/.test(svgText), 'SVG nettoyé attendu');

  await addImageBlock();
  dlg = await fill('Image OpenAI');
  await dlg.getByRole('button', { name: /Appliquer \(1\)/ }).click();
  await page.locator('.stage .bk-image img[src^="data:image/jpeg"]').first().waitFor();
  assert.equal(openaiBody.model, 'gpt-image-2.6-flare');
  assert.equal(openaiBody.size, '1536x1024');

  // Bibliothèque « Mes images »
  await page.locator('.stage-tools .tool.main').click();
  await page.getByRole('dialog', { name: 'Insérer un bloc' }).getByRole('button', { name: 'Image', exact: true }).click();
  const lib = page.getByRole('dialog', { name: 'Ajouter une image' });
  await lib.getByRole('tab', { name: /Mes images/ }).click();
  await lib.locator('.asset-cell img').nth(2).waitFor();
  assert.equal(await lib.locator('.asset-cell img').count(), 3);
  await page.screenshot({ path: OUT + '12-my-images.png' });
  await page.keyboard.press('Escape');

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
