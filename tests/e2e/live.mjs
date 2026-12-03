// Test live réel : présentateur et participant dans deux onglets, via le serveur PeerJS public.
// Nécessite internet. Usage : npm run build && node tests/e2e/live.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const OUT = new URL('./out/', import.meta.url).pathname;
const server = spawn('npx', ['vite', 'preview', '--port', '4176', '--strictPort'], { stdio: 'ignore' });
const URL_ = 'http://localhost:4176/';
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(URL_)).ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
let failed = false;
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await ctx.newPage();
  await host.goto(URL_);
  await host.getByRole('button', { name: /Page blanche/ }).click();
  await host.locator('.stage-tools .tool.main').click();
  await host.getByRole('dialog').getByRole('button', { name: 'Quiz live', exact: true }).click();
  await host.getByRole('button', { name: /Présenter/ }).click();
  await host.waitForTimeout(1500);
  await host.mouse.move(500, 400);
  await host.getByRole('button', { name: /Direct/ }).click();
  await host.locator('.pv-frame.cur .bk-qr img').waitFor({ timeout: 20000 });
  const src = await host.locator('.pv-frame.cur .bk-qr img').getAttribute('src');
  assert.ok(src?.startsWith('data:image/png'));
  // Récupère l'URL de participation depuis l'état de l'app
  const joinUrl = await host.evaluate(() => {
    const img = document.querySelector('.pv-frame.cur .bk-qr img');
    return img?.getAttribute('data-url') ?? null;
  });
  assert.ok(joinUrl, 'URL de participation absente');

  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await guestCtx.newPage();
  await guest.goto(joinUrl);
  await guest.getByText('Votre question ?').waitFor({ timeout: 20000 });
  await guest.getByRole('button', { name: /Réponse B/ }).click();
  await host.locator('.pv-frame.cur .bk-qr strong', { hasText: '1 réponse' }).waitFor({ timeout: 10000 });
  await host.mouse.move(520, 410);
  await host.getByRole('button', { name: 'Révéler' }).click();
  await guest.getByText('Raté').waitFor({ timeout: 10000 });
  await host.screenshot({ path: OUT + 'live-host.png' });
  await guest.screenshot({ path: OUT + 'live-guest.png' });

  // Télécommande : le téléphone pilote la présentation, mauvais jeton refusé
  await host.mouse.move(500, 420);
  await host.getByRole('button', { name: /Télécommande/ }).click();
  const qr = host.getByAltText('QR code de la télécommande');
  await qr.waitFor({ timeout: 20000 });
  const remoteUrl = await qr.getAttribute('data-url');
  assert.ok(remoteUrl?.includes('#/remote/'));
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const bad = await phoneCtx.newPage();
  await bad.goto(remoteUrl.replace(/\/[\w-]+$/, '/mauvaisjeton'));
  await bad.getByText(/Lien refusé/).waitFor({ timeout: 20000 });
  const phone = await phoneCtx.newPage();
  await phone.goto(remoteUrl);
  await phone.getByText('Maintenant').waitFor({ timeout: 20000 });
  await host.getByRole('dialog', { name: 'Télécommande' }).waitFor({ state: 'detached', timeout: 5000 });
  // Présentation d'une seule frame : la vue d'ensemble sert de témoin de navigation.
  await phone.getByRole('button', { name: /Vue d’ensemble/ }).click();
  await host.waitForFunction(() => !document.querySelector('.pv-frame.cur'), null, { timeout: 10000 });
  await phone.getByRole('button', { name: 'Suivant' }).click();
  await host.locator('.pv-frame.cur').waitFor({ timeout: 10000 });
  await phone.getByRole('button', { name: /Écran noir/ }).click();
  await host.locator('.blackout').waitFor({ timeout: 10000 });
  await phone.getByRole('button', { name: /Rallumer/ }).waitFor();
  await phone.screenshot({ path: OUT + 'live-remote.png' });
  console.log('REMOTE OK');
  console.log('LIVE OK');
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
