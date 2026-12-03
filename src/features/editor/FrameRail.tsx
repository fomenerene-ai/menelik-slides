import { useEffect, useRef, useState } from 'react';
import { frameLabel, type Deck } from '../../core/model';
import { addFrame, duplicateFrame, movePath, orderedFrames, removeFrame } from '../../core/ops';
import { useStore } from '../../core/store';
import type { Theme } from '../../core/themes';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { FrameGallery } from './pickers';

const W = 164;

/** Liste des frames dans l'ordre du parcours, réordonnable par glisser-déposer. */
export function FrameRail({ deck, theme }: { deck: Deck; theme: Theme }) {
  const frameId = useStore((s) => s.frameId);
  const view = useStore((s) => s.view);
  const { update, setFrame, focusFrame } = useStore.getState();
  // Sur la toile, un clic fait voler la caméra vers la frame, un double-clic y entre.
  const pick = (id: string) => (view === 'canvas' ? focusFrame(id) : setFrame(id));
  const open = (id: string) => view === 'canvas' && focusFrame(id, true);
  const [gallery, setGallery] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const { inPath, outside } = orderedFrames(deck);

  useEffect(() => {
    ref.current?.querySelector('.rail-item.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [frameId]);

  const drop = (to: number) => {
    if (drag !== null && drag !== to) update((d) => movePath(d, drag, to));
    setDrag(null);
    setOver(null);
  };

  return (
    <nav className="rail" ref={ref} aria-label="Frames">
      <div className="rail-head">
        <b>Parcours</b>
        <span className="muted small">{inPath.length} étape{inPath.length > 1 ? 's' : ''}</span>
        <div className="grow" />
        <button className="ib" onClick={() => setGallery(true)} title="Ajouter une frame" aria-label="Ajouter une frame">
          <Icon name="Plus" size={18} />
        </button>
      </div>
      {inPath.map((f, i) => (
        <div
          key={`${f.id}-${i}`}
          className={`rail-item ${f.id === frameId ? 'on' : ''} ${over === i ? 'over' : ''} ${drag === i ? 'dragging' : ''}`}
          draggable
          onDragStart={(e) => {
            setDrag(i);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(i);
          }}
          onDragEnd={() => {
            setDrag(null);
            setOver(null);
          }}
          onDrop={() => drop(i)}
          onClick={() => pick(f.id)}
          onDoubleClick={() => open(f.id)}
          title={frameLabel(f)}
        >
          <span className="rail-n">{i + 1}</span>
          <div className="rail-body">
            <ScaledFrame width={f.shape === 'circle' ? W * 0.5625 : W} frame={f} theme={theme} thumb showInvisible />
            <span className="rail-t">{frameLabel(f) || 'Sans titre'}</span>
          </div>
          <div className="rail-actions" onClick={(e) => e.stopPropagation()}>
            <button className="ib" title="Monter" aria-label="Monter" disabled={i === 0} onClick={() => update((d) => movePath(d, i, i - 1))}>
              <Icon name="ChevronUp" size={15} />
            </button>
            <button className="ib" title="Descendre" aria-label="Descendre" disabled={i === inPath.length - 1} onClick={() => update((d) => movePath(d, i, i + 1))}>
              <Icon name="ChevronDown" size={15} />
            </button>
            <button
              className="ib"
              title="Dupliquer"
              aria-label="Dupliquer"
              onClick={() =>
                update((d) => {
                  const r = duplicateFrame(d, f.id);
                  queueMicrotask(() => setFrame(r.newId));
                  return r.deck;
                })
              }
            >
              <Icon name="Copy" size={15} />
            </button>
            <button className="ib danger" title="Supprimer" aria-label="Supprimer" disabled={deck.frames.length <= 1} onClick={() => update((d) => removeFrame(d, f.id))}>
              <Icon name="Trash2" size={15} />
            </button>
          </div>
        </div>
      ))}
      {outside.length > 0 && <div className="rail-sep">Hors parcours</div>}
      {outside.map((f) => (
        <div key={f.id} className={`rail-item off ${f.id === frameId ? 'on' : ''}`} onClick={() => pick(f.id)} onDoubleClick={() => open(f.id)} title={frameLabel(f)}>
          <span className="rail-n">·</span>
          <div className="rail-body">
            <ScaledFrame width={f.shape === 'circle' ? W * 0.5625 : W} frame={f} theme={theme} thumb showInvisible />
            <span className="rail-t">{frameLabel(f) || 'Sans titre'}</span>
          </div>
        </div>
      ))}
      {gallery && (
        <FrameGallery
          theme={theme}
          onClose={() => setGallery(false)}
          onPick={(f) => {
            setGallery(false);
            update((d) => addFrame(d, f, frameId ?? undefined));
            setFrame(f.id);
          }}
        />
      )}
    </nav>
  );
}
