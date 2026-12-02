import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BLOCK_LABELS, type BlockType, type Frame } from '../../core/model';
import type { Theme } from '../../core/themes';
import { FRAME_PRESETS } from '../../core/templates';
import { Icon } from '../../ui/blocks';
import { ICON_NAMES, ICON_TAGS } from '../../ui/icons';
import { ScaledFrame } from '../../ui/FrameView';
import { imageFileToDataUrl } from '../../ui/media';
import { pickFile } from '../../ui/hooks';
import { useStore } from '../../core/store';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="ib" onClick={onClose} aria-label="Fermer">
            <Icon name="X" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const BLOCK_ICONS: Record<BlockType, string> = {
  heading: 'Heading',
  text: 'Type',
  bullets: 'List',
  cards: 'LayoutGrid',
  stats: 'Hash',
  chart: 'ChartBar',
  timeline: 'Milestone',
  diagram: 'Workflow',
  quote: 'Quote',
  callout: 'MessageSquareWarning',
  image: 'Image',
  video: 'Play',
  table: 'Table',
  quiz: 'CircleHelp',
  poll: 'Vote',
  buttons: 'MousePointerClick',
  divider: 'Minus',
};

const GROUPS: { name: string; types: BlockType[] }[] = [
  { name: 'Texte', types: ['heading', 'text', 'bullets', 'quote', 'callout', 'divider'] },
  { name: 'Mise en forme', types: ['cards', 'stats', 'timeline', 'diagram', 'table'] },
  { name: 'Médias et données', types: ['image', 'video', 'chart'] },
  { name: 'Interactif', types: ['quiz', 'poll', 'buttons'] },
];

/** Menu d'insertion de bloc. */
export function InsertMenu({ onPick, onClose }: { onPick: (t: BlockType) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const match = (t: BlockType) => !q || BLOCK_LABELS[t].toLowerCase().includes(q.toLowerCase());
  return (
    <Modal title="Insérer un bloc" onClose={onClose}>
      <input className="input" autoFocus placeholder="Rechercher (titre, cartes, graphique…)" value={q} onChange={(e) => setQ(e.target.value)} />
      {GROUPS.map((g) => {
        const ts = g.types.filter(match);
        if (!ts.length) return null;
        return (
          <div key={g.name}>
            <h3 className="mini-h">{g.name}</h3>
            <div className="insert-grid">
              {ts.map((t) => (
                <button key={t} className="insert-item" onClick={() => onPick(t)}>
                  <Icon name={BLOCK_ICONS[t]} size={22} />
                  <span>{BLOCK_LABELS[t]}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </Modal>
  );
}

/** Choix d'icône avec recherche par mots-clés français. */
export function IconPicker({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return ICON_NAMES;
    return ICON_NAMES.filter((n) => n.toLowerCase().includes(s) || (ICON_TAGS[n] ?? '').toLowerCase().includes(s));
  }, [q]);
  return (
    <Modal title="Choisir une icône" onClose={onClose}>
      <input className="input" autoFocus placeholder="Rechercher : idée, argent, équipe…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="icon-grid">
        {list.map((n) => (
          <button key={n} onClick={() => onPick(n)} title={ICON_TAGS[n] ?? n} aria-label={n}>
            <Icon name={n} size={24} />
          </button>
        ))}
        {!list.length && <p className="muted">Aucune icône trouvée.</p>}
      </div>
    </Modal>
  );
}

/** Galerie de frames prêtes à l'emploi, rendues dans le thème courant. */
export function FrameGallery({ theme, onPick, onClose }: { theme: Theme; onPick: (f: Frame) => void; onClose: () => void }) {
  const items = useMemo(() => FRAME_PRESETS.map((p) => ({ p, f: p.make() })), []);
  return (
    <Modal title="Ajouter une frame" onClose={onClose} wide>
      <div className="gallery">
        {items.map(({ p, f }) => (
          <button key={p.id} className="gal-item" onClick={() => onPick(p.make())}>
            <div className="gal-thumb">
              <ScaledFrame width={200} frame={f} theme={theme} thumb />
            </div>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Image : fichier local (compressé) ou adresse web. */
export function ImageDialog({ onPick, onClose }: { onPick: (src: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const assets = useStore((s) => s.deck?.assets ?? []);
  const fromFile = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    setBusy(true);
    try {
      onPick(await imageFileToDataUrl(f));
    } catch {
      setErr('Image illisible.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Ajouter une image" onClose={onClose}>
      <button className="btn primary wide" onClick={() => void fromFile()} disabled={busy}>
        <Icon name="Upload" size={18} /> {busy ? 'Préparation…' : 'Choisir sur l’appareil'}
      </button>
      <div className="or">ou</div>
      <div className="row">
        <input className="input grow" placeholder="https://… (adresse d’une image)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn" disabled={!/^https:\/\/\S+$/.test(url.trim())} onClick={() => onPick(url.trim())}>
          Utiliser
        </button>
      </div>
      {assets.length > 0 && (
        <>
          <h3 className="mini-h">Images de la présentation ({assets.length})</h3>
          <div className="asset-grid">
            {assets.map((a) => (
              <button key={a.id} onClick={() => onPick(a.src)} title={a.label} aria-label={a.label}>
                <img src={a.src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </>
      )}
      {err && <p className="err">{err}</p>}
      <p className="muted small">Les images importées restent sur ton appareil, intégrées à la présentation.</p>
    </Modal>
  );
}
