// Application de bureau (Electron) : fichiers .menelik, enregistrement auto, récents, export, clés, menus.
// Prérequis : npm run build && npm run electron:build. Sous Linux sans écran : xvfb-run node tests/e2e/desktop.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');

const root = mkdtempSync(join(tmpdir(), 'menelik-desktop-'));
const OUT = new URL('./out/', import.meta.url).pathname;
const deckFile = join(root, 'Mon exposé.menelik');
const pptxFile = join(root, 'export.pptx');

const app = await electron.launch({
  // MENELIK_EXE : tester l'application empaquetée (release/linux-unpacked/menelik-slides).
  executablePath: process.env.MENELIK_EXE ?? require('electron'),
  args: [...(process.env.MENELIK_EXE ? [] : ['.']), `--user-data-dir=${join(root, 'profile')}`, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
  env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});
const errors = [];
try {
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1400, height: 880 }).catch(() => undefined);
  await page.waitForFunction(() => document.documentElement.dataset.platform === 'desktop');
  assert.ok(page.url().startsWith('app://menelik/'), page.url());
  await page.getByRole('button', { name: /Ouvrir un fichier/ }).waitFor();

  // Menus natifs présents
  const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((i) => i.label));
  assert.deepEqual(labels?.slice(-5), ['Fichier', 'Édition', 'Affichage', 'Présentation', 'Aide']);

  // Fichier > Nouvelle présentation (commande du menu)
  const menuClick = (path) =>
    app.evaluate(({ Menu }, p) => {
      let items = Menu.getApplicationMenu()?.items ?? [];
      let it;
      for (const l of p) {
        it = items.find((i) => i.label === l);
        items = it?.submenu?.items ?? [];
      }
      if (!it) throw new Error('menu introuvable : ' + p.join(' > '));
      it.click();
    }, path);
  await menuClick(['Fichier', 'Nouvelle présentation']);
  await page.getByLabel('Titre de la présentation').waitFor();
  await page.locator('.file-chip.draft').waitFor();

  // Enregistrer sous : boîte de dialogue simulée dans le processus principal
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, deckFile.replace(/\.menelik$/, ''));
  await page.locator('.file-chip.draft').click();
  await page.locator('.file-chip:not(.draft)').waitFor();
  assert.ok(existsSync(deckFile), 'fichier .menelik écrit (extension ajoutée)');
  assert.equal(JSON.parse(readFileSync(deckFile, 'utf8')).format, 'menelik-slides/2');

  // Enregistrement automatique
  await page.getByLabel('Titre de la présentation').fill('Exposé sur le bureau');
  for (let i = 0; i < 40 && !readFileSync(deckFile, 'utf8').includes('Exposé sur le bureau'); i++) await page.waitForTimeout(250);
  assert.ok(readFileSync(deckFile, 'utf8').includes('Exposé sur le bureau'), 'enregistrement automatique');
  await page.screenshot({ path: OUT + 'desktop-editor.png' });

  // Export direct en dossier : PowerPoint via le menu
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f });
  }, pptxFile);
  await menuClick(['Fichier', 'Exporter', 'PowerPoint (.pptx)…']);
  await page.locator('.toast', { hasText: 'Exporté' }).waitFor({ timeout: 60000 });
  assert.ok(existsSync(pptxFile) && readFileSync(pptxFile).subarray(0, 2).toString() === 'PK', 'pptx écrit');
  assert.equal(await page.locator('.toast').getByRole('button', { name: 'Afficher dans le dossier' }).count(), 1);

  // Accueil : fichier récent, brouillon disparu
  await menuClick(['Fichier', 'Mes présentations']);
  await page.getByRole('heading', { name: 'Fichiers récents' }).waitFor();
  assert.equal(await page.locator('.deck-card').filter({ hasText: 'Mon exposé.menelik' }).count(), 1);
  assert.equal(await page.getByRole('heading', { name: 'Brouillons non enregistrés' }).count(), 0);
  await page.screenshot({ path: OUT + 'desktop-home.png' });

  // Sécurité : un fichier jamais choisi ne peut pas être lu par l'interface
  const other = join(root, 'secret.menelik');
  writeFileSync(other, readFileSync(deckFile));
  await app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows()[0].webContents.send('cmd', 'openRecent', p), other);
  await page.locator('.toast.err', { hasText: 'non autorisé' }).waitFor();

  // Ouvrir… (dialogue simulé) puis double-clic système (second lancement)
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, other);
  await menuClick(['Fichier', 'Ouvrir…']);
  await page.locator('.file-chip', { hasText: 'secret.menelik' }).waitFor();
  assert.equal(await page.getByLabel('Titre de la présentation').inputValue(), 'Exposé sur le bureau');

  // Clés API : hors du localStorage, dans le coffre du processus principal
  await menuClick(['Fichier', 'Réglages']);
  await page.getByLabel(/Clé API Anthropic/).fill('sk-ant-test-bureau');
  await page.getByRole('button', { name: 'Enregistrer' }).first().click();
  await page.waitForTimeout(300);
  const ls = await page.evaluate(() => localStorage.getItem('menelik-slides:settings') ?? '');
  assert.ok(!ls.includes('sk-ant-test-bureau'), 'clé absente du stockage du navigateur');
  assert.equal(await page.evaluate(() => window.menelikNative.getSecret('apiKey')), 'sk-ant-test-bureau');
  const vault = readFileSync(join(root, 'profile', 'secrets.json'), 'utf8');
  assert.ok(vault.includes('apiKey'));
  await page.screenshot({ path: OUT + 'desktop-settings.png' });

  // Liens externes : jamais ouverts dans l'application
  const before = app.windows().length;
  await page.evaluate(() => window.open('https://example.com', '_blank'));
  await page.waitForTimeout(400);
  assert.equal(app.windows().length, before);

  assert.deepEqual(errors, []);
  console.log('DESKTOP OK');
} finally {
  await app.close();
}
