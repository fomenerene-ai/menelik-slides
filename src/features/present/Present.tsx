import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../core/store';
import { buildSteps } from '../../core/build';
import { LiveHost, type HostSnapshot } from '../../live/host';
import type { LiveQuestion } from '../../live/protocol';
import { ScaledSlide, type LiveView } from '../../ui/SlideView';
import { useLogo, useTheme } from '../../ui/hooks';

export function Present({ start }: { start: number }) {
  const deck = useStore((s) => s.deck);
  const { go, select } = useStore.getState();
  const theme = useTheme(deck?.themeId);
  const logo = useLogo(deck?.themeId);
  const slides = useMemo(() => deck?.slides ?? [], [deck]);
  const [index, setIndex] = useState(Math.min(start, Math.max(0, slides.length - 1)));
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [history, setHistory] = useState<number[]>([]);
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [black, setBlack] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const host = useRef<LiveHost | null>(null);
  const [live, setLive] = useState<HostSnapshot | null>(null);

  const slide = slides[index];
  const steps = slide ? buildSteps(slide) : 0;
  const interactive = slides.some((s) => s.layout === 'quiz' || s.layout === 'poll');

  const goTo = useCallback(
    (i: number, opts: { atEnd?: boolean; jump?: boolean } = {}) => {
      if (i < 0 || i >= slides.length) return;
      const target = slides[i];
      setDir(i >= index ? 1 : -1);
      if (opts.jump) setHistory((h) => [...h, index]);
      setIndex(i);
      setStep(opts.atEnd && target ? buildSteps(target) : 0);
      setOverview(false);
    },
    [index, slides],
  );

  const next = useCallback(() => {
    if (black) return setBlack(false);
    if (step < steps) setStep(step + 1);
    else goTo(index + 1);
  }, [black, step, steps, goTo, index]);

  const prev = useCallback(() => {
    if (black) return setBlack(false);
    if (step > 0) setStep(step - 1);
    else goTo(index - 1, { atEnd: true });
  }, [black, step, goTo, index]);

  const back = useCallback(() => {
    const last = history[history.length - 1];
    if (last === undefined) return;
    setHistory((h) => h.slice(0, -1));
    goTo(last);
  }, [history, goTo]);

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    host.current?.stop();
    select(index);
    go({ name: 'editor', deckId: deck?.id ?? '' });
  }, [deck, go, index, select]);

  // Plein écran au démarrage (ignoré si refusé par le navigateur).
  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    return () => host.current?.stop();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
        case ' ':
        case 'Enter':
          e.preventDefault();
          next();
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
        case 'Backspace':
          e.preventDefault();
          prev();
          break;
        case 'Home':
          goTo(0);
          break;
        case 'End':
          goTo(slides.length - 1);
          break;
        case 'o':
        case 'O':
          setOverview((v) => !v);
          break;
        case 'n':
        case 'N':
          setNotes((v) => !v);
          break;
        case 'b':
        case 'B':
        case '.':
          setBlack((v) => !v);
          break;
        case 'Escape':
          if (overview) setOverview(false);
          else exit();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, goTo, slides.length, overview, exit]);

  // Barre de contrôle masquée après 3 s d'inactivité.
  const poke = useCallback(() => {
    setBarVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setBarVisible(false), 3000);
  }, []);
  useEffect(() => {
    poke();
    return () => clearTimeout(hideTimer.current);
  }, [poke]);

  // Live : diffuse la question de la slide courante.
  useEffect(() => {
    const h = host.current;
    if (!h || !slide) return;
    let q: LiveQuestion | null = null;
    if (slide.layout === 'quiz' && slide.quiz) q = { slideId: slide.id, kind: 'quiz', question: slide.quiz.question, options: slide.quiz.options };
    if (slide.layout === 'poll' && slide.poll) q = { slideId: slide.id, kind: 'poll', question: slide.poll.question, options: slide.poll.options };
    h.setQuestion(q, slide.layout === 'quiz' ? slide.quiz?.answer : undefined);
  }, [slide, live?.status]);

  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const startLive = () => {
    if (!host.current) {
      host.current = new LiveHost(deck?.title ?? '');
      host.current.subscribe(setLive);
    }
    host.current.start();
  };

  if (!deck || !slide) return null;

  const isQuestion = slide.layout === 'quiz' || slide.layout === 'poll';
  const options = (slide.layout === 'quiz' ? slide.quiz?.options : slide.poll?.options) ?? [];
  const counts = host.current && isQuestion ? host.current.tally.counts(slide.id, options.length) : [];
  const liveView: LiveView | undefined =
    isQuestion && live?.status === 'ready'
      ? { counts, total: counts.reduce((a, b) => a + b, 0), reveal: !!reveal[slide.id], qr: live.qr, joinUrl: live.url }
      : isQuestion && reveal[slide.id]
        ? { counts: [], total: 0, reveal: true }
        : undefined;
  const fx = slide.transition === 'none' ? '' : slide.transition === 'slide' ? (dir > 0 ? 'fx-slide' : 'fx-slide-back') : `fx-${slide.transition}`;

  return (
    <div
      className="present"
      onMouseMove={poke}
      onTouchStart={(e) => {
        poke();
        const t = e.touches[0];
        if (t) touch.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const s = touch.current;
        const t = e.changedTouches[0];
        touch.current = null;
        if (!s || !t) return;
        const dx = t.clientX - s.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - s.y)) {
          if (dx < 0) next();
          else prev();
        }
      }}
    >
      <div className="stage" onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, iframe, video')) next(); }}>
        <div key={index} className={fx} style={{ position: 'absolute', inset: 0 }}>
          <ScaledSlide
            slide={slide}
            theme={theme}
            index={index}
            total={slides.length}
            footer={deck.footer}
            logo={logo}
            step={step}
            live={liveView}
            onLink={(id) => {
              const i = slides.findIndex((s) => s.id === id);
              if (i >= 0) goTo(i, { jump: true });
            }}
          />
        </div>
        {black && <div style={{ position: 'absolute', inset: 0, background: '#000', zIndex: 15 }} />}
        {overview && (
          <div className="overview" onClick={(e) => e.stopPropagation()}>
            {slides.map((s, i) => (
              <div key={s.id} className={`ed-thumb ${i === index ? 'on' : ''}`} onClick={() => goTo(i, { jump: true })}>
                <span className="n">{i + 1}</span>
                <ScaledSlide slide={s} theme={theme} index={i} total={slides.length} footer={deck.footer} logo={logo} thumb />
              </div>
            ))}
          </div>
        )}
      </div>

      {notes && (
        <div className="notes-pane">
          <div style={{ opacity: 0.6, fontSize: 14, marginBottom: 6 }}>
            Slide {index + 1} / {slides.length}
            {slides[index + 1] ? ` · Suivante : ${slides[index + 1]?.title}` : ''}
          </div>
          {slide.notes || <span style={{ opacity: 0.5 }}>Pas de notes pour cette slide.</span>}
        </div>
      )}

      <div className={`present-bar ${barVisible || overview ? '' : 'hide'}`} onClick={(e) => e.stopPropagation()}>
        <button className="btn icon" onClick={prev} aria-label="Précédent">‹</button>
        <span style={{ padding: '0 6px', fontVariantNumeric: 'tabular-nums' }}>
          {index + 1}/{slides.length}
        </span>
        <button className="btn icon" onClick={next} aria-label="Suivant">›</button>
        {history.length > 0 && <button className="btn sm" onClick={back} title="Revenir à la slide d’origine du lien">↩ Retour</button>}
        <button className={`btn sm ${overview ? 'active' : ''}`} onClick={() => setOverview((v) => !v)} title="Vue d’ensemble (O)">▦</button>
        <button className={`btn sm ${notes ? 'active' : ''}`} onClick={() => setNotes((v) => !v)} title="Notes (N)">Notes</button>
        {interactive && (!live || live.status === 'off' || live.status === 'error') && (
          <button className="btn sm" onClick={startLive} title="Le public répond aux quiz et sondages par QR code">📡 Live</button>
        )}
        {live && live.status === 'starting' && <span className="live-pill">Connexion…</span>}
        {live && live.status === 'ready' && <span className="live-pill">📡 {live.participants} connecté{live.participants > 1 ? 's' : ''}</span>}
        {live?.status === 'error' && <span className="live-pill" style={{ color: '#ff9b9b' }} title={live.error}>Live indisponible</span>}
        {isQuestion && (
          <>
            <button
              className={`btn sm ${reveal[slide.id] ? 'active' : ''}`}
              onClick={() => {
                const v = !reveal[slide.id];
                setReveal((r) => ({ ...r, [slide.id]: v }));
                host.current?.setReveal(v);
              }}
            >
              {slide.layout === 'quiz' ? (reveal[slide.id] ? 'Masquer la réponse' : 'Révéler') : reveal[slide.id] ? 'Rouvrir le vote' : 'Clore le vote'}
            </button>
            {live?.status === 'ready' && (
              <button className="btn sm" onClick={() => { host.current?.resetVotes(slide.id); setReveal((r) => ({ ...r, [slide.id]: false })); }}>
                Remettre à zéro
              </button>
            )}
          </>
        )}
        <button className="btn sm" onClick={exit}>Quitter</button>
      </div>
      {live?.status === 'error' && barVisible && (
        <div style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', background: '#3a1010', color: '#fff', padding: '8px 14px', borderRadius: 10, zIndex: 11 }}>
          {live.error}
        </div>
      )}
    </div>
  );
}
