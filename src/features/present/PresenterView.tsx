// Console du présentateur : frame en cours, suivante, notes, chrono, plan.
import { useState, type ReactNode } from 'react';
import { frameBox, frameLabel, type Frame } from '../../core/model';
import type { Theme } from '../../core/themes';
import { buildSteps } from '../../core/build';
import { fmtMs } from '../../core/rehearsal';
import { Icon, type LiveView } from '../../ui/blocks';
import { FrameView, ScaledFrame, useFitScale } from '../../ui/FrameView';
import type { Cmd } from './sync';

interface Props {
  theme: Theme;
  logo?: string | undefined;
  footer?: string | undefined;
  path: Frame[];
  current: Frame;
  i: number;
  step: number;
  detour: boolean;
  live?: LiveView | undefined;
  elapsed: number;
  running: boolean;
  onPause: () => void;
  onReset: () => void;
  pace: string;
  late: boolean;
  frameTime: number;
  planned?: number | undefined;
  audience: boolean;
  onOpenAudience: () => void;
  onCmd: (c: Cmd) => void;
  bar: ReactNode;
}

const NOTES_KEY = 'menelik-slides:notes-size';
function readSize(): number {
  try {
    return Number(localStorage.getItem(NOTES_KEY)) || 24;
  } catch {
    return 24;
  }
}

function Fit({ frame, theme, logo, footer, page, step, live }: { frame: Frame; theme: Theme; logo?: string | undefined; footer?: string | undefined; page?: number | undefined; step?: number | undefined; live?: LiveView | undefined }) {
  const box = frameBox(frame);
  const { ref, k } = useFitScale(box.w, box.h);
  return (
    <div className="pc-fit" ref={ref}>
      <div className={`pc-frame ${frame.shape === 'circle' ? 'round' : ''}`} style={{ width: box.w * k, height: box.h * k }}>
        <div style={{ width: box.w, height: box.h, transform: `scale(${k})`, transformOrigin: '0 0' }}>
          <FrameView frame={frame} theme={theme} logo={logo} footer={footer} page={page} step={step} live={live} />
        </div>
      </div>
    </div>
  );
}

export function PresenterView(p: Props) {
  const [size, setSize] = useState(readSize);
  const steps = buildSteps(p.current);
  const page = p.path.indexOf(p.current);
  const nextIsStep = p.step < steps;
  const nextFrame = nextIsStep ? p.current : p.path[p.i + 1];
  const nextStep = nextIsStep ? p.step + 1 : nextFrame?.build ? 0 : undefined;
  const zoom = (d: number) => {
    const v = Math.min(48, Math.max(14, size + d));
    setSize(v);
    try {
      localStorage.setItem(NOTES_KEY, String(v));
    } catch {
      // stockage indisponible
    }
  };
  const clock = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="console">
      <section className="pc-main">
        <div className="pc-label">
          {p.detour ? 'Détour' : `Frame ${p.i + 1} / ${p.path.length}`}
          {steps > 0 && `, étape ${p.step} / ${steps}`}
        </div>
        <Fit frame={p.current} theme={p.theme} logo={p.logo} footer={p.footer} page={page >= 0 ? page + 1 : undefined} step={p.step} live={p.live} />
        <div className="pc-notes" style={{ fontSize: size }}>
          {p.current.notes || <span className="muted">Pas de notes pour cette frame.</span>}
        </div>
      </section>
      <aside className="pc-side">
        <div className="pc-card">
          <div className="pc-label">{nextIsStep ? 'Étape suivante' : 'Ensuite'}</div>
          {nextFrame ? (
            <ScaledFrame width={340} frame={nextFrame} theme={p.theme} logo={p.logo} footer={p.footer} step={nextStep} thumb />
          ) : (
            <div className="pc-end">Fin de la présentation</div>
          )}
          {nextFrame && !nextIsStep && <div className="pc-next-t">{frameLabel(nextFrame)}</div>}
        </div>
        <div className="pc-card pc-timer">
          <div className="pc-time">{fmtMs(p.elapsed)}</div>
          <div className="pc-sub">
            Sur cette frame {fmtMs(p.frameTime)}
            {p.planned !== undefined && ` (prévu ${fmtMs(p.planned)})`}
          </div>
          {p.pace && <div className={`pc-pace ${p.late ? 'late' : ''}`}>{p.pace}</div>}
          <div className="row">
            <span className="pc-clock">
              <Icon name="Clock" size={15} /> {clock}
            </span>
            <div className="grow" />
            <button className="pb" onClick={p.onPause} title={p.running ? 'Pause' : 'Reprendre'} aria-label={p.running ? 'Pause du chrono' : 'Reprendre le chrono'}>
              <Icon name={p.running ? 'Pause' : 'Play'} size={18} />
            </button>
            <button className="pb" onClick={p.onReset} title="Remettre à zéro" aria-label="Remettre le chrono à zéro">
              <Icon name="RotateCcw" size={18} />
            </button>
          </div>
        </div>
        <div className="pc-card">
          <div className="row">
            <span className="pc-label grow">Notes</span>
            <button className="pb" onClick={() => zoom(-2)} aria-label="Texte plus petit">
              <Icon name="Minus" size={16} />
            </button>
            <button className="pb" onClick={() => zoom(2)} aria-label="Texte plus grand">
              <Icon name="Plus" size={16} />
            </button>
          </div>
          {!p.audience && (
            <button className="btn primary" onClick={p.onOpenAudience}>
              <Icon name="MonitorUp" size={18} /> Ouvrir l’écran du public
            </button>
          )}
          {p.audience && <span className="muted small">Écran du public connecté.</span>}
        </div>
        <ol className="pc-plan">
          {p.path.map((f, i) => (
            <li key={f.id}>
              <button className={i === p.i && !p.detour ? 'on' : i < p.i ? 'done' : ''} onClick={() => p.onCmd({ c: 'go', i })}>
                <span>{i + 1}</span> {frameLabel(f)}
              </button>
            </li>
          ))}
        </ol>
      </aside>
      <div className="pc-bar">{p.bar}</div>
    </div>
  );
}
