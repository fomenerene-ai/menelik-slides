import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './main-fonts';
import './ui/app.css';
import './ui/frame.css';
import { App } from './App';
import { attachSecretStore } from './core/settings';
import { useStore } from './core/store';
import { startAutosave } from './platform/files';
import { initPlatform, platform } from './platform/index';

async function boot() {
  const p = await initPlatform().catch(() => platform);
  if (p.secrets) {
    const settings = await attachSecretStore(p.secrets, useStore.getState().settings).catch(() => null);
    if (settings) useStore.setState({ settings });
  }
  startAutosave();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  return p;
}

const ready = boot();

// Service worker : uniquement en production et dans le navigateur (fonctionnement hors ligne).
// Les applications de bureau et Android embarquent déjà tous les fichiers.
if ('serviceWorker' in navigator && import.meta.env.PROD && !(window as { Capacitor?: unknown }).Capacitor && !window.menelikNative) {
  void ready;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
