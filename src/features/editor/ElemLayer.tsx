import { useState, type PointerEvent as RPointerEvent } from 'react';
import type { Elem } from '../../core/model';
import type { Theme, ThemeColors } from '../../core/themes';
import { ElemView } from '../../ui/FrameView';
import { dragKey, startDrag } from './fields';

type Pt = { x: number; y: number };

interface Props {
  elems: Elem[];
  c: ThemeColors;
  theme: Theme;
  /** Taille de la zone (frame) pour le magnétisme. */
  w: number;
  h: number;
  /** Échelle écran / unités locales. */
  k: number;
  toLocal: (clientX: number, clientY: number) => Pt;
  selected: string[];
  onSelect: (ids: string[]) => void;
  onPatch: (patches: Record<string, Partial<Elem>>, key: string) => void;
  onText: (id: string, html: string) => void;
}

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

interface Guide {
  axis: 'x' | 'y';
  at: number;
}

/** Éléments libres avec sélection, glisser, redimensionner, pivoter et guides magnétiques. */
export function ElemLayer({ elems, c, theme, w, h, k, toLocal, selected, onSelect, onPatch, onText }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const snapD = 8 / k;

  const snap = (moving: Elem[], dx: number, dy: number): { dx: number; dy: number; g: Guide[] } => {
    const others = elems.filter((e) => !moving.some((m) => m.id === e.id));
    const xs = [0, w / 2, w, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
    const ys = [0, h / 2, h, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
    const minX = Math.min(...moving.map((m) => m.x)) + dx;
    const maxX = Math.max(...moving.map((m) => m.x + m.w)) + dx;
    const minY = Math.min(...moving.map((m) => m.y)) + dy;
    const maxY = Math.max(...moving.map((m) => m.y + m.h)) + dy;
    const g: Guide[] = [];
    let bx = Infinity;
    let sx = 0;
    for (const cand of [minX, (minX + maxX) / 2, maxX])
      for (const t of xs)
        if (Math.abs(t - cand) < snapD && Math.abs(t - cand) < Math.abs(bx)) {
          bx = t - cand;
          sx = t;
        }
    let by = Infinity;
    let sy = 0;
    for (const cand of [minY, (minY + maxY) / 2, maxY])
      for (const t of ys)
        if (Math.abs(t - cand) < snapD && Math.abs(t - cand) < Math.abs(by)) {
          by = t - cand;
          sy = t;
        }
    if (Number.isFinite(bx)) g.push({ axis: 'x', at: sx });
    if (Number.isFinite(by)) g.push({ axis: 'y', at: sy });
    return { dx: dx + (Number.isFinite(bx) ? bx : 0), dy: dy + (Number.isFinite(by) ? by : 0), g };
  };

  const onDown = (e: Elem) => (ev: RPointerEvent<HTMLDivElement>) => {
    if (editing === e.id) return;
    ev.stopPropagation();
    const additive = ev.shiftKey || ev.metaKey || ev.ctrlKey;
    let ids = selected;
    if (additive) ids = selected.includes(e.id) ? selected.filter((x) => x !== e.id) : [...selected, e.id];
    else if (!selected.includes(e.id)) ids = [e.id];
    onSelect(ids);
    if (editing) setEditing(null);
    const moving = elems.filter((x) => ids.includes(x.id));
    const key = dragKey('move');
    startDrag(
      ev,
      (dx, dy, pe) => {
        const s = pe.altKey ? { dx: dx / k, dy: dy / k, g: [] } : snap(moving, dx / k, dy / k);
        setGuides(s.g);
        const patches: Record<string, Partial<Elem>> = {};
        for (const m of moving) patches[m.id] = { x: Math.round(m.x + s.dx), y: Math.round(m.y + s.dy) };
        onPatch(patches, key);
      },
      () => setGuides([]),
    );
  };

  const onResize = (e: Elem, hd: Handle) => (ev: RPointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    const key = dragKey('resize');
    const rad = (e.rot * Math.PI) / 180;
    const keepRatio = e.kind === 'image' || e.kind === 'icon';
    startDrag(ev, (dx0, dy0, pe) => {
      // Écarts dans le repère de l'élément (tient compte de la rotation).
      const dx = (dx0 * Math.cos(rad) + dy0 * Math.sin(rad)) / k;
      const dy = (-dx0 * Math.sin(rad) + dy0 * Math.cos(rad)) / k;
      let { x, y, w: ww, h: hh } = e;
      if (hd.includes('e')) ww = e.w + dx;
      if (hd.includes('w')) {
        ww = e.w - dx;
        x = e.x + dx;
      }
      if (hd.includes('s')) hh = e.h + dy;
      if (hd.includes('n')) {
        hh = e.h - dy;
        y = e.y + dy;
      }
      if ((keepRatio || pe.shiftKey) && hd.length === 2) {
        const r = e.w / e.h;
        if (Math.abs(ww / e.w) > Math.abs(hh / e.h)) {
          const nh = ww / r;
          if (hd.includes('n')) y = e.y + e.h - nh;
          hh = nh;
        } else {
          const nw = hh * r;
          if (hd.includes('w')) x = e.x + e.w - nw;
          ww = nw;
        }
      }
      const minW = 20;
      const minH = e.kind === 'line' ? 8 : 20;
      if (ww < minW) {
        if (hd.includes('w')) x -= minW - ww;
        ww = minW;
      }
      if (hh < minH) {
        if (hd.includes('n')) y -= minH - hh;
        hh = minH;
      }
      onPatch({ [e.id]: { x: Math.round(x), y: Math.round(y), w: Math.round(ww), h: Math.round(hh) } }, key);
    });
  };

  const onRotate = (e: Elem) => (ev: RPointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    const key = dragKey('rotate');
    const cx = e.x + e.w / 2;
    const cy = e.y + e.h / 2;
    startDrag(
      ev,
      (_dx, _dy, pe) => {
        const p = toLocal(pe.clientX, pe.clientY);
        let a = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
        if (a > 180) a -= 360;
        if (!pe.shiftKey) {
          const near = Math.round(a / 15) * 15;
          if (Math.abs(near - a) < 4) a = near;
        }
        onPatch({ [e.id]: { rot: Math.round(a) } }, key);
      },
      undefined,
      1,
    );
  };

  const hs = 12 / k;
  return (
    <>
      {elems.map((e) => (
        <ElemView
          key={e.id}
          e={e}
          c={c}
          theme={theme}
          className={`ed-el ${selected.includes(e.id) ? 'sel' : ''} ${editing === e.id ? 'editing-text' : ''}`}
          onPointerDown={onDown(e)}
          onDoubleClick={e.kind === 'text' || e.kind === 'shape' ? () => setEditing(e.kind === 'text' ? e.id : null) : undefined}
          onText={editing === e.id ? (html) => onText(e.id, html) : undefined}
        />
      ))}
      {elems
        .filter((e) => selected.includes(e.id))
        .map((e) => (
          <div key={`h-${e.id}`} className="el-box" style={{ left: e.x, top: e.y, width: e.w, height: e.h, transform: e.rot ? `rotate(${e.rot}deg)` : undefined, borderWidth: 2 / k }}>
            {selected.length === 1 &&
              editing !== e.id &&
              HANDLES.filter((hd) => (e.kind === 'line' ? hd === 'e' || hd === 'w' : true)).map((hd) => (
                <div key={hd} className={`el-h h-${hd}`} style={{ width: hs, height: hs, borderWidth: 2 / k }} onPointerDown={onResize(e, hd)} />
              ))}
            {selected.length === 1 && editing !== e.id && (
              <div className="el-rot" style={{ width: hs * 1.3, height: hs * 1.3, top: -36 / k, borderWidth: 2 / k }} onPointerDown={onRotate(e)} title="Pivoter (Maj : libre)" />
            )}
          </div>
        ))}
      {guides.map((g, i) =>
        g.axis === 'x' ? (
          <div key={i} className="guide" style={{ left: g.at, top: -2000, width: 1.5 / k, height: 6000 }} />
        ) : (
          <div key={i} className="guide" style={{ top: g.at, left: -2000, height: 1.5 / k, width: 6000 }} />
        ),
      )}
    </>
  );
}
