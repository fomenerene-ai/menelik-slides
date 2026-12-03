import { useEffect, useState } from 'react';
import { saveDeck } from '../core/db';
import { useStore } from '../core/store';
import { blankDeck } from '../core/templates';
import { Icon } from '../ui/blocks';
import { useCommand } from './commands';
import { openDeckFile } from './files';
import { platform } from './index';
import { dismiss, toast, useToasts } from './notify';
import { RELEASES_URL } from './release';
import type { UpdateState } from './types';

export async function createBlankDeck() {
  const st = useStore.getState();
  const d = blankDeck();
  if (st.settings.footer && !d.footer) d.footer = st.settings.footer;
  await saveDeck(d);
  st.openDeck(d);
  st.go({ name: 'editor', deckId: d.id });
}

function Toasts() {
  const list = useToasts((s) => s.list);
  if (!list.length) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.tone ?? ''}`}>
          <Icon name={t.tone === 'err' ? 'CircleAlert' : 'CircleCheck'} size={18} />
          <span className="toast-text">{t.text}</span>
          {t.actions?.map((a) => (
            <button
              key={a.label}
              className="btn ghost sm"
              onClick={() => {
                a.run();
                dismiss(t.id);
              }}
            >
              {a.label}
            </button>
          ))}
          <button className="ib" onClick={() => dismiss(t.id)} aria-label="Fermer">
            <Icon name="X" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

function UpdateBar() {
  const [u, setU] = useState<UpdateState>({ status: 'idle' });
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const up = platform.updates;
    if (!up) return;
    const off = up.onChange((s) => {
      setU(s);
      setHidden(false);
      if (s.status === 'none') toast('Tu as la dernière version.', { tone: 'ok' });
      if (s.status === 'error' && s.message) toast(s.message, { tone: 'err' });
    });
    // Vérification discrète au démarrage.
    const t = setTimeout(() => up.check(false), 4000);
    return () => {
      off();
      clearTimeout(t);
    };
  }, []);
  useCommand('update:check', () => platform.updates?.check(true));
  if (hidden || !['available', 'downloading', 'ready'].includes(u.status)) return null;
  const manual = u.status === 'available' && !!u.url;
  return (
    <div className="update-bar" role="status">
      <Icon name="Sparkles" size={16} />
      {u.status === 'downloading' && <span>Téléchargement de la version {u.version} : {Math.round(u.percent ?? 0)} %</span>}
      {u.status === 'available' && <span>La version {u.version} est disponible.</span>}
      {u.status === 'ready' && <span>La version {u.version} est prête.</span>}
      {u.status === 'ready' && (
        <button className="btn primary sm" onClick={() => platform.updates?.install()}>
          Redémarrer pour l’installer
        </button>
      )}
      {manual && (
        <button className="btn primary sm" onClick={() => platform.updates?.install()}>
          Télécharger
        </button>
      )}
      {u.status === 'available' && !u.url && <span className="muted small">Téléchargement en arrière-plan…</span>}
      <a className="small" href={RELEASES_URL} target="_blank" rel="noreferrer">
        Nouveautés
      </a>
      <button className="ib" onClick={() => setHidden(true)} aria-label="Masquer">
        <Icon name="X" size={16} />
      </button>
    </div>
  );
}

/** Ce qui entoure l'application : notifications, mises à jour, menus natifs, fichiers ouverts depuis le système. */
export function NativeShell() {
  useCommand('new', () => void createBlankDeck());
  useCommand('open', () => void openDeckFile());
  useCommand('openRecent', (p) => p && void openDeckFile(p));
  useCommand('home', () => useStore.getState().go({ name: 'home' }));
  useCommand('settings', () => useStore.getState().go({ name: 'settings' }));

  useEffect(() => platform.onOpenFile?.((p) => void openDeckFile(p)), []);

  useEffect(
    () =>
      platform.onBack?.(() => {
        const st = useStore.getState();
        const r = st.route;
        if (r.name === 'home') return false;
        if (document.querySelector('.modal-bg')) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          return true;
        }
        if (r.name === 'present') st.go({ name: 'editor', deckId: r.deckId });
        else st.go({ name: 'home' });
        return true;
      }),
    [],
  );

  return (
    <>
      <UpdateBar />
      <Toasts />
    </>
  );
}
