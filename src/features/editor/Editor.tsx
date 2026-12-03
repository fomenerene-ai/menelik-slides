import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { uid, type Elem } from '../../core/model';
import { mapElems, removeBlock, removeFrame } from '../../core/ops';
import { useStore } from '../../core/store';
import { deckToJson } from '../../core/io';
import { exportPptx, fileName } from '../../export/pptx';
import { saveBlob } from '../../platform/save';
import { useCommand } from '../../platform/commands';
import { saveDeckFile } from '../../platform/files';
import { platform } from '../../platform/index';
import { FrameView } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { useLogo, useTheme } from '../../ui/hooks';
import { CanvasView } from './CanvasView';
import { FrameRail } from './FrameRail';
import { Inspector } from './Inspector';
import { SlideStage } from './SlideStage';
import { IconBtn } from './fields';
import { Modal } from './pickers';
import { TransformPanel } from '../transform/TransformPanel';
import { FillImages } from '../images/FillImages';
import { emptySlots } from '../../images/slots';
import { saveDeck } from '../../core/db';
import { openAudienceWindow } from '../present/sync';

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (!!el.closest('input, textarea, select') || el.isContentEditable);
}

const PANELS_KEY = 'menelik-slides:panels';
function readPanels(): { rail: boolean; insp: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}') as { rail?: unknown; insp?: unknown };
    return { rail: v.rail !== false, insp: v.insp !== false };
  } catch {
    return { rail: true, insp: true };
  }
}

/** Fichier lié : nom, état d'enregistrement, ou bouton « Enregistrer » pour un brouillon. */
function FileChip() {
  const filePath = useStore((s) => s.filePath);
  const dirty = useStore((s) => !!s.deck && s.deck.updatedAt > s.fileSavedAt);
  if (!platform.files) return null;
  if (!filePath)
    return (
      <button className="file-chip draft" onClick={() => void saveDeckFile(true)} title={`Enregistrer dans un fichier .menelik (${platform.files.where})`}>
        <Icon name="Save" size={15} /> <span className="hide-narrow">Enregistrer</span>
      </button>
    );
  const name = filePath.split(/[\\/]/).pop() ?? filePath;
  return (
    <button className={`file-chip ${dirty ? 'dirty' : ''}`} onClick={() => platform.files?.reveal?.(filePath)} title={`${filePath}${dirty ? ' (enregistrement…)' : ' (enregistré)'}`}>
      <Icon name={dirty ? 'LoaderCircle' : 'CircleCheck'} size={14} /> <span className="hide-narrow">{name}</span>
    </button>
  );
}

/** Menus natifs : chaque commande appelle la même action que le bouton correspondant. */
function EditorCommands(p: { exportFile: (k: 'pptx' | 'html' | 'pdf') => void; print: () => void; present: (mode?: 'console' | 'rehearse') => void; togglePanel: (k: 'rail' | 'insp') => void }) {
  useCommand('save', () => void saveDeckFile(false));
  useCommand('saveAs', () => void saveDeckFile(true));
  useCommand('export:pptx', () => p.exportFile('pptx'));
  useCommand('export:pdf', () => p.exportFile('pdf'));
  useCommand('export:html', () => p.exportFile('html'));
  useCommand('print', p.print);
  useCommand('undo', () => (isTyping(document.activeElement) ? document.execCommand('undo') : useStore.getState().undo()));
  useCommand('redo', () => (isTyping(document.activeElement) ? document.execCommand('redo') : useStore.getState().redo()));
  useCommand('view:canvas', () => useStore.getState().setView('canvas'));
  useCommand('view:slide', () => {
    const st = useStore.getState();
    if (st.view === 'canvas' && st.frameId) st.focusFrame(st.frameId, true);
  });
  useCommand('panel:rail', () => p.togglePanel('rail'));
  useCommand('panel:insp', () => p.togglePanel('insp'));
  useCommand('present', () => p.present());
  useCommand('present:console', () => p.present('console'));
  useCommand('present:rehearse', () => p.present('rehearse'));
  return null;
}

export function Editor() {
  const deck = useStore((s) => s.deck);
  const frameId = useStore((s) => s.frameId);
  const view = useStore((s) => s.view);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const settings = useStore((s) => s.settings);
  const { update, undo, redo, go, setView } = useStore.getState();
  const theme = useTheme(deck?.themeId);
  const logo = useLogo(deck?.themeId);
  const [menu, setMenu] = useState(false);
  const [playMenu, setPlayMenu] = useState(false);
  const [panels, setPanels] = useState(readPanels);
  const railOpen = panels.rail;
  const inspOpen = panels.insp;
  const togglePanel = (k: 'rail' | 'insp') =>
    setPanels((p) => {
      const n = { ...p, [k]: !p[k] };
      try {
        localStorage.setItem(PANELS_KEY, JSON.stringify(n));
      } catch {
        // stockage indisponible
      }
      return n;
    });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [printing, setPrinting] = useState(false);
  const [transforming, setTransforming] = useState(false);
  const [filling, setFilling] = useState(false);
  const sel = useStore((s) => s.sel);
  const deckTitle = deck?.title;

  // Titre de la fenêtre (onglet du navigateur, barre de titre sur ordinateur).
  useEffect(() => {
    document.title = deckTitle ? `${deckTitle} · Menelik Slides` : 'Menelik Slides';
    return () => {
      document.title = 'Menelik Slides';
    };
  }, [deckTitle]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault();
        st.redo();
        return;
      }
      const sel = st.sel;
      if (e.key === 'Escape') {
        // Échap sans sélection, en vue Frame : on ressort sur la toile (zoom arrière).
        if (st.sel.kind === 'none' && st.view === 'slide' && (st.deck?.frames.length ?? 0) > 1 && !document.querySelector('.modal-bg')) return st.setView('canvas');
        return st.select({ kind: 'none' });
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (sel.kind === 'elems') st.update((d) => mapElems(d, sel.frameId, (els) => els.filter((x) => !sel.ids.includes(x.id))));
        else if (sel.kind === 'block') st.update((d) => removeBlock(d, sel.frameId, sel.blockId));
        else if (sel.kind === 'frames' && st.deck && st.deck.frames.length > sel.ids.length) st.update((d) => sel.ids.reduce((acc, id) => removeFrame(acc, id), d));
        else return;
        e.preventDefault();
        return;
      }
      if (sel.kind === 'elems' && st.deck) {
        const list = (sel.frameId ? st.deck.frames.find((f) => f.id === sel.frameId)?.elements : st.deck.canvas.elements) ?? [];
        const chosen = list.filter((x) => sel.ids.includes(x.id));
        if (mod && k === 'c') {
          st.setClipboard({ elems: structuredClone(chosen) });
          return;
        }
        if (mod && k === 'd') {
          e.preventDefault();
          const copies = chosen.map((x) => ({ ...structuredClone(x), id: uid(), x: x.x + 30, y: x.y + 30 }));
          st.update((d) => mapElems(d, sel.frameId, (els) => [...els, ...copies]));
          st.select({ kind: 'elems', frameId: sel.frameId, ids: copies.map((x) => x.id) });
          return;
        }
        const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const a = arrows[e.key];
        if (a) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          st.update((d) => mapElems(d, sel.frameId, (els) => els.map((x) => (sel.ids.includes(x.id) ? { ...x, x: x.x + a[0] * step, y: x.y + a[1] * step } : x))), { coalesce: `nudge:${sel.ids.join()}` });
          return;
        }
      }
      if (mod && k === 'v' && st.clipboard && st.deck) {
        e.preventDefault();
        const target = st.view === 'canvas' ? null : st.frameId;
        const copies: Elem[] = st.clipboard.elems.map((x) => ({ ...structuredClone(x), id: uid(), x: x.x + 24, y: x.y + 24 }));
        st.update((d) => mapElems(d, target, (els) => [...els, ...copies]));
        st.select({ kind: 'elems', frameId: target, ids: copies.map((x) => x.id) });
        return;
      }
      if (st.view === 'slide' && st.deck && (e.key === 'PageDown' || e.key === 'PageUp')) {
        const i = st.deck.path.indexOf(st.frameId ?? '');
        const next = st.deck.path[i + (e.key === 'PageDown' ? 1 : -1)];
        if (next) st.setFrame(next);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 500);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  if (!deck) return null;
  const frame = deck.frames.find((f) => f.id === frameId) ?? deck.frames[0];
  const page = frame ? deck.path.indexOf(frame.id) : -1;
  const start = Math.max(0, page);
  const holes = emptySlots(deck).length;
  const selIds = sel.kind === 'frames' && sel.ids.length ? sel.ids : frame && frame.shape !== 'invisible' ? [frame.id] : [];

  const exportFile = async (kind: 'pptx' | 'html' | 'pdf' = 'pptx') => {
    setMenu(false);
    setErr('');
    const label = { pptx: 'du fichier PowerPoint', html: 'du fichier HTML', pdf: 'du PDF' }[kind];
    setBusy(`Création ${label}…`);
    try {
      const onProgress = (n: number, total: number) => setBusy(`Création ${label}… ${n} / ${total}`);
      const blob =
        kind === 'pptx'
          ? await exportPptx(deck, theme, { logo })
          : kind === 'html'
            ? await (await import('../../export/standalone')).exportHtml(deck, theme, { logo, onProgress })
            : await (await import('../../export/standalone')).exportPdf(deck, theme, { logo, onProgress });
      void saveBlob(blob, fileName(deck.title, kind));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Export impossible.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="editor">
      <header className="top">
        <button className="logo-btn" onClick={() => go({ name: 'home' })} title="Mes présentations" aria-label="Mes présentations">
          <span className="logo-mark">M</span>
        </button>
        <input className="title-in" value={deck.title} aria-label="Titre de la présentation" onChange={(e) => update((d) => ({ ...d, title: e.target.value }), { coalesce: 'title' })} />
        <FileChip />
        <IconBtn icon="Undo2" label="Annuler (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
        <IconBtn icon="Redo2" label="Rétablir (Ctrl+Maj+Z)" onClick={redo} disabled={!canRedo} />
        <div className="grow" />
        <div className="view-switch" role="tablist" aria-label="Vue">
          <button role="tab" aria-selected={view === 'canvas'} className={view === 'canvas' ? 'on' : ''} onClick={() => view !== 'canvas' && setView('canvas')}>
            <Icon name="Map" size={17} /> <span>Toile</span>
          </button>
          <button
            role="tab"
            aria-selected={view === 'slide'}
            className={view === 'slide' ? 'on' : ''}
            onClick={() => (view === 'canvas' && frame ? useStore.getState().focusFrame(frame.id, true) : setView('slide'))}
            title={frame ? `Entrer dans la frame ${page >= 0 ? page + 1 : ''}` : undefined}
          >
            <Icon name="RectangleHorizontal" size={17} /> <span>Frame{view === 'slide' && page >= 0 ? ` ${page + 1}` : ''}</span>
          </button>
        </div>
        <div className="grow" />
        <IconBtn icon="PanelLeft" label={railOpen ? 'Masquer le parcours' : 'Afficher le parcours'} onClick={() => togglePanel('rail')} active={railOpen} />
        <IconBtn icon="PanelRight" label={inspOpen ? 'Masquer le panneau' : 'Afficher le panneau'} onClick={() => togglePanel('insp')} active={inspOpen} />
        <span className="top-sep" />
        <button className="btn ghost" onClick={() => setFilling(true)} title="Remplir les emplacements d’images vides">
          <Icon name="Images" size={18} /> <span className="hide-narrow">Images</span>
          {holes > 0 && <span className="badge">{holes}</span>}
        </button>
        <button className="btn ghost" onClick={() => setTransforming(true)} title="Transformer avec l’IA">
          <Icon name="WandSparkles" size={18} /> <span className="hide-narrow">Transformer</span>
        </button>
        <div className="menu-wrap">
          <button className="btn ghost" onClick={() => setMenu((v) => !v)} aria-expanded={menu}>
            <Icon name="Share" size={18} /> <span className="hide-narrow">Exporter</span>
          </button>
          {menu && (
            <div className="pop down" onPointerLeave={() => setMenu(false)}>
              <button className="menu-item" onClick={() => void exportFile()}>
                <Icon name="Presentation" size={18} /> PowerPoint (.pptx)
              </button>
              <button className="menu-item" onClick={() => void exportFile('pdf')}>
                <Icon name="FileText" size={18} /> PDF
              </button>
              <button className="menu-item" onClick={() => void exportFile('html')} title="Un seul fichier, lisible hors ligne dans n’importe quel navigateur">
                <Icon name="Globe" size={18} /> Fichier HTML autonome
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setMenu(false);
                  setPrinting(true);
                }}
              >
                <Icon name="Printer" size={18} /> Imprimer
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setMenu(false);
                  void saveBlob(new Blob([deckToJson(deck)], { type: 'application/json' }), fileName(deck.title, 'json'));
                }}
              >
                <Icon name="FileJson" size={18} /> Sauvegarde (.json)
              </button>
            </div>
          )}
        </div>
        <div className="menu-wrap split">
          <button className="btn primary" onClick={() => go({ name: 'present', deckId: deck.id, start })}>
            <Icon name="Play" size={18} /> <span>Présenter</span>
          </button>
          <button className="btn primary caret" onClick={() => setPlayMenu((v) => !v)} aria-expanded={playMenu} aria-label="Autres façons de présenter">
            <Icon name="ChevronDown" size={16} />
          </button>
          {playMenu && (
            <div className="pop down right" onPointerLeave={() => setPlayMenu(false)}>
              <button
                className="menu-item"
                onClick={() => {
                  setPlayMenu(false);
                  void saveDeck(deck).then(() => openAudienceWindow(deck.id, start));
                  go({ name: 'present', deckId: deck.id, start, mode: 'console' });
                }}
              >
                <Icon name="MonitorUp" size={18} /> Mode présentateur (2 écrans)
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setPlayMenu(false);
                  go({ name: 'present', deckId: deck.id, start: 0, mode: 'rehearse' });
                }}
              >
                <Icon name="Timer" size={18} /> Répéter avec chrono
              </button>
            </div>
          )}
        </div>
      </header>
      <EditorCommands
        exportFile={(k) => void exportFile(k)}
        print={() => setPrinting(true)}
        present={(mode) => {
          if (mode === 'console') void saveDeck(deck).then(() => openAudienceWindow(deck.id, start));
          go({ name: 'present', deckId: deck.id, start: mode === 'rehearse' ? 0 : start, ...(mode ? { mode } : {}) });
        }}
        togglePanel={togglePanel}
      />
      {(busy || err) && (
        <div className={`banner ${err ? 'err' : ''}`} role="status">
          {busy || err}
          {err && <IconBtn icon="X" label="Fermer" onClick={() => setErr('')} />}
        </div>
      )}
      <div className={`ed-main view-${view} ${railOpen ? '' : 'no-rail'} ${inspOpen ? '' : 'no-insp'}`}>
        <FrameRail deck={deck} theme={theme} />
        <main className={`ed-center center-${view}`} key={view}>
          {view === 'slide' && frame ? (
            <SlideStage key={frame.id} frame={frame} theme={theme} footer={deck.footer ?? settings.footer} page={page >= 0 ? page + 1 : undefined} logo={logo} />
          ) : (
            <CanvasView deck={deck} theme={theme} />
          )}
        </main>
        <Inspector deck={deck} frame={frame} theme={theme} />
      </div>
      {filling && <FillImages deck={deck} onClose={() => setFilling(false)} />}
      {transforming && (
        <Modal title="Transformer avec l’IA" onClose={() => setTransforming(false)} wide>
          <TransformPanel
            deck={deck}
            selection={selIds}
            selectionLabel={selIds.length > 1 ? `Frames sélectionnées (${selIds.length})` : 'Frame courante'}
            onCancel={() => setTransforming(false)}
            onApply={(d) => {
              update(() => d);
              const st = useStore.getState();
              if (!d.frames.some((f) => f.id === st.frameId)) st.setFrame(d.path[0] ?? d.frames[0]?.id ?? null);
              setTransforming(false);
            }}
          />
        </Modal>
      )}
      {printing &&
        createPortal(
          <div className="print-root">
            {deck.path
              .map((id) => deck.frames.find((f) => f.id === id))
              .filter((f) => !!f && f.shape !== 'invisible')
              .map((f, i) => (
                <div className="print-page" key={`${f!.id}-${i}`} style={{ background: f!.shape === 'circle' ? theme.canvas.bg : undefined }}>
                  <div style={{ display: 'grid', placeItems: 'center', width: 1280, height: 720 }}>
                    <FrameView frame={f!} theme={theme} footer={deck.footer ?? settings.footer} page={i + 1} logo={logo} />
                  </div>
                </div>
              ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
