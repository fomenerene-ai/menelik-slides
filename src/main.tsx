import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './main-fonts';
import './ui/app.css';
import './ui/frame.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service worker : uniquement en production (fonctionnement hors ligne).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
