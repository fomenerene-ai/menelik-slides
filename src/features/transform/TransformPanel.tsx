// Transformation IA avec aperçu avant, après. Utilisé à l'import et dans l'éditeur.
import { useEffect, useRef, useState } from 'react';
import type { Deck, Frame } from '../../core/model';
import { useStore } from '../../core/store';
import { TRANSFORMS, transformDeck, type TransformKind, type TransformResult } from '../../ai/transform';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { useLogo, useTheme } from '../../ui/hooks';

function Thumb({ f, deck, w = 200 }: { f: Frame; deck: Deck; w?: number }) {
  const theme = useTheme(deck.themeId);
  const logo = useLogo(deck.themeId);
  return (
    <div className="tf-thumb" style={{ background: theme.canvas.bg, width: w, height: (w * 9) / 16 }}>
      <ScaledFrame width={f.shape === 'circle' ? (w * 9) / 16 : w} frame={f} theme={theme} logo={logo} thumb />
    </div>
  );
}

/** Aperçu : paires avant, après (même frame) ou deux bandes (nouvelle suite). */
export function TransformPreview({ before, after, pairs, deckBefore, deckAfter }: { before: Frame[]; after: Frame[]; pairs: boolean; deckBefore: Deck; deckAfter: Deck }) {
  const byId = new Map(before.map((f) => [f.id, f]));
  if (pairs) {
    return (
      <div className="tf-pairs">
        {after.map((a) => {
          const b = byId.get(a.id);
          return (
            <div className="tf-pair" key={a.id}>
              {b ? <Thumb f={b} deck={deckBefore} /> : <div className="tf-new">Nouvelle frame</div>}
              <Icon name="ArrowRight" size={18} />
              <Thumb f={a} deck={deckAfter} />
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className="tf-strips">
      <h3 className="mini-h">Avant ({before.length})</h3>
      <div className="tf-strip">
        {before.map((f) => (
          <Thumb key={f.id} f={f} deck={deckBefore} w={150} />
        ))}
      </div>
      <h3 className="mini-h">Après ({after.length})</h3>
      <div className="tf-strip">
        {after.map((f) => (
          <Thumb key={f.id} f={f} deck={deckAfter} w={150} />
        ))}
      </div>
    </div>
  );
}

interface Props {
  deck: Deck;
  /** Frames choisies dans l'éditeur (portée « sélection »). */
  selection?: string[];
  selectionLabel?: string;
  onApply: (deck: Deck) => void;
  onCancel: () => void;
  cancelLabel?: string;
}

export function TransformPanel({ deck, selection = [], selectionLabel = 'Sélection', onApply, onCancel, cancelLabel = 'Annuler' }: Props) {
  const settings = useStore((s) => s.settings);
  const { go } = useStore.getState();
  const [kind, setKind] = useState<TransformKind>('restyle');
  const [scope, setScope] = useState<'all' | 'sel'>(selection.length ? 'sel' : 'all');
  const [instruction, setInstruction] = useState('');
  const [quiz, setQuiz] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<TransformResult | null>(null);
  const [err, setErr] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const def = TRANSFORMS.find((t) => t.id === kind);
  const whole = !!def?.whole || !selection.length;

  const run = async () => {
    setErr('');
    setResult(null);
    setProgress({ done: 0, total: 1 });
    abort.current = new AbortController();
    try {
      const r = await transformDeck(
        settings,
        deck,
        { kind, frameIds: whole || scope === 'all' ? [] : selection, instruction, quiz },
        (done, total) => setProgress({ done, total }),
        abort.current.signal,
      );
      setResult(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Transformation impossible.');
    } finally {
      setProgress(null);
    }
  };

  if (result) {
    return (
      <div className="tf">
        <p className="tf-sum">
          <Icon name="WandSparkles" size={18} /> {result.summary} Vérifie l’aperçu avant d’appliquer.
        </p>
        <TransformPreview before={result.before} after={result.after} pairs={result.pairs} deckBefore={deck} deckAfter={result.deck} />
        <div className="row end">
          <button className="btn ghost" onClick={() => setResult(null)}>
            Essayer autre chose
          </button>
          <button className="btn primary" onClick={() => onApply(result.deck)}>
            <Icon name="Check" size={18} /> Appliquer
          </button>
        </div>
      </div>
    );
  }

  if (progress) {
    const pct = Math.round((progress.done / Math.max(1, progress.total)) * 100);
    return (
      <div className="tf">
        <p>
          <b>{def?.label}</b> en cours… {progress.total > 1 ? `${progress.done} sur ${progress.total}` : 'Claude réfléchit à la meilleure forme.'}
        </p>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <div className="row end">
          <button className="btn ghost" onClick={() => abort.current?.abort()}>
            Arrêter
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="tf">
      <div className="tf-kinds" role="radiogroup" aria-label="Transformation">
        {TRANSFORMS.map((t) => (
          <button key={t.id} role="radio" aria-checked={kind === t.id} className={`tf-kind ${kind === t.id ? 'on' : ''}`} onClick={() => setKind(t.id)}>
            <Icon name={t.icon} size={22} />
            <b>{t.label}</b>
            <span>{t.text}</span>
          </button>
        ))}
      </div>
      {!whole && (
        <div className="seg" role="radiogroup" aria-label="Portée">
          <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')} aria-pressed={scope === 'all'}>
            Toute la présentation
          </button>
          <button className={scope === 'sel' ? 'on' : ''} onClick={() => setScope('sel')} aria-pressed={scope === 'sel'}>
            {selectionLabel}
          </button>
        </div>
      )}
      {kind === 'enrich' && (
        <label className="check">
          <input type="checkbox" checked={quiz} onChange={(e) => setQuiz(e.target.checked)} /> Ajouter 1 ou 2 quiz pour le public
        </label>
      )}
      <input className="input" placeholder="Consigne en plus (facultatif) : ton plus formel, pour des lycéens…" value={instruction} onChange={(e) => setInstruction(e.target.value)} />
      {err && <p className="err">{err}</p>}
      {!settings.apiKey && (
        <p className="note">
          Les transformations utilisent Claude avec ta clé API.{' '}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              go({ name: 'settings' });
            }}
          >
            Ajouter ma clé
          </a>
        </p>
      )}
      <div className="row end">
        <button className="btn ghost" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button className="btn primary" disabled={!settings.apiKey} onClick={() => void run()}>
          <Icon name="WandSparkles" size={18} /> Transformer
        </button>
      </div>
    </div>
  );
}
