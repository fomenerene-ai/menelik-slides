import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { frameBox, frameHeight, frameLabel, stripTags, type Block, type Frame } from '../../core/model';
import { useStore } from '../../core/store';
import { buildSteps } from '../../core/build';
import { LiveHost, type HostSnapshot } from '../../live/host';
import type { LiveQuestion } from '../../live/protocol';
import { FrameView, ElemView } from '../../ui/FrameView';
import { Icon, type LiveView } from '../../ui/blocks';
import { canvasPatternCss } from '../../ui/decor';
import { useLogo, useTheme } from '../../ui/hooks';
import { camFor, camForAll, camTransform, flight, type Cam } from './camera';

interface Pos {
  i: number;
  step: number;
  /** Frame visitée hors parcours (lien). */
  detour: string | null;
}

function questionOf(f: Frame | undefined): Extract<Block, { type: 'quiz' | 'poll' }> | undefined {
  return f?.blocks.find((b): b is Extract<Block, { type: 'quiz' | 'poll' }> => b.type === 'quiz' || b.type === 'poll');
}

export function Present({ start }: { start: number }) {
  const deck = useStore((s) => s.deck);
  const settings = useStore((s) => s.settings);
  const { go, setFrame } = useStore.getState();
  const theme = useTheme(deck?.themeId);
  const logo = useLogo(deck?.themeId);

  const path = useMemo(() => (deck ? deck.path.map((id) => deck.frames.find((f) => f.id === id)).filter((f): f is Frame => !!f) : []), [deck]);
  const [pos, setPos] = useState<Pos>({ i: Math.min(Math.max(0, start), Math.max(0, path.length - 1)), step: 0, detour: null });
  const [history, setHistory] = useState<Pos[]>([]);
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [black, setBlack] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const cam = useRef<Cam | null>(null);
  const anim = useRef<number>(0);

  const host = useRef<LiveHost | null>(null);
  const [live, setLive] = useState<HostSnapshot | null>(null);
  const [reveal, setReveal] = useState<Record<string, boolean>>({});

  const current: Frame | undefined = pos.detour ? deck?.frames.find((f) => f.id === pos.detour) : path[pos.i];
  const steps = current ? buildSteps(current) : 0;
  const q = questionOf(current);
  const interactive = useMemo(() => !!deck?.frames.some((f) => questionOf(f)), [deck]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const apply = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [notes]);

  const applyCam = (c: Cam) => {
    cam.current = c;
    if (worldRef.current) worldRef.current.style.transform = camTransform(c, size.w, size.h);
  };

  // Déplacement de caméra vers la cible (frame courante ou vue d'ensemble).
  useLayoutEffect(() => {
    if (!deck) return;
    const target = overview ? camForAll(deck.frames, size.w, size.h) : current ? camFor(current, size.w, size.h) : null;
    if (!target) return;
    cancelAnimationFrame(anim.current);
    const from = cam.current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const tr = current?.transition ?? 'auto';
    if (!from || reduce || (!overview && (tr === 'none' || tr === 'fade'))) {
      if (from && !overview && tr === 'fade') {
        setFading(true);
        setTimeout(() => setFading(false), 480);
      }
      applyCam(target);
      return;
    }
    const fl = flight(from, target, size.w, size.h);
    const dur = tr === 'slide' && !overview ? Math.min(700, fl.duration) : fl.duration;
    const t0 = performance.now();
    const world = worldRef.current;
    world?.classList.add('moving');
    const tick = (now: number) => {
      const t = (now - t0) / dur;
      applyCam(fl.at(t));
      if (t < 1) anim.current = requestAnimationFrame(tick);
      else world?.classList.remove('moving');
    };
    anim.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(anim.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.x, current?.y, current?.w, current?.rot, overview, size.w, size.h]);

  const goTo = useCallback(
    (i: number, opts: { atEnd?: boolean; jump?: boolean } = {}) => {
      if (i < 0 || i >= path.length) return;
      const target = path[i];
      if (opts.jump) setHistory((h) => [...h, pos]);
      setPos({ i, step: opts.atEnd && target ? buildSteps(target) : 0, detour: null });
      setOverview(false);
    },
    [path, pos],
  );

  const next = useCallback(() => {
    if (black) return setBlack(false);
    if (overview) return setOverview(false);
    if (pos.step < steps) return setPos({ ...pos, step: pos.step + 1 });
    if (pos.detour) {
      const back = history[history.length - 1];
      if (back) {
        setHistory((h) => h.slice(0, -1));
        return setPos({ ...back, step: 0, detour: null, i: back.i + 1 < path.length ? back.i + 1 : back.i });
      }
    }
    goTo(pos.i + 1);
  }, [black, overview, pos, steps, history, path.length, goTo]);

  const prev = useCallback(() => {
    if (black) return setBlack(false);
    if (pos.step > 0) return setPos({ ...pos, step: pos.step - 1 });
    goTo(pos.i - 1, { atEnd: true });
  }, [black, pos, goTo]);

  const back = useCallback(() => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setPos(last);
  }, [history]);

  const link = useCallback(
    (id: string) => {
      const i = path.findIndex((f) => f.id === id);
      setHistory((h) => [...h, pos]);
      setOverview(false);
      if (i >= 0) setPos({ i, step: 0, detour: null });
      else setPos({ ...pos, step: 0, detour: id });
    },
    [path, pos],
  );

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    host.current?.stop();
    if (current) setFrame(current.id);
    go({ name: 'editor', deckId: deck?.id ?? '' });
  }, [deck, go, current, setFrame]);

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
          e.preventDefault();
          prev();
          break;
        case 'Backspace':
          e.preventDefault();
          if (history.length) back();
          else prev();
          break;
        case 'Home':
          goTo(0);
          break;
        case 'End':
          goTo(path.length - 1);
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
  }, [next, prev, back, goTo, path.length, overview, exit, history.length]);

  const poke = useCallback(() => {
    setBarVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setBarVisible(false), 3000);
  }, []);
  useEffect(() => {
    poke();
    return () => clearTimeout(hideTimer.current);
  }, [poke]);

  // Direct : diffuse la question (quiz ou sondage) de la frame courante.
  useEffect(() => {
    const h = host.current;
    if (!h) return;
    let lq: LiveQuestion | null = null;
    if (q?.type === 'quiz') lq = { slideId: q.id, kind: 'quiz', question: stripTags(q.quiz.question), options: q.quiz.options };
    if (q?.type === 'poll') lq = { slideId: q.id, kind: 'poll', question: stripTags(q.poll.question), options: q.poll.options };
    h.setQuestion(lq, q?.type === 'quiz' ? q.quiz.answer : undefined);
  }, [q, live?.status]);

  const startLive = () => {
    if (!host.current) {
      host.current = new LiveHost(deck?.title ?? '');
      host.current.subscribe(setLive);
    }
    host.current.start();
  };

  if (!deck) return null;
  if (!path.length)
    return (
      <div className="present empty">
        <p>Le parcours est vide. Ajoute des frames au parcours dans l’éditeur.</p>
        <button className="btn" onClick={exit}>
          Retour
        </button>
      </div>
    );

  const options = q ? (q.type === 'quiz' ? q.quiz.options : q.poll.options) : [];
  const counts = host.current && q ? host.current.tally.counts(q.id, options.length) : [];
  const liveView: LiveView | undefined =
    q && live?.status === 'ready'
      ? { counts, total: counts.reduce((a, b) => a + b, 0), reveal: !!reveal[q.id], qr: live.qr, joinUrl: live.url }
      : q && reveal[q.id]
        ? { counts: [], total: 0, reveal: true }
        : undefined;
  const nextFrame = path[pos.i + 1];
  const footer = deck.footer ?? settings.footer;
  const ordered = [...deck.frames].sort((a, b) => b.w - a.w);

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
      <div
        className="stage"
        ref={stageRef}
        style={{ background: theme.canvas.bg }}
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest('button, a, iframe, video, [data-link]')) return;
          if (overview) {
            const el = t.closest('[data-pframe]');
            const id = el?.getAttribute('data-pframe');
            if (id) {
              const i = path.findIndex((f) => f.id === id);
              if (i >= 0) goTo(i, { jump: true });
              else link(id);
            }
            return;
          }
          next();
        }}
      >
        <div className="canvas-pattern" style={{ background: canvasPatternCss(theme.canvas.pattern, theme.canvas.ink), opacity: 0.6 }} />
        <div className="world present-world" ref={worldRef}>
          {ordered.map((f) => {
            const b = frameBox(f);
            const isCur = f.id === current?.id && !overview;
            return (
              <div
                key={f.id}
                className={`pv-frame ${f.shape === 'circle' ? 'round' : ''} ${isCur ? 'cur' : ''}`}
                data-pframe={f.id}
                style={{ left: f.x, top: f.y, width: f.w, height: frameHeight(f), transform: f.rot ? `rotate(${f.rot}deg)` : undefined }}
              >
                <div style={{ width: b.w, height: b.h, transform: `scale(${f.w / b.w})`, transformOrigin: '0 0' }}>
                  <FrameView
                    frame={f}
                    theme={theme}
                    footer={footer}
                    page={path.indexOf(f) >= 0 ? path.indexOf(f) + 1 : undefined}
                    logo={logo}
                    step={isCur ? pos.step : undefined}
                    thumb={!isCur}
                    live={isCur ? liveView : undefined}
                    onLink={isCur ? link : undefined}
                  />
                </div>
              </div>
            );
          })}
          {deck.canvas.elements.map((e) => (
            <ElemView key={e.id} e={e} c={theme.colors} theme={theme} onLink={link} />
          ))}
        </div>
        {(black || fading) && <div className={`blackout ${fading ? 'fade' : ''}`} />}
      </div>

      {notes && current && (
        <div className="notes-pane">
          <div className="notes-meta">
            {pos.detour ? 'Détour' : `Étape ${pos.i + 1} / ${path.length}`}
            {nextFrame ? ` · Suivante : ${frameLabel(nextFrame)}` : ''}
          </div>
          {current.notes || <span style={{ opacity: 0.5 }}>Pas de notes pour cette frame.</span>}
        </div>
      )}

      <div className={`present-bar ${barVisible || overview ? '' : 'hide'}`} onClick={(e) => e.stopPropagation()}>
        <button className="pb" onClick={prev} aria-label="Précédent">
          <Icon name="ChevronLeft" size={22} />
        </button>
        <span className="pb-n">
          {pos.i + 1}/{path.length}
        </span>
        <button className="pb" onClick={next} aria-label="Suivant">
          <Icon name="ChevronRight" size={22} />
        </button>
        {history.length > 0 && (
          <button className="pb txt" onClick={back} title="Revenir là où tu étais">
            <Icon name="Undo2" size={18} /> Retour
          </button>
        )}
        <button className={`pb ${overview ? 'on' : ''}`} onClick={() => setOverview((v) => !v)} title="Vue d’ensemble (O)" aria-label="Vue d’ensemble">
          <Icon name="Map" size={19} />
        </button>
        <button className={`pb ${notes ? 'on' : ''}`} onClick={() => setNotes((v) => !v)} title="Notes (N)" aria-label="Notes">
          <Icon name="NotebookPen" size={19} />
        </button>
        {interactive && (!live || live.status === 'off' || live.status === 'error') && (
          <button className="pb txt" onClick={startLive} title="Le public répond aux quiz et sondages par QR code">
            <Icon name="Radio" size={18} /> Direct
          </button>
        )}
        {live?.status === 'starting' && <span className="live-pill">Connexion…</span>}
        {live?.status === 'ready' && (
          <span className="live-pill">
            <Icon name="Radio" size={15} /> {live.participants} connecté{live.participants > 1 ? 's' : ''}
          </span>
        )}
        {live?.status === 'error' && (
          <span className="live-pill" style={{ color: '#ff9b9b' }} title={live.error}>
            Direct indisponible
          </span>
        )}
        {q && (
          <>
            <button
              className={`pb txt ${reveal[q.id] ? 'on' : ''}`}
              onClick={() => {
                const v = !reveal[q.id];
                setReveal((r) => ({ ...r, [q.id]: v }));
                host.current?.setReveal(v);
              }}
            >
              {q.type === 'quiz' ? (reveal[q.id] ? 'Masquer la réponse' : 'Révéler') : reveal[q.id] ? 'Rouvrir le vote' : 'Clore le vote'}
            </button>
            {live?.status === 'ready' && (
              <button
                className="pb txt"
                onClick={() => {
                  host.current?.resetVotes(q.id);
                  setReveal((r) => ({ ...r, [q.id]: false }));
                }}
              >
                Remettre à zéro
              </button>
            )}
          </>
        )}
        <button className="pb txt" onClick={exit}>
          <Icon name="X" size={18} /> Quitter
        </button>
      </div>
      {live?.status === 'error' && barVisible && <div className="live-err">{live.error}</div>}
    </div>
  );
}
