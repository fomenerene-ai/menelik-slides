import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { frameBox, frameCenter, frameHeight, newElem, newFrame, type Deck, type Elem, type Frame } from '../../core/model';
import { addFrame, mapElems, patchElems } from '../../core/ops';
import { arrange, ARRANGEMENT_LABELS, bounds, type Arrangement } from '../../core/arrange';
import { useStore } from '../../core/store';
import type { Theme } from '../../core/themes';
import { FrameView } from '../../ui/FrameView';
import { canvasPatternCss } from '../../ui/decor';
import { Icon } from '../../ui/blocks';
import { ElemLayer } from './ElemLayer';
import { dragKey, startDrag } from './fields';
import { FrameGallery } from './pickers';

interface Cam {
  cx: number;
  cy: number;
  z: number;
}

const MIN_Z = 0.01;
const MAX_Z = 4;

// Rendu des frames inchangé pendant les mouvements de caméra (évite de recalculer chaque frame à chaque image).
const StillFrame = memo(FrameView);

/** Dernière caméra de chaque présentation, retrouvée en revenant sur la toile. */
const memory = new Map<string, Cam>();

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Caméra qui cadre une frame (fill : proportion de l'écran occupée). */
export function frameCam(f: Frame, w: number, h: number, fill = 0.9): Cam {
  const ctr = frameCenter(f);
  const z = Math.min((w * fill) / f.w, (h * fill) / frameHeight(f));
  return { cx: ctr.x, cy: ctr.y, z: Math.max(MIN_Z, Math.min(MAX_Z, z)) };
}

export function fitCam(frames: Frame[], w: number, h: number, pad = 0.86): Cam {
  if (!frames.length) return { cx: 640, cy: 360, z: 0.4 };
  const b = bounds(frames);
  const z = Math.min((w * pad) / Math.max(1, b.w), (h * pad) / Math.max(1, b.h));
  return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, z: Math.max(MIN_Z, Math.min(1, z)) };
}

/** Vue Toile : frames sur un plan infini, parcours, disposition. */
export function CanvasView({ deck, theme }: { deck: Deck; theme: Theme }) {
  const sel = useStore((s) => s.sel);
  const frameId = useStore((s) => s.frameId);
  const { update, select, setFrame, setView } = useStore.getState();
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [cam, setCam] = useState<Cam | null>(null);
  const [gallery, setGallery] = useState(false);
  const [showPath, setShowPath] = useState(true);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const camTarget = useStore((s) => s.camTarget);
  const camRef = useRef<Cam | null>(null);
  const anim = useRef(0);
  camRef.current = cam;

  /** Vol de caméra (zoom logarithmique), annulé par toute interaction. */
  const flyTo = useCallback((target: Cam, dur = 650, done?: () => void) => {
    cancelAnimationFrame(anim.current);
    const from = camRef.current;
    if (!from || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setCam(target);
      done?.();
      return;
    }
    const la = Math.log(from.z);
    const lb = Math.log(target.z);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      const e = easeInOut(t);
      setCam({ cx: from.cx + (target.cx - from.cx) * e, cy: from.cy + (target.cy - from.cy) * e, z: Math.exp(la + (lb - la) * e) });
      if (t < 1) anim.current = requestAnimationFrame(step);
      else done?.();
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  const stop = () => cancelAnimationFrame(anim.current);
  useEffect(
    () => () => {
      cancelAnimationFrame(anim.current);
      if (camRef.current) memory.set(deck.id, camRef.current);
    },
    [deck.id],
  );

  /** Zoom jusqu'à la frame, puis ouverture en vue Frame. */
  const enter = useCallback(
    (f: Frame) => {
      setFrame(f.id);
      flyTo(frameCam(f, size.w, size.h, 0.94), 520, () => setView('slide'));
    },
    [flyTo, setFrame, setView, size.w, size.h],
  );

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const apply = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => flyTo(fitCam(deck.frames, size.w, size.h)), [deck.frames, size.w, size.h, flyTo]);
  // Ouverture : caméra mémorisée, ou zoom arrière depuis la frame qu'on vient de quitter.
  useEffect(() => {
    if (cam || size.w <= 10) return;
    const saved = memory.get(deck.id) ?? fitCam(deck.frames, size.w, size.h);
    const back = useStore.getState().backFrom;
    const f = back ? deck.frames.find((x) => x.id === back) : undefined;
    if (f) {
      setCam(frameCam(f, size.w, size.h, 0.94));
      requestAnimationFrame(() => flyTo(saved, 620));
    } else setCam(saved);
  }, [cam, size.w, size.h, deck.id, deck.frames, flyTo]);

  // Demandes venues du panneau Parcours : voler vers la frame, l'ouvrir si demandé.
  const lastSeq = useRef(camTarget?.seq ?? 0);
  useEffect(() => {
    if (!camTarget || camTarget.seq === lastSeq.current || !cam) return;
    lastSeq.current = camTarget.seq;
    const f = deck.frames.find((x) => x.id === camTarget.id);
    if (!f) return;
    if (camTarget.enter) enter(f);
    else flyTo(frameCam(f, size.w, size.h, 0.62), 600);
  }, [camTarget, cam, deck.frames, enter, flyTo, size.w, size.h]);

  const c = cam ?? { cx: 640, cy: 360, z: 0.3 };
  const tx = size.w / 2 - c.cx * c.z;
  const ty = size.h / 2 - c.cy * c.z;
  const toWorld = (clientX: number, clientY: number) => {
    const r = hostRef.current?.getBoundingClientRect();
    const x = clientX - (r?.left ?? 0);
    const y = clientY - (r?.top ?? 0);
    return { x: (x - tx) / c.z, y: (y - ty) / c.z };
  };

  const zoomAt = (clientX: number, clientY: number, factor: number) => {
    stop();
    setCam((cur) => {
      const k = cur ?? c;
      const r = hostRef.current?.getBoundingClientRect();
      const sx = clientX - (r?.left ?? 0);
      const sy = clientY - (r?.top ?? 0);
      const z = Math.max(MIN_Z, Math.min(MAX_Z, k.z * factor));
      // Garde le point sous le pointeur immobile.
      const wx = (sx - size.w / 2) / k.z + k.cx;
      const wy = (sy - size.h / 2) / k.z + k.cy;
      return { z, cx: wx - (sx - size.w / 2) / z, cy: wy - (sy - size.h / 2) / z };
    });
  };

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01));
      else if (e.deltaMode === 1) zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.1));
      else {
        stop();
        setCam((k) => (k ? { ...k, cx: k.cx + e.deltaX / k.z, cy: k.cy + e.deltaY / k.z } : k));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // Pan au glisser sur le fond, pincement à deux doigts.
  const onBgDown = (e: RPointerEvent<HTMLDivElement>) => {
    stop();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) return;
    select({ kind: 'none' });
    const start = c;
    startDrag(
      e,
      (dx, dy, ev) => {
        if (pointers.current.size >= 2) return;
        pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        setCam({ ...start, cx: start.cx - dx / start.z, cy: start.cy - dy / start.z });
      },
      (_m, ev) => pointers.current.delete(ev.pointerId),
      2,
    );
  };
  const onBgMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = pointers.current;
    if (p.size !== 2 || !p.has(e.pointerId)) return;
    const [a, b] = [...p.values()];
    if (!a || !b) return;
    const d0 = Math.hypot(a.x - b.x, a.y - b.y);
    p.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a2, b2] = [...p.values()];
    if (!a2 || !b2) return;
    const d1 = Math.hypot(a2.x - b2.x, a2.y - b2.y);
    if (d0 > 0) zoomAt((a2.x + b2.x) / 2, (a2.y + b2.y) / 2, d1 / d0);
  };
  const onBgUp = (e: RPointerEvent<HTMLDivElement>) => pointers.current.delete(e.pointerId);

  const selFrames = sel.kind === 'frames' ? sel.ids : [];

  const onFrameDown = (f: Frame) => (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    let ids = selFrames;
    if (add) ids = selFrames.includes(f.id) ? selFrames.filter((x) => x !== f.id) : [...selFrames, f.id];
    else if (!selFrames.includes(f.id)) ids = [f.id];
    select({ kind: 'frames', ids });
    if (frameId !== f.id) useStore.setState({ frameId: f.id });
    const moving = deck.frames.filter((x) => ids.includes(x.id));
    const key = dragKey('fmove');
    startDrag(e, (dx, dy) => {
      update(
        (d) => ({ ...d, frames: d.frames.map((x) => { const m = moving.find((y) => y.id === x.id); return m ? { ...x, x: Math.round(m.x + dx / c.z), y: Math.round(m.y + dy / c.z) } : x; }) }),
        { coalesce: key },
      );
    });
  };

  const onResize = (f: Frame) => (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const key = dragKey('fresize');
    startDrag(e, (dx) => {
      const w = Math.max(160, Math.round(f.w + dx / c.z));
      update((d) => ({ ...d, frames: d.frames.map((x) => (x.id === f.id ? { ...x, w } : x)) }), { coalesce: key });
    });
  };

  const onRotate = (f: Frame) => (e: RPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const key = dragKey('frot');
    const ctr = frameCenter(f);
    startDrag(
      e,
      (_dx, _dy, ev) => {
        const p = toWorld(ev.clientX, ev.clientY);
        let a = (Math.atan2(p.y - ctr.y, p.x - ctr.x) * 180) / Math.PI + 90;
        if (a > 180) a -= 360;
        if (!ev.shiftKey) {
          const near = Math.round(a / 15) * 15;
          if (Math.abs(near - a) < 4) a = near;
        }
        update((d) => ({ ...d, frames: d.frames.map((x) => (x.id === f.id ? { ...x, rot: Math.round(a) } : x)) }), { coalesce: key });
      },
      undefined,
      1,
    );
  };

  const viewCenter = () => ({ x: c.cx, y: c.cy });
  const place = (f: Frame) => {
    const p = viewCenter();
    const b = frameBox(f);
    const w = f.shape === 'circle' ? 900 : f.w;
    const nf = { ...f, w, x: Math.round(p.x - w / 2), y: Math.round(p.y - (w * b.h) / b.w / 2) };
    update((d) => addFrame(d, nf, frameId ?? undefined, false));
    select({ kind: 'frames', ids: [nf.id] });
    useStore.setState({ frameId: nf.id });
  };

  const addCanvasElem = (e: Elem) => {
    const p = viewCenter();
    const s = 1 / c.z;
    const el = { ...e, w: e.w * s, h: e.h * s, x: p.x - (e.w * s) / 2, y: p.y - (e.h * s) / 2, ...(e.fontSize ? { fontSize: Math.round(e.fontSize * s) } : {}) };
    update((d) => mapElems(d, null, (els) => [...els, el]));
    select({ kind: 'elems', frameId: null, ids: [el.id] });
  };

  const doArrange = (m: Arrangement) => {
    const next = arrange(deck, m);
    update(() => next);
    flyTo(fitCam(next.frames, size.w, size.h), 800);
  };

  // Parcours : segments entre centres successifs.
  const pathPts = useMemo(
    () =>
      deck.path
        .map((id) => deck.frames.find((f) => f.id === id))
        .filter((f): f is Frame => !!f)
        .map((f) => ({ f, ...frameCenter(f) })),
    [deck.path, deck.frames],
  );

  const selElems = sel.kind === 'elems' && sel.frameId === null ? sel.ids : [];
  const ordered = useMemo(() => [...deck.frames].sort((a, b) => b.w - a.w), [deck.frames]);
  const inv = 1 / c.z;

  return (
    <div className="canvas" ref={hostRef} style={{ background: theme.canvas.bg }} onPointerDown={onBgDown} onPointerMove={onBgMove} onPointerUp={onBgUp} onPointerCancel={onBgUp}>
      <div className="canvas-pattern" style={{ background: canvasPatternCss(theme.canvas.pattern, theme.canvas.ink), backgroundPosition: `${tx}px ${ty}px`, backgroundSize: theme.canvas.pattern === 'none' ? undefined : `${46 * Math.max(0.25, Math.min(2, c.z * 2))}px ${46 * Math.max(0.25, Math.min(2, c.z * 2))}px` }} />
      <div className="world" style={{ transform: `translate(${tx}px, ${ty}px) scale(${c.z})` }}>
        {ordered.map((f) => {
          const b = frameBox(f);
          const h = frameHeight(f);
          const k = f.w / b.w;
          const on = selFrames.includes(f.id);
          const n = deck.path.indexOf(f.id);
          return (
            <div
              key={f.id}
              className={`cv-frame ${on ? 'sel' : ''} ${f.shape === 'circle' ? 'round' : ''} ${f.shape === 'invisible' ? 'inv' : ''} ${n < 0 ? 'off-path' : ''}`}
              style={{ left: f.x, top: f.y, width: f.w, height: h, transform: f.rot ? `rotate(${f.rot}deg)` : undefined, ['--inv' as string]: inv }}
              onPointerDown={onFrameDown(f)}
              onDoubleClick={() => enter(f)}
            >
              <div style={{ width: b.w, height: b.h, transform: `scale(${k})`, transformOrigin: '0 0' }}>
                <StillFrame frame={f} theme={theme} thumb showInvisible />
              </div>
              {on && selFrames.length === 1 && (
                <>
                  <div className="cv-h se" style={{ width: 16 * inv, height: 16 * inv }} onPointerDown={onResize(f)} title="Redimensionner" />
                  <div className="cv-rot" style={{ width: 18 * inv, height: 18 * inv, top: -44 * inv }} onPointerDown={onRotate(f)} title="Pivoter" />
                </>
              )}
            </div>
          );
        })}
        <div className="cv-elems">
          <ElemLayer
            elems={deck.canvas.elements}
            c={theme.colors}
            theme={theme}
            w={NaN}
            h={NaN}
            k={c.z}
            toLocal={toWorld}
            selected={selElems}
            onSelect={(ids) => select(ids.length ? { kind: 'elems', frameId: null, ids } : { kind: 'none' })}
            onPatch={(patches, key) => update((d) => patchElems(d, null, Object.keys(patches), (e) => patches[e.id] ?? {}), { coalesce: key })}
            onText={(id, html) => update((d) => patchElems(d, null, [id], () => ({ text: html })), { coalesce: `ctext:${id}` })}
          />
        </div>
        {showPath && pathPts.length > 1 && (
          <svg className="cv-path" style={{ overflow: 'visible' }} width="1" height="1">
            <polyline points={pathPts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={theme.colors.accent} strokeWidth={4 * inv} strokeDasharray={`${14 * inv} ${10 * inv}`} opacity={0.85} />
          </svg>
        )}
        {showPath &&
          pathPts.map((p, i) => (
            <button
              key={i}
              className="cv-badge"
              style={{ left: p.f.x, top: p.f.y, transform: `translate(-40%, -40%) scale(${inv})`, background: theme.colors.accent }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => useStore.getState().focusFrame(p.f.id)}
              onDoubleClick={() => enter(p.f)}
              title={`Étape ${i + 1}`}
            >
              {i + 1}
            </button>
          ))}
      </div>

      <div className="cv-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button className="tool main" onClick={() => setGallery(true)}>
          <Icon name="Plus" size={18} /> Frame
        </button>
        <button className="tool" title="Bulle ronde (thème)" onClick={() => place(newFrame({ shape: 'circle', layout: 'center', tone: 'hero', blocks: [] }))}>
          <Icon name="Circle" size={18} />
          <span>Bulle</span>
        </button>
        <button className="tool" title="Zone invisible : étape de caméra qui cadre une région" onClick={() => place(newFrame({ shape: 'invisible', w: 2400, decor: false }))}>
          <Icon name="Scan" size={18} />
          <span>Zone</span>
        </button>
        <button className="tool" title="Texte sur la toile" onClick={() => addCanvasElem(newElem('text', { fontSize: 56, w: 600, h: 120, text: 'Titre sur la toile' }))}>
          <Icon name="Type" size={18} />
          <span>Texte</span>
        </button>
        <button className="tool" title="Forme sur la toile" onClick={() => addCanvasElem(newElem('shape', { shape: 'ellipse', w: 500, h: 500, fill: 'primary', opacity: 0.25 }))}>
          <Icon name="Shapes" size={18} />
          <span>Forme</span>
        </button>
        <span className="sep" />
        <label className="tool sel-wrap" title="Disposer automatiquement les frames">
          <Icon name="LayoutDashboard" size={18} />
          <select value="" aria-label="Disposer" onChange={(e) => e.target.value && doArrange(e.target.value as Arrangement)}>
            <option value="">Disposer…</option>
            {(Object.keys(ARRANGEMENT_LABELS) as Arrangement[]).map((m) => (
              <option key={m} value={m}>
                {ARRANGEMENT_LABELS[m]}
              </option>
            ))}
          </select>
        </label>
        <button className={`tool ${showPath ? 'on' : ''}`} onClick={() => setShowPath((v) => !v)} title="Afficher le parcours">
          <Icon name="Route" size={18} />
          <span>Parcours</span>
        </button>
      </div>

      <div className="cv-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button className="ib" aria-label="Dézoomer" onClick={() => zoomAt((hostRef.current?.getBoundingClientRect().left ?? 0) + size.w / 2, (hostRef.current?.getBoundingClientRect().top ?? 0) + size.h / 2, 1 / 1.3)}>
          <Icon name="Minus" size={16} />
        </button>
        <span>{Math.round(c.z * 100)} %</span>
        <button className="ib" aria-label="Zoomer" onClick={() => zoomAt((hostRef.current?.getBoundingClientRect().left ?? 0) + size.w / 2, (hostRef.current?.getBoundingClientRect().top ?? 0) + size.h / 2, 1.3)}>
          <Icon name="Plus" size={16} />
        </button>
        <button className="ib" aria-label="Tout voir" title="Tout voir" onClick={fit}>
          <Icon name="Maximize" size={16} />
        </button>
      </div>
      <div className="cv-hint">Glisse le fond pour te déplacer · Ctrl + molette ou pincement pour zoomer · Double-clic sur une frame pour y entrer</div>

      {gallery && (
        <FrameGallery
          theme={theme}
          onClose={() => setGallery(false)}
          onPick={(f) => {
            setGallery(false);
            place(f);
          }}
        />
      )}
    </div>
  );
}

