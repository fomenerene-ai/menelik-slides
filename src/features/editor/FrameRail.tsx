import { useEffect, useRef, useState } from 'react';
import { frameLabel, type Deck } from '../../core/model';
import { addFrame, duplicateFrame, movePath, orderedFrames, removeFrame } from '../../core/ops';
import { useStore } from '../../core/store';
import type { Theme } from '../../core/themes';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { FrameGallery } from './pickers';

const W = 168;

/** Liste des frames dans l'ordre du parcours, réordonnable par glisser-déposer. */
export function FrameRail({ deck, theme }: { deck: Deck; theme: Theme }) {
  const frameId = useStore((s) => s.frameId);
  const { update, setFrame } = useStore.getState();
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
      <button className="btn primary sm wide" onClick={() => setGallery(true)}>
        <Icon name="Plus" size={16} /> Frame
      </button>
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
          onClick={() => setFrame(f.id)}
          title={frameLabel(f)}
        >
          <span className="rail-n">{i + 1}</span>
          <ScaledFrame width={f.shape === 'circle' ? W * 0.5625 : W} frame={f} theme={theme} thumb showInvisible />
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
        <div key={f.id} className={`rail-item off ${f.id === frameId ? 'on' : ''}`} onClick={() => setFrame(f.id)} title={frameLabel(f)}>
          <ScaledFrame width={f.shape === 'circle' ? W * 0.5625 : W} frame={f} theme={theme} thumb showInvisible />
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
