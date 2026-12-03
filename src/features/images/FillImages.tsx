// Remplit d'un coup les emplacements d'images vides (proposés par l'IA ou laissés vides), avec aperçu.
import { useEffect, useRef, useState } from 'react';
import { uid, type Deck } from '../../core/model';
import { applySlots, emptySlots, type Slot } from '../../images/slots';
import { addImage } from '../../core/db';
import { useStore } from '../../core/store';
import { available, claudeIllustration, openaiImage, searchQueries, SOURCE_LABELS, unsplashSearch, type ImageSource, type Picked } from '../../images/sources';
import { Icon } from '../../ui/blocks';
import { useTheme } from '../../ui/hooks';
import { Modal } from '../editor/pickers';

interface State {
  status: 'wait' | 'busy' | 'done' | 'error';
  options: Picked[];
  index: number;
  error?: string;
  keep: boolean;
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>, signal: AbortSignal): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !signal.aborted) await fn(items[next++] as T);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

export function FillImages({ deck, onClose }: { deck: Deck; onClose: () => void }) {
  const settings = useStore((s) => s.settings);
  const { update } = useStore.getState();
  const theme = useTheme(deck.themeId);
  const [slots] = useState(() => emptySlots(deck));
  const can = available(settings);
  const first = (['unsplash', 'svg', 'openai'] as ImageSource[]).find((s) => can[s]) ?? 'svg';
  const [source, setSource] = useState<ImageSource>(first);
  const [states, setStates] = useState<Record<string, State>>({});
  const [running, setRunning] = useState(false);
  const [queries, setQueries] = useState<Record<string, string>>({});
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const patch = (key: string, p: Partial<State>) => setStates((s) => ({ ...s, [key]: { status: 'wait', options: [], index: 0, keep: true, ...s[key], ...p } }));

  const fetchOne = async (s: Slot, signal: AbortSignal, q?: string) => {
    patch(s.key, { status: 'busy', error: undefined });
    try {
      if (source === 'unsplash') {
        const photos = await unsplashSearch(settings, q ?? queries[s.key] ?? s.idea, s.ratio, 1, signal);
        if (!photos.length) throw new Error('Aucune photo trouvée.');
        patch(s.key, { status: 'done', options: photos.slice(0, 8), index: 0 });
      } else {
        const p = source === 'svg' ? await claudeIllustration(settings, s.idea, theme, s.ratio, signal) : await openaiImage(settings, s.idea, s.ratio, signal);
        setStates((st) => {
          const cur = st[s.key];
          const options = [...(cur?.options ?? []), p];
          return { ...st, [s.key]: { status: 'done', options, index: options.length - 1, keep: cur?.keep ?? true } };
        });
      }
    } catch (e) {
      if (signal.aborted) return;
      patch(s.key, { status: 'error', error: e instanceof Error ? e.message : 'Erreur.' });
    }
  };

  const runAll = async () => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true);
    setStates({});
    try {
      let q = queries;
      if (source === 'unsplash') {
        const list = await searchQueries(settings, slots.map((s) => s.idea), ctl.signal);
        q = Object.fromEntries(slots.map((s, i) => [s.key, list[i] ?? s.idea]));
        setQueries(q);
      }
      await pool(slots, source === 'openai' ? 2 : 3, (s) => fetchOne(s, ctl.signal, q[s.key]), ctl.signal);
    } finally {
      setRunning(false);
    }
  };

  const another = (s: Slot) => {
    const st = states[s.key];
    if (source === 'unsplash' && st && st.options.length > 1) return patch(s.key, { index: (st.index + 1) % st.options.length });
    const ctl = abort.current && !abort.current.signal.aborted ? abort.current : new AbortController();
    abort.current = ctl;
    void fetchOne(s, ctl.signal);
  };

  const ready = slots.filter((s) => {
    const st = states[s.key];
    return st?.status === 'done' && st.keep && st.options[st.index];
  });

  const apply = () => {
    const picks = new Map<string, Picked>();
    for (const s of ready) {
      const st = states[s.key];
      const p = st?.options[st.index];
      if (!p) continue;
      picks.set(s.key, p);
      p.track?.();
      void addImage({ id: uid(), src: p.src, label: p.alt || s.idea.slice(0, 60), ...(p.credit ? { credit: p.credit } : {}) });
    }
    update((d) => applySlots(d, slots, picks));
    onClose();
  };

  return (
    <Modal title="Remplir les images" onClose={onClose} wide>
      {slots.length === 0 ? (
        <p className="muted">Aucun emplacement d’image vide dans le parcours. Ajoute un bloc image ou une mise en page avec image pour l’utiliser.</p>
      ) : (
        <div className="tf">
          <p>
            {slots.length} emplacement{slots.length > 1 ? 's' : ''} vide{slots.length > 1 ? 's' : ''}. Choisis la source, vérifie les propositions, puis applique.
          </p>
          <div className="seg" role="radiogroup" aria-label="Source">
            {(['unsplash', 'svg', 'openai'] as ImageSource[]).map((s) => (
              <button key={s} role="radio" aria-checked={source === s} className={source === s ? 'on' : ''} disabled={!can[s] || running} onClick={() => setSource(s)} title={can[s] ? '' : 'Clé manquante dans les Réglages'}>
                {SOURCE_LABELS[s]}
              </button>
            ))}
          </div>
          {source === 'openai' && <p className="muted small">Chaque image est générée et facturée par OpenAI ({slots.length} image{slots.length > 1 ? 's' : ''}).</p>}
          {!can.unsplash && !can.openai && !can.svg && <p className="note">Ajoute une clé (Anthropic, Unsplash ou OpenAI) dans les Réglages.</p>}
          <div className="fill-grid">
            {slots.map((s) => {
              const st = states[s.key];
              const p = st?.options[st.index];
              return (
                <div key={s.key} className={`fill-card ${st && !st.keep ? 'off' : ''}`}>
                  <div className={`fill-img r-${s.ratio}`}>
                    {p ? <img src={p.thumb ?? p.src} alt={p.alt} /> : st?.status === 'busy' ? <span className="spin" aria-label="En cours" /> : st?.status === 'error' ? <span className="err small">{st.error}</span> : <Icon name="Image" size={28} />}
                  </div>
                  <b className="fill-t">{s.title || 'Sans titre'}</b>
                  <span className="muted small fill-idea" title={s.idea}>
                    {queries[s.key] && source === 'unsplash' ? `« ${queries[s.key]} »` : s.idea}
                  </span>
                  {p?.credit && <span className="muted small">Photo : {p.credit.name}</span>}
                  {st && st.status !== 'wait' && st.status !== 'busy' && (
                    <div className="row">
                      <button className="btn sm ghost" onClick={() => another(s)}>
                        <Icon name="RefreshCw" size={14} /> Autre
                      </button>
                      {st.status === 'done' && (
                        <label className="check sm">
                          <input type="checkbox" checked={st.keep} onChange={(e) => patch(s.key, { keep: e.target.checked })} /> Garder
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="row end">
            {running && (
              <button className="btn ghost" onClick={() => abort.current?.abort()}>
                Arrêter
              </button>
            )}
            <button className="btn" disabled={running || !can[source]} onClick={() => void runAll()}>
              <Icon name="WandSparkles" size={18} /> {Object.keys(states).length ? 'Relancer tout' : 'Proposer des images'}
            </button>
            <button className="btn primary" disabled={!ready.length || running} onClick={apply}>
              <Icon name="Check" size={18} /> Appliquer ({ready.length})
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
