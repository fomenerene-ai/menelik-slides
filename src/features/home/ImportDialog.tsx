// Import : fichier (PowerPoint, Word, PDF, Markdown, texte), page web ou texte collé.
// D'abord une version fidèle sans IA, puis une transformation IA facultative avec aperçu.
import { useRef, useState } from 'react';
import type { Deck } from '../../core/model';
import { useStore } from '../../core/store';
import { deckFromJson } from '../../core/io';
import { docToDeck, type Doc } from '../../import/doc';
import { IMPORT_ACCEPT, IMPORT_LABEL, kindOf, readFile } from '../../import';
import { parsePlainText } from '../../import/markdown';
import { Modal } from '../editor/pickers';
import { ThemePicker } from '../wizard/Wizard';
import { TransformPanel } from '../transform/TransformPanel';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { pickFile, useLogo, useTheme } from '../../ui/hooks';

type Tab = 'file' | 'url' | 'text';

function Strip({ deck }: { deck: Deck }) {
  const theme = useTheme(deck.themeId);
  const logo = useLogo(deck.themeId);
  const frames = deck.path
    .map((id) => deck.frames.find((f) => f.id === id))
    .filter((f) => !!f && f.shape !== 'invisible')
    .slice(0, 12);
  return (
    <div className="tf-strip">
      {frames.map((f) => (
        <div key={f!.id} className="tf-thumb" style={{ background: theme.canvas.bg, width: 150, height: 84 }}>
          <ScaledFrame width={f!.shape === 'circle' ? 84 : 150} frame={f!} theme={theme} logo={logo} thumb />
        </div>
      ))}
    </div>
  );
}

export function ImportDialog({ onOpen, onSaved, onClose }: { onOpen: (d: Deck) => void; onSaved: (d: Deck) => void; onClose: () => void }) {
  const hasKey = useStore((s) => !!s.settings.apiKey);
  const settings = useStore((s) => s.settings);
  const [tab, setTab] = useState<Tab>('file');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [doc, setDoc] = useState<Doc | null>(null);
  const [themeId, setThemeId] = useState('aurore');
  const [deck, setDeck] = useState<Deck | null>(null);
  const [stage, setStage] = useState<'source' | 'review' | 'theme' | 'transform'>('source');
  const [over, setOver] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const accept = (d: Doc) => {
    const next = docToDeck(d, themeId);
    if (next.frames.length === 0) throw new Error('Rien à importer : le contenu est vide.');
    setDoc(d);
    setDeck(next);
    setStage('review');
  };

  const run = async (label: string, fn: () => Promise<void>) => {
    setErr('');
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Import impossible.');
    } finally {
      setBusy('');
    }
  };

  const fromFile = (f: File) =>
    run(`Lecture de ${f.name}…`, async () => {
      const kind = kindOf(f.name);
      if (kind === 'json') {
        onSaved(deckFromJson(await f.text()));
        return;
      }
      accept(await readFile(f, (done, total) => setBusy(`Lecture du PDF : page ${done} sur ${total}…`)));
    });

  const fromUrl = () =>
    run('Claude lit la page…', async () => {
      abort.current = new AbortController();
      const { importUrl } = await import('../../import/url');
      accept(await importUrl(settings, url, abort.current.signal));
    });

  const changeTheme = (id: string) => {
    setThemeId(id);
    if (deck) setDeck({ ...deck, themeId: id });
  };

  const title = stage === 'transform' ? 'Transformer avec l’IA' : stage === 'theme' ? 'Choisir le thème' : 'Importer';

  return (
    <Modal title={title} onClose={onClose} wide>
      {stage === 'source' && (
        <>
          <div className="seg imp-tabs" role="tablist">
            {(
              [
                ['file', 'FileUp', 'Fichier'],
                ['url', 'Globe', 'Page web'],
                ['text', 'ClipboardPaste', 'Texte'],
              ] as const
            ).map(([id, icon, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                <Icon name={icon} size={17} /> {label}
              </button>
            ))}
          </div>
          {tab === 'file' && (
            <div
              className={`drop ${over ? 'over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files[0];
                if (f) void fromFile(f);
              }}
            >
              <Icon name="FileUp" size={34} />
              <b>Dépose un fichier ici</b>
              <span className="muted small">{IMPORT_LABEL}</span>
              <button
                className="btn primary"
                disabled={!!busy}
                onClick={async () => {
                  const f = await pickFile(IMPORT_ACCEPT);
                  if (f) void fromFile(f);
                }}
              >
                Choisir un fichier
              </button>
              <span className="muted small">Lu sur ton appareil, sans IA : textes, images, notes et ordre sont conservés.</span>
            </div>
          )}
          {tab === 'url' && (
            <div className="imp-pane">
              <div className="row">
                <input className="input grow" inputMode="url" placeholder="https://exemple.com/article" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && url.trim() && hasKey && void fromUrl()} />
                <button className="btn primary" disabled={!url.trim() || !hasKey || !!busy} onClick={() => void fromUrl()}>
                  Lire la page
                </button>
              </div>
              <p className="muted small">Claude lit la page avec son outil web (ta clé API) et en reprend fidèlement le contenu : titres, paragraphes, listes, tableaux, images.</p>
              {!hasKey && <p className="note">Ajoute ta clé API Anthropic dans les Réglages pour importer une page web.</p>}
            </div>
          )}
          {tab === 'text' && (
            <div className="imp-pane">
              <textarea className="input" rows={10} placeholder="Colle ici un plan, des notes, un article ou du Markdown. Les lignes courtes isolées deviennent des titres." value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row end">
                <button className="btn primary" disabled={!text.trim() || !!busy} onClick={() => void run('Mise en page…', async () => accept(parsePlainText(text, 'Texte importé')))}>
                  Mettre en frames
                </button>
              </div>
            </div>
          )}
          {busy && (
            <p className="banner" role="status">
              {busy}
              {abort.current && busy.startsWith('Claude') && (
                <button className="btn ghost" onClick={() => abort.current?.abort()}>
                  Arrêter
                </button>
              )}
            </p>
          )}
          {err && <p className="err">{err}</p>}
        </>
      )}

      {stage === 'review' && deck && doc && (
        <div className="imp-review">
          <p>
            <b>{deck.title}</b> : {deck.path.filter((id) => deck.frames.find((f) => f.id === id)?.shape !== 'invisible').length} frames
            {deck.assets?.length ? `, ${deck.assets.length} image${deck.assets.length > 1 ? 's' : ''} dans la bibliothèque` : ''}.
          </p>
          <Strip deck={deck} />
          {doc.warnings.length > 0 && (
            <ul className="imp-warn">
              {doc.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          <div className="row">
            <button className="btn ghost" onClick={() => setStage('theme')}>
              <Icon name="Palette" size={18} /> Thème
            </button>
            <button className="btn ghost" onClick={() => setStage('source')}>
              Autre source
            </button>
            <div className="grow" />
            <button className="btn" onClick={() => setStage('transform')} title={hasKey ? undefined : 'Clé API requise'}>
              <Icon name="WandSparkles" size={18} /> Transformer avec l’IA
            </button>
            <button className="btn primary" onClick={() => onOpen(deck)}>
              <Icon name="Check" size={18} /> Ouvrir tel quel
            </button>
          </div>
        </div>
      )}

      {stage === 'theme' && (
        <>
          <ThemePicker value={themeId} onChange={changeTheme} />
          <div className="row end" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={() => setStage('review')}>
              Valider
            </button>
          </div>
        </>
      )}

      {stage === 'transform' && deck && <TransformPanel deck={deck} onApply={onOpen} onCancel={() => setStage('review')} cancelLabel="Retour" />}
    </Modal>
  );
}
