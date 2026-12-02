import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { blankSlide, LAYOUTS, LAYOUT_LABELS, TRANSITIONS, type Layout, type Slide, type ThemeId } from '../../core/model';
import { slideOps, useStore } from '../../core/store';
import { getTheme, THEME_IDS } from '../../core/themes';
import { deckToJson } from '../../core/io';
import { download, exportPptx, fileName } from '../../export/pptx';
import { QUICK_ACTIONS, rewriteSlide } from '../../ai/generate';
import { ScaledSlide, SlideView } from '../../ui/SlideView';
import { useLogo, useTheme } from '../../ui/hooks';
import { ContentPanel } from './ContentPanel';

const TRANSITION_LABELS = { none: 'Aucune', fade: 'Fondu', slide: 'Glissement', zoom: 'Zoom' } as const;

export function changeLayout(s: Slide, layout: Layout): Slide {
  const b = blankSlide(layout);
  return { ...b, ...s, layout, id: s.id, title: s.title || b.title };
}

export function Editor() {
  const deck = useStore((s) => s.deck);
  const selected = useStore((s) => s.selected);
  const settings = useStore((s) => s.settings);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { update, updateSlide, select, undo, redo, go } = useStore.getState();
  const theme = useTheme(deck?.themeId);
  const logo = useLogo(deck?.themeId);
  const [tab, setTab] = useState<'content' | 'style' | 'ai'>('content');
  const [addOpen, setAddOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [instruction, setInstruction] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  useEffect(() => {
    listRef.current?.querySelector('.ed-thumb.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 300);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  if (!deck) {
    go({ name: 'home' });
    return null;
  }
  const slide = deck.slides[selected];
  const patch = (p: Partial<Slide>, coalesce?: boolean) => updateSlide(selected, p, { coalesce: !!coalesce });
  const setSlides = (fn: (s: Slide[]) => Slide[]) => update((d) => ({ ...d, slides: fn(d.slides) }));

  const add = (layout: Layout) => {
    setSlides((s) => slideOps.insert(s, selected + 1, blankSlide(layout)));
    select(selected + 1);
    setAddOpen(false);
    setTab('content');
  };

  const doExport = async () => {
    setExporting(true);
    try {
      const blob = await exportPptx(deck, getTheme(deck.themeId, settings.brand), {
        logo,
        joinHint: 'Réponses en direct : lance le mode présentation de Menelik Slides.',
      });
      download(blob, fileName(deck.title, 'pptx'));
    } catch (e) {
      alert('Export impossible : ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setExporting(false);
    }
  };

  const runAi = async (instr: string) => {
    if (!slide || !instr.trim()) return;
    setAiBusy(true);
    setAiError('');
    try {
      const next = await rewriteSlide(settings, deck.title, slide, instr);
      patch(next);
      setInstruction('');
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'Échec.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="editor">
      <header className="top">
        <button className="btn ghost" onClick={() => go({ name: 'home' })} aria-label="Retour à l’accueil">←</button>
        <input
          className="input grow"
          style={{ fontWeight: 700, minWidth: 0 }}
          value={deck.title}
          aria-label="Titre de la présentation"
          onChange={(e) => update((d) => ({ ...d, title: e.target.value }), { coalesce: true })}
        />
        <button className="btn icon ghost" onClick={undo} disabled={!canUndo} title="Annuler" aria-label="Annuler">↶</button>
        <button className="btn icon ghost hide-narrow" onClick={redo} disabled={!canRedo} title="Rétablir" aria-label="Rétablir">↷</button>
        <button className="btn" onClick={doExport} disabled={exporting}>{exporting ? 'Export…' : '⤓ PowerPoint'}</button>
        <button className="btn" onClick={() => setPrinting(true)} title="Exporter en PDF via l’impression">PDF</button>
        <button className="btn ghost hide-narrow" title="Sauvegarde .json" onClick={() => download(new Blob([deckToJson(deck)], { type: 'application/json' }), fileName(deck.title, 'json'))}>JSON</button>
        <button className="btn primary" onClick={() => go({ name: 'present', deckId: deck.id, start: selected })}>▶ Présenter</button>
      </header>

      <div className="ed-main">
        <div className="ed-list" ref={listRef}>
          {deck.slides.map((s, i) => (
            <div key={s.id} className={`ed-thumb ${i === selected ? 'on' : ''}`} onClick={() => select(i)} role="button" aria-label={`Slide ${i + 1}`}>
              <span className="n">{i + 1}</span>
              <ScaledSlide slide={s} theme={theme} index={i} total={deck.slides.length} footer={deck.footer} logo={logo} thumb />
            </div>
          ))}
        </div>

        <div className="ed-stage">
          <div className="ed-canvas">
            {slide && <ScaledSlide slide={slide} theme={theme} index={selected} total={deck.slides.length} footer={deck.footer} logo={logo} />}
          </div>
          <div className="ed-tools">
            <button className="btn sm primary" onClick={() => setAddOpen(true)}>+ Slide</button>
            <button className="btn sm" onClick={() => { setSlides((s) => slideOps.duplicate(s, selected)); select(selected + 1); }}>Dupliquer</button>
            <button className="btn sm" disabled={selected === 0} onClick={() => { setSlides((s) => slideOps.move(s, selected, selected - 1)); select(selected - 1); }}>↑ Monter</button>
            <button className="btn sm" disabled={selected >= deck.slides.length - 1} onClick={() => { setSlides((s) => slideOps.move(s, selected, selected + 1)); select(selected + 1); }}>↓ Descendre</button>
            <span className="grow" />
            <button className="btn sm danger" disabled={deck.slides.length <= 1} onClick={() => setSlides((s) => slideOps.remove(s, selected))}>Supprimer</button>
          </div>
        </div>

        <aside className="ed-panel">
          <div className="tabs" role="tablist">
            {(['content', 'style', 'ai'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'content' ? 'Contenu' : t === 'style' ? 'Style' : '✨ IA'}
              </button>
            ))}
          </div>

          {slide && tab === 'content' && <ContentPanel key={slide.id} slide={slide} deck={deck} patch={patch} />}

          {slide && tab === 'style' && (
            <>
              <h3 style={{ marginTop: 0 }}>Mise en page</h3>
              <div className="layout-grid">
                {LAYOUTS.map((l) => (
                  <button key={l} className={`btn sm ${slide.layout === l ? 'active' : ''}`} onClick={() => patch(changeLayout(slide, l))}>
                    {LAYOUT_LABELS[l]}
                  </button>
                ))}
              </div>
              <h3>Transition</h3>
              <div className="seg">
                {TRANSITIONS.map((t) => (
                  <button key={t} className={slide.transition === t ? 'on' : ''} onClick={() => patch({ transition: t })}>
                    {TRANSITION_LABELS[t]}
                  </button>
                ))}
              </div>
              <button className="btn sm" style={{ marginTop: 8 }} onClick={() => update((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, transition: slide.transition })) }))}>
                Appliquer à toutes les slides
              </button>
              <h3>Animation</h3>
              <label className="row" style={{ minHeight: 44 }}>
                <input type="checkbox" checked={slide.build} onChange={(e) => patch({ build: e.target.checked })} style={{ width: 22, height: 22 }} />
                <span>Dévoiler les éléments un par un</span>
              </label>
              <p className="muted small">Puces, chiffres clés et étapes apparaissent à chaque clic, en présentation comme dans PowerPoint (puces).</p>

              <h3>Thème de la présentation</h3>
              <select className="input" value={deck.themeId} onChange={(e) => update((d) => ({ ...d, themeId: e.target.value as ThemeId }))}>
                {THEME_IDS.map((id) => (
                  <option key={id} value={id}>{getTheme(id, settings.brand).name}</option>
                ))}
              </select>
              <label className="field" style={{ marginTop: 14 }}>
                <span>Pied de page (auteur, établissement…)</span>
                <input value={deck.footer ?? ''} onChange={(e) => update((d) => ({ ...d, footer: e.target.value }), { coalesce: true })} />
              </label>
            </>
          )}

          {slide && tab === 'ai' && (
            <>
              {!settings.apiKey && <p className="err">Ajoute ta clé API dans les Réglages.</p>}
              <p className="muted small" style={{ marginTop: 0 }}>Retravaille la slide sélectionnée. Annulable avec ↶.</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {QUICK_ACTIONS.map((a) => (
                  <button key={a} className="btn sm" style={{ justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'left', padding: '8px 12px' }} disabled={aiBusy || !settings.apiKey} onClick={() => runAi(a)}>
                    {a}
                  </button>
                ))}
              </div>
              <label className="field" style={{ marginTop: 14 }}>
                <span>Consigne libre</span>
                <textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="Ex. : ajoute un exemple concret tiré du secteur bancaire" />
              </label>
              <button className="btn primary" style={{ width: '100%' }} disabled={aiBusy || !instruction.trim() || !settings.apiKey} onClick={() => runAi(instruction)}>
                {aiBusy ? 'L’IA travaille…' : 'Appliquer'}
              </button>
              {aiError && <p className="err">{aiError}</p>}
            </>
          )}
        </aside>
      </div>

      {addOpen && (
        <div className="modal-bg" onClick={() => setAddOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Ajouter une slide">
            <h2>Ajouter une slide</h2>
            <div className="theme-pick">
              {LAYOUTS.map((l) => (
                <button key={l} onClick={() => add(l)} aria-label={LAYOUT_LABELS[l]}>
                  <div className="thumb" aria-hidden="true">
                    <ScaledSlide slide={blankSlide(l)} theme={theme} index={0} total={1} thumb />
                  </div>
                  <span>{LAYOUT_LABELS[l]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {printing &&
        createPortal(
          <div className="print-root">
            {deck.slides.map((s, i) => (
              <div className="print-page" key={s.id}>
                <SlideView slide={s} theme={theme} index={i} total={deck.slides.length} footer={deck.footer} logo={logo} thumb />
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
