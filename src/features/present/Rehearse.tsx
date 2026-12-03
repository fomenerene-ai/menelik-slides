// Bilan d'une répétition : temps par frame, comparaison avec la précédente et l'objectif.
import { useState } from 'react';
import type { Frame, Rehearsal } from '../../core/model';
import { fmtMs, summarize } from '../../core/rehearsal';

interface Props {
  path: Frame[];
  perFrame: Record<string, number>;
  prev?: Rehearsal | undefined;
  onSave: (r: Rehearsal) => void;
  onRestart: () => void;
  onQuit: () => void;
}

export function RehearsalSummary({ path, perFrame, prev, onSave, onRestart, onQuit }: Props) {
  const [minutes, setMinutes] = useState(() => String(Math.round((prev?.targetMs ?? 10 * 60000) / 60000)));
  const targetMs = Math.max(0, Number(minutes.replace(',', '.')) || 0) * 60000;
  const { rows, total } = summarize(path, perFrame, prev, targetMs || undefined);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.ms, r.planned ?? 0)));
  const delta = targetMs ? total - targetMs : 0;
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Bilan de la répétition">
      <div className="modal wide rh">
        <h2>Bilan de la répétition</h2>
        <div className="rh-top">
          <div>
            <div className="rh-total">{fmtMs(total)}</div>
            <div className="muted small">
              {prev ? `Précédente : ${fmtMs(prev.totalMs)}` : 'Première répétition'}
              {targetMs > 0 && `, ${Math.abs(delta) < 15000 ? 'dans l’objectif' : delta > 0 ? `${fmtMs(delta)} au-dessus de l’objectif` : `${fmtMs(-delta)} sous l’objectif`}`}
            </div>
          </div>
          <label className="field rh-target">
            <span>Objectif (minutes)</span>
            <input inputMode="decimal" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </label>
        </div>
        <ol className="rh-rows">
          {rows.map((r, i) => (
            <li key={r.id}>
              <span className="rh-n">{i + 1}</span>
              <span className="rh-l" title={r.label}>
                {r.label}
              </span>
              <span className="rh-bar">
                <span style={{ width: `${(r.ms / max) * 100}%` }} className={r.planned !== undefined && r.ms > r.planned * 1.25 + 5000 ? 'over' : ''} />
                {r.planned !== undefined && <i style={{ left: `${(r.planned / max) * 100}%` }} title={`Prévu ${fmtMs(r.planned)}`} />}
              </span>
              <span className="rh-t">{fmtMs(r.ms)}</span>
              <span className="rh-p muted small">{r.prev !== undefined ? fmtMs(r.prev) : ''}</span>
            </li>
          ))}
        </ol>
        <p className="muted small">Le repère vertical indique le temps prévu par frame pour tenir l’objectif. La colonne grise rappelle la répétition précédente.</p>
        <div className="row end">
          <button className="btn ghost" onClick={onQuit}>
            Quitter sans enregistrer
          </button>
          <button className="btn" onClick={onRestart}>
            Recommencer
          </button>
          <button className="btn primary" onClick={() => onSave({ at: Date.now(), totalMs: total, targetMs, perFrame })}>
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}
