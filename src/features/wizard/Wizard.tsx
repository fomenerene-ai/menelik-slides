import { useRef, useState } from 'react';
import { generateDeck, type Brief } from '../../ai/generate';
import { saveDeck } from '../../core/db';
import { blankSlide, newDeck, type ThemeId } from '../../core/model';
import { useStore } from '../../core/store';
import { THEME_IDS, getTheme } from '../../core/themes';
import { ScaledSlide } from '../../ui/SlideView';
import { pickFile } from '../../ui/hooks';

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function ThemePicker({ value, onChange }: { value: ThemeId; onChange: (t: ThemeId) => void }) {
  const brand = useStore((s) => s.settings.brand);
  const sample = { ...blankSlide('title'), title: 'Aperçu du thème', subtitle: 'Sous-titre' };
  return (
    <div className="theme-pick">
      {THEME_IDS.map((id) => {
        const t = getTheme(id, brand);
        return (
          <button key={id} type="button" className={id === value ? 'on' : ''} onClick={() => onChange(id)} aria-pressed={id === value}>
            <div className="thumb" aria-hidden="true">
              <ScaledSlide slide={sample} theme={t} index={0} total={1} logo={id === 'brand' ? brand.logo : undefined} thumb />
            </div>
            <span>{t.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Wizard() {
  const settings = useStore((s) => s.settings);
  const { go, openDeck } = useStore.getState();
  const [brief, setBrief] = useState<Brief>({
    topic: '',
    material: '',
    kind: 'academic',
    audience: '',
    goal: '',
    slideCount: 12,
    language: 'fr',
    tone: 'pédagogique',
    interactive: true,
  });
  const [themeId, setThemeId] = useState<ThemeId>('academic');
  const [busy, setBusy] = useState(false);
  const [chars, setChars] = useState(0);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const set = (p: Partial<Brief>) => setBrief((b) => ({ ...b, ...p }));

  const run = async () => {
    setError('');
    if (!brief.topic.trim()) return setError('Indique au moins le sujet.');
    setBusy(true);
    setChars(0);
    abort.current = new AbortController();
    try {
      const res = await generateDeck(settings, brief, setChars, abort.current.signal);
      const deck = newDeck(res.title, themeId, res.slides);
      if (settings.footer) deck.footer = settings.footer;
      await saveDeck(deck);
      openDeck(deck);
      go({ name: 'editor', deckId: deck.id });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Échec de la génération.');
    } finally {
      setBusy(false);
    }
  };

  // ~700 caractères de JSON par slide : estimation pour la barre de progression.
  const pct = Math.min(97, Math.round((chars / (brief.slideCount * 700)) * 100));

  return (
    <>
      <header className="top">
        <button className="btn ghost" onClick={() => go({ name: 'home' })} disabled={busy}>
          ← Retour
        </button>
        <h1 className="grow">Générer une présentation</h1>
      </header>
      <main className="page" style={{ maxWidth: 820 }}>
        {!settings.apiKey && (
          <p className="err">
            Aucune clé API. Ajoute-la dans{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); go({ name: 'settings' }); }}>les Réglages</a>.
          </p>
        )}
        <div className="card">
          <label className="field">
            <span>Sujet *</span>
            <input value={brief.topic} onChange={(e) => set({ topic: e.target.value })} placeholder="Ex. : Impact de l’IA générative sur les PME africaines" />
          </label>
          <div className="field">
            <span>Contexte</span>
            <Seg value={brief.kind} onChange={(kind) => set({ kind, tone: kind === 'academic' ? 'pédagogique' : 'persuasif' })} options={[['academic', 'Académique'], ['professional', 'Professionnel']]} />
          </div>
          <div className="row">
            <label className="field grow">
              <span>Public</span>
              <input value={brief.audience} onChange={(e) => set({ audience: e.target.value })} placeholder="Jury de master, comité de direction…" />
            </label>
            <label className="field grow">
              <span>Objectif</span>
              <input value={brief.goal} onChange={(e) => set({ goal: e.target.value })} placeholder="Convaincre, informer, obtenir un budget…" />
            </label>
          </div>
          <label className="field">
            <span>Tes notes, plan ou extraits (facultatif, mais fortement conseillé)</span>
            <textarea rows={8} value={brief.material} onChange={(e) => set({ material: e.target.value })} placeholder="Colle ici ton plan, tes résultats, tes chiffres. L’IA s’appuie dessus en priorité et n’invente pas de données." />
          </label>
          <button
            className="btn sm"
            type="button"
            onClick={async () => {
              const f = await pickFile('.txt,.md,.csv,text/plain,text/markdown');
              if (f) set({ material: (brief.material ? brief.material + '\n\n' : '') + (await f.text()) });
            }}
          >
            + Ajouter un fichier texte (.txt, .md, .csv)
          </button>
          <div className="row" style={{ marginTop: 16 }}>
            <label className="field">
              <span>Nombre de slides : {brief.slideCount}</span>
              <input type="range" min={5} max={30} value={brief.slideCount} onChange={(e) => set({ slideCount: Number(e.target.value) })} />
            </label>
            <div className="field">
              <span>Langue</span>
              <Seg value={brief.language} onChange={(language) => set({ language })} options={[['fr', 'Français'], ['en', 'English']]} />
            </div>
          </div>
          <div className="field">
            <span>Ton</span>
            <Seg value={brief.tone} onChange={(tone) => set({ tone })} options={[['formel', 'Formel'], ['pédagogique', 'Pédagogique'], ['persuasif', 'Persuasif'], ['inspirant', 'Inspirant']]} />
          </div>
          <label className="row" style={{ marginBottom: 16, minHeight: 44 }}>
            <input type="checkbox" checked={brief.interactive} onChange={(e) => set({ interactive: e.target.checked })} style={{ width: 22, height: 22 }} />
            <span>Inclure des quiz et sondages pour le public</span>
          </label>
          <div className="field">
            <span>Thème</span>
            <ThemePicker value={themeId} onChange={setThemeId} />
          </div>

          {error && <p className="err">{error}</p>}
          {busy ? (
            <div style={{ marginTop: 16 }}>
              <div style={{ height: 10, background: 'var(--c-line)', borderRadius: 5, overflow: 'hidden' }}>
                <div style={{ width: `${chars ? pct : 4}%`, height: '100%', background: 'var(--c-brand)', transition: 'width .4s' }} />
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <span className="muted grow">{chars ? `Rédaction des slides… ${pct} %` : 'Réflexion sur le plan…'}</span>
                <button className="btn" onClick={() => abort.current?.abort()}>
                  Annuler
                </button>
              </div>
            </div>
          ) : (
            <button className="btn primary" style={{ marginTop: 8, width: '100%' }} onClick={run} disabled={!settings.apiKey}>
              ✨ Générer la présentation
            </button>
          )}
        </div>
      </main>
    </>
  );
}
