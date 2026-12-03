import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { frameBox, frameHeight, frameLabel, stripTags, type Block, type Frame } from '../../core/model';
import { useStore, type PresentMode } from '../../core/store';
import { buildSteps } from '../../core/build';
import { saveDeck } from '../../core/db';
import { addTime, drift, fmtMs, paceLabel, plannedFor } from '../../core/rehearsal';
import { LiveHost, type HostSnapshot } from '../../live/host';
import type { LiveQuestion } from '../../live/protocol';
import { RemoteHost, type RemoteCmd, type RemoteStatus } from '../../live/remote';
import { FrameView, ElemView } from '../../ui/FrameView';
import { Icon, type LiveView } from '../../ui/blocks';
import { canvasPatternCss } from '../../ui/decor';
import { useLogo, useTheme } from '../../ui/hooks';
import { camFor, camForAll, camTransform, flight, type Cam } from './camera';
import { PresenterView } from './PresenterView';
import { RehearsalSummary } from './Rehearse';
import { isSyncMsg, openAudienceWindow, presentChannel, type Cmd, type NavState, type SyncMsg } from './sync';

interface Pos {
  i: number;
  step: number;
  /** Frame visitée hors parcours (lien). */
  detour: string | null;
}

function questionOf(f: Frame | undefined): Extract<Block, { type: 'quiz' | 'poll' }> | undefined {
  return f?.blocks.find((b): b is Extract<Block, { type: 'quiz' | 'poll' }> => b.type === 'quiz' || b.type === 'poll');
}

/** Chrono avec pause (la référence est mise à jour tout de suite, pour les lectures dans la même action). */
function useClock() {
  type C = { base: number; pausedAt: number | null };
  const [clock, setClock] = useState<C>(() => ({ base: Date.now(), pausedAt: null }));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const ref = useRef(clock);
  const set = useCallback((fn: (c: C) => C) => {
    ref.current = fn(ref.current);
    setClock(ref.current);
  }, []);
  const read = useCallback(() => (ref.current.pausedAt ?? Date.now()) - ref.current.base, []);
  return {
    elapsed: Math.max(0, (clock.pausedAt ?? Math.max(now, Date.now() - 999)) - clock.base),
    running: clock.pausedAt === null,
    read,
    toggle: () => set((c) => (c.pausedAt !== null ? { base: c.base + (Date.now() - c.pausedAt), pausedAt: null } : { ...c, pausedAt: Date.now() })),
    pause: () => set((c) => (c.pausedAt !== null ? c : { ...c, pausedAt: Date.now() })),
    reset: () => set((c) => ({ base: Date.now(), pausedAt: c.pausedAt !== null ? Date.now() : null })),
    restart: () => set(() => ({ base: Date.now(), pausedAt: null })),
  };
}

export function Present({ start, mode: initialMode = 'normal' }: { start: number; mode?: PresentMode | undefined }) {
  const deck = useStore((s) => s.deck);
  const settings = useStore((s) => s.settings);
  const { go, setFrame, update } = useStore.getState();
  const theme = useTheme(deck?.themeId);
  const logo = useLogo(deck?.themeId);
  const [mode, setMode] = useState<PresentMode>(initialMode);
  const follower = mode === 'audience';

  const path = useMemo(() => (deck ? deck.path.map((id) => deck.frames.find((f) => f.id === id)).filter((f): f is Frame => !!f) : []), [deck]);
  const [pos, setPos] = useState<Pos>({ i: Math.min(Math.max(0, start), Math.max(0, path.length - 1)), step: 0, detour: null });
  const [history, setHistory] = useState<Pos[]>([]);
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [black, setBlack] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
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
  const [remoteLive, setRemoteLive] = useState<LiveView | undefined>();

  // Deuxième écran
  const chan = useRef<BroadcastChannel | null>(null);
  const [audience, setAudience] = useState(false);
  const [ended, setEnded] = useState(false);
  const [popupErr, setPopupErr] = useState('');

  // Télécommande
  const remote = useRef<RemoteHost | null>(null);
  const [remoteSt, setRemoteSt] = useState<RemoteStatus | null>(null);
  const [remotePanel, setRemotePanel] = useState(false);

  // Chrono et répétition
  const clock = useClock();
  const [perFrame, setPerFrame] = useState<Record<string, number>>({});
  const enter = useRef<{ id: string; at: number } | null>(null);
  const [summary, setSummary] = useState(false);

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
  }, [notes, mode]);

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
  }, [current?.id, current?.x, current?.y, current?.w, current?.rot, overview, size.w, size.h, mode]);

  // Temps passé par frame (répétition, console).
  const leaveFrame = useCallback(() => {
    const e = enter.current;
    if (!e) return;
    const t = clock.read();
    setPerFrame((p) => addTime(p, e.id, t - e.at));
    enter.current = { id: e.id, at: t };
  }, [clock]);
  useEffect(() => {
    if (follower || !current) return;
    leaveFrame();
    enter.current = { id: current.id, at: clock.read() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, follower]);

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

  const finishRehearsal = useCallback(() => {
    leaveFrame();
    clock.pause();
    setSummary(true);
  }, [leaveFrame, clock]);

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
    if (pos.i >= path.length - 1 && mode === 'rehearse') return finishRehearsal();
    goTo(pos.i + 1);
  }, [black, overview, pos, steps, history, path.length, goTo, mode, finishRehearsal]);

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

  const post = (m: SyncMsg) => chan.current?.postMessage(m);

  const stopAll = useCallback(() => {
    host.current?.stop();
    remote.current?.stop();
    chan.current?.postMessage({ t: 'bye', from: follower ? 'audience' : 'console' } satisfies SyncMsg);
  }, [follower]);

  const leave = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    stopAll();
    if (current) setFrame(current.id);
    go({ name: 'editor', deckId: deck?.id ?? '' });
  }, [deck, go, current, setFrame, stopAll]);

  const exit = useCallback(() => {
    if (follower) {
      stopAll();
      window.close();
      return;
    }
    if (mode === 'rehearse' && !summary && clock.read() > 5000) return finishRehearsal();
    leave();
  }, [follower, mode, summary, clock, finishRehearsal, leave, stopAll]);

  /** Exécute une commande (clavier, fenêtre public, téléphone). */
  const run = useCallback(
    (cmd: Cmd) => {
      switch (cmd.c) {
        case 'next':
          return next();
        case 'prev':
          return prev();
        case 'back':
          return history.length ? back() : prev();
        case 'home':
          return goTo(0);
        case 'end':
          return goTo(path.length - 1);
        case 'overview':
          return setOverview((v) => !v);
        case 'black':
          return setBlack((v) => !v);
        case 'go':
          return goTo(cmd.i, { jump: true });
        case 'link':
          return link(cmd.id);
      }
    },
    [next, prev, back, history.length, goTo, path.length, link],
  );
  const act = useCallback((cmd: Cmd) => (follower ? chan.current?.postMessage({ t: 'cmd', cmd } satisfies SyncMsg) : run(cmd)), [follower, run]);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    if (!follower) document.documentElement.requestFullscreen?.().catch(() => undefined);
    const fs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', fs);
    return () => {
      document.removeEventListener('fullscreenchange', fs);
      host.current?.stop();
      remote.current?.stop();
    };
  }, [follower]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (summary || (e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      const cmd: Cmd | null = (() => {
        switch (e.key) {
          case 'ArrowRight':
          case 'ArrowDown':
          case 'PageDown':
          case ' ':
          case 'Enter':
            return { c: 'next' };
          case 'ArrowLeft':
          case 'ArrowUp':
          case 'PageUp':
            return { c: 'prev' };
          case 'Backspace':
            return { c: 'back' };
          case 'Home':
            return { c: 'home' };
          case 'End':
            return { c: 'end' };
          case 'o':
          case 'O':
            return { c: 'overview' };
          case 'b':
          case 'B':
          case '.':
            return { c: 'black' };
          default:
            return null;
        }
      })();
      if (cmd) {
        e.preventDefault();
        act(cmd);
      } else if (e.key === 'n' || e.key === 'N') setNotes((v) => !v);
      else if (e.key === 'Escape') {
        if (overview) act({ c: 'overview' });
        else if (!follower) exit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, overview, exit, follower, summary]);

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

  const options = q ? (q.type === 'quiz' ? q.quiz.options : q.poll.options) : [];
  const counts = host.current && q ? host.current.tally.counts(q.id, options.length) : [];
  const localLive: LiveView | undefined =
    q && live?.status === 'ready'
      ? { counts, total: counts.reduce((a, b) => a + b, 0), reveal: !!reveal[q.id], qr: live.qr, joinUrl: live.url }
      : q && reveal[q.id]
        ? { counts: [], total: 0, reveal: true }
        : undefined;
  const liveView = follower ? remoteLive : localLive;
  const liveKey = JSON.stringify(localLive ?? null);

  // Canal entre la console et la fenêtre du public.
  useEffect(() => {
    if (!deck || (mode !== 'console' && mode !== 'audience')) return;
    const c = presentChannel(deck.id);
    if (!c) return;
    chan.current = c;
    c.onmessage = (ev: MessageEvent<unknown>) => {
      const m = ev.data;
      if (!isSyncMsg(m)) return;
      if (follower) {
        if (m.t === 'state') {
          setPos({ i: m.s.i, step: m.s.step, detour: m.s.detour });
          setOverview(m.s.overview);
          setBlack(m.s.black);
          setRemoteLive(m.s.live);
        } else if (m.t === 'bye' && m.from === 'console') {
          setEnded(true);
          window.close();
        }
      } else if (m.t === 'hello') setAudience(true);
      else if (m.t === 'bye' && m.from === 'audience') setAudience(false);
      else if (m.t === 'cmd') runRef.current(m.cmd);
    };
    if (follower) c.postMessage({ t: 'hello' } satisfies SyncMsg);
    const bye = () => c.postMessage({ t: 'bye', from: follower ? 'audience' : 'console' } satisfies SyncMsg);
    window.addEventListener('pagehide', bye);
    return () => {
      window.removeEventListener('pagehide', bye);
      c.close();
      chan.current = null;
    };
  }, [deck, mode, follower]);

  useEffect(() => {
    if (follower || !chan.current) return;
    const s: NavState = { ...pos, overview, black, live: localLive };
    post({ t: 'state', s });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, overview, black, liveKey, audience, follower, mode]);

  const openAudience = async () => {
    if (!deck) return;
    setPopupErr('');
    await saveDeck(deck);
    const w = await openAudienceWindow(deck.id, pos.i);
    if (!w) setPopupErr('Fenêtre bloquée. Autorise les fenêtres surgissantes pour ce site, puis réessaie.');
  };

  const toConsole = () => {
    setMode('console');
    void openAudience();
  };

  // Télécommande sur téléphone.
  const remoteCmd = useCallback((c: RemoteCmd) => runRef.current({ c }), []);
  const startRemote = () => {
    if (!remote.current) {
      remote.current = new RemoteHost(remoteCmd);
      remote.current.subscribe(setRemoteSt);
    }
    remote.current.start();
    setRemotePanel(true);
  };
  const nextFrame = path[pos.i + 1];
  useEffect(() => {
    const r = remote.current;
    if (!r || !deck || !current) return;
    r.update({
      t: 'snap',
      title: deck.title,
      i: pos.i,
      n: path.length,
      step: pos.step,
      steps,
      frame: frameLabel(current),
      next: nextFrame ? frameLabel(nextFrame) : '',
      notes: current.notes,
      black,
      elapsed: clock.read(),
      running: clock.running,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, black, current, steps, clock.running, remoteSt?.phones, deck?.title, path.length]);
  // Ferme le panneau dès qu'un téléphone est connecté.
  useEffect(() => {
    if (remoteSt?.phones) setRemotePanel(false);
  }, [remoteSt?.phones]);

  if (!deck) return null;
  if (ended)
    return (
      <div className="present empty">
        <p>Présentation terminée. Tu peux fermer cette fenêtre.</p>
      </div>
    );
  if (!path.length)
    return (
      <div className="present empty">
        <p>Le parcours est vide. Ajoute des frames au parcours dans l’éditeur.</p>
        <button className="btn" onClick={leave}>
          Retour
        </button>
      </div>
    );

  const footer = deck.footer ?? settings.footer;
  const ordered = [...deck.frames].sort((a, b) => b.w - a.w);
  const frameTime = current ? (perFrame[current.id] ?? 0) + (enter.current?.id === current.id ? clock.elapsed - enter.current.at : 0) : 0;
  const d = drift(deck.rehearsal, path, pos.i, clock.elapsed);
  const planned = current ? plannedFor(deck.rehearsal, path, current.id) : undefined;

  const bar = (
    <div className={`present-bar ${mode === 'console' ? 'docked' : ''} ${barVisible || overview || mode === 'console' ? '' : 'hide'}`} onClick={(e) => e.stopPropagation()}>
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
      {mode !== 'console' && (
        <button className={`pb ${notes ? 'on' : ''}`} onClick={() => setNotes((v) => !v)} title="Notes (N)" aria-label="Notes">
          <Icon name="NotebookPen" size={19} />
        </button>
      )}
      <button className={`pb ${black ? 'on' : ''}`} onClick={() => setBlack((v) => !v)} title="Écran noir (B)" aria-label="Écran noir">
        <Icon name="Moon" size={18} />
      </button>
      {mode === 'normal' && (
        <button className="pb txt" onClick={toConsole} title="Notes et chrono sur ton écran, présentation sur le projecteur">
          <Icon name="MonitorUp" size={18} /> Présentateur
        </button>
      )}
      <button className={`pb txt ${remoteSt?.phones ? 'on' : ''}`} onClick={startRemote} title="Piloter avec ton téléphone">
        <Icon name="Smartphone" size={18} /> {remoteSt?.phones ? 'Téléphone connecté' : 'Télécommande'}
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
      {mode === 'rehearse' && (
        <button className="pb txt" onClick={finishRehearsal}>
          Terminer
        </button>
      )}
      <button className="pb txt" onClick={exit}>
        <Icon name="X" size={18} /> Quitter
      </button>
    </div>
  );

  const overlays = (
    <>
      {remotePanel && remoteSt && (
        <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && setRemotePanel(false)} onClick={(e) => e.stopPropagation()}>
          <div className="modal remote-panel" role="dialog" aria-modal aria-label="Télécommande">
            <div className="modal-head">
              <h2>Télécommande</h2>
              <button className="ib" onClick={() => setRemotePanel(false)} aria-label="Fermer">
                <Icon name="X" size={18} />
              </button>
            </div>
            {remoteSt.status === 'starting' && <p className="muted">Préparation du lien…</p>}
            {remoteSt.status === 'error' && <p className="err">{remoteSt.error}</p>}
            {remoteSt.status === 'ready' && remoteSt.qr && (
              <>
                <p>Scanne ce code avec ton téléphone. Il affichera tes notes, le chrono et deux grands boutons.</p>
                <img className="remote-qr" src={remoteSt.qr} alt="QR code de la télécommande" data-url={remoteSt.url} />
                <p className="muted small">Ce lien contient une clé secrète : ne le montre pas au public.</p>
              </>
            )}
          </div>
        </div>
      )}
      {summary && (
        <RehearsalSummary
          path={path}
          perFrame={perFrame}
          prev={deck.rehearsal}
          onSave={(r) => {
            update((dk) => ({ ...dk, rehearsal: r }));
            setSummary(false);
            leave();
          }}
          onRestart={() => {
            setSummary(false);
            setPerFrame({});
            clock.restart();
            enter.current = path[0] ? { id: path[0].id, at: 0 } : null;
            setHistory([]);
            setPos({ i: 0, step: 0, detour: null });
          }}
          onQuit={() => {
            setSummary(false);
            leave();
          }}
        />
      )}
      {popupErr && <div className="live-err">{popupErr}</div>}
    </>
  );

  if (mode === 'console' && current)
    return (
      <div className="present console-wrap">
        <PresenterView
          theme={theme}
          logo={logo}
          footer={footer}
          path={path}
          current={current}
          i={pos.i}
          step={pos.step}
          detour={!!pos.detour}
          live={localLive}
          elapsed={clock.elapsed}
          running={clock.running}
          onPause={clock.toggle}
          onReset={clock.reset}
          pace={paceLabel(d)}
          late={(d ?? 0) > 15000}
          frameTime={frameTime}
          planned={planned}
          audience={audience}
          onOpenAudience={() => void openAudience()}
          onCmd={run}
          bar={bar}
        />
        {overlays}
      </div>
    );

  return (
    <div
      className={`present ${follower ? 'follower' : ''}`}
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
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - s.y)) act({ c: dx < 0 ? 'next' : 'prev' });
      }}
    >
      <div
        className="stage"
        ref={stageRef}
        style={{ background: theme.canvas.bg }}
        onClick={(e) => {
          if (follower && !document.fullscreenElement) {
            void document.documentElement.requestFullscreen?.().catch(() => undefined);
            return;
          }
          const t = e.target as HTMLElement;
          if (t.closest('button, a, iframe, video, [data-link]')) return;
          if (overview) {
            const el = t.closest('[data-pframe]');
            const id = el?.getAttribute('data-pframe');
            if (id) {
              const i = path.findIndex((f) => f.id === id);
              act(i >= 0 ? { c: 'go', i } : { c: 'link', id });
            }
            return;
          }
          act({ c: 'next' });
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
                    onLink={isCur ? (id) => act({ c: 'link', id }) : undefined}
                  />
                </div>
              </div>
            );
          })}
          {deck.canvas.elements.map((e) => (
            <ElemView key={e.id} e={e} c={theme.colors} theme={theme} onLink={(id) => act({ c: 'link', id })} />
          ))}
        </div>
        {(black || fading) && <div className={`blackout ${fading ? 'fade' : ''}`} />}
        {follower && !fullscreen && <div className="fs-hint">Clique pour passer en plein écran</div>}
        {mode === 'rehearse' && (
          <div className="rh-pill" onClick={(e) => e.stopPropagation()}>
            <span>Répétition</span>
            <b>{fmtMs(clock.elapsed)}</b>
            <span>frame {fmtMs(frameTime)}</span>
            {planned !== undefined && <span>prévu {fmtMs(planned)}</span>}
            {d !== undefined && <span className={(d ?? 0) > 15000 ? 'late' : ''}>{paceLabel(d)}</span>}
          </div>
        )}
      </div>

      {notes && current && !follower && (
        <div className="notes-pane">
          <div className="notes-meta">
            {pos.detour ? 'Détour' : `Étape ${pos.i + 1} / ${path.length}`}
            {nextFrame ? ` · Suivante : ${frameLabel(nextFrame)}` : ''}
          </div>
          {current.notes || <span style={{ opacity: 0.5 }}>Pas de notes pour cette frame.</span>}
        </div>
      )}

      {!follower && bar}
      {live?.status === 'error' && barVisible && <div className="live-err">{live.error}</div>}
      {overlays}
    </div>
  );
}
