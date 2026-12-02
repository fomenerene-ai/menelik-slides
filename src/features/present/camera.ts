// Caméra de présentation : cadrage des frames et trajectoire de zoom façon Prezi.
import { frameBox, frameCenter, frameHeight, type Frame } from '../../core/model';
import { bounds } from '../../core/arrange';

export interface Cam {
  cx: number;
  cy: number;
  z: number;
  /** Rotation de la vue (degrés). */
  rot: number;
}

/** Caméra qui cadre une frame (rotation compensée pour la montrer droite). */
export function camFor(f: Frame, w: number, h: number, margin = 1): Cam {
  const c = frameCenter(f);
  const fh = frameHeight(f);
  const box = frameBox(f);
  const pad = f.shape === 'invisible' ? 0.94 : margin;
  const z = Math.min((w * pad) / f.w, (h * pad) / fh) * (box.w === box.h ? 0.92 : 1);
  return { cx: c.x, cy: c.y, z, rot: -f.rot };
}

export function camForAll(frames: Frame[], w: number, h: number): Cam {
  const b = bounds(frames);
  const z = Math.min((w * 0.9) / Math.max(1, b.w), (h * 0.9) / Math.max(1, b.h));
  return { cx: b.x + b.w / 2, cy: b.y + b.h / 2, z, rot: 0 };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function angleLerp(a: number, b: number, t: number): number {
  let d = (((b - a) % 360) + 540) % 360 - 180;
  if (Math.abs(d) < 1e-6) d = 0;
  return a + d * t;
}

/**
 * Trajectoire entre deux caméras : interpolation du zoom en espace logarithmique,
 * avec un recul intermédiaire si les deux cadres sont éloignés (effet Prezi).
 */
export function flight(a: Cam, b: Cam, w: number, h: number): { at: (t: number) => Cam; duration: number } {
  const dist = Math.hypot(b.cx - a.cx, b.cy - a.cy);
  // Zoom qui permet de voir les deux centres à la fois.
  const zBoth = Math.min(w / Math.max(1, dist + w / Math.min(a.z, b.z) * 0.6), h / Math.max(1, dist * 0.6 + h / Math.min(a.z, b.z) * 0.6));
  const la = Math.log(a.z);
  const lb = Math.log(b.z);
  const lmin = Math.min(la, lb);
  const bump = Math.max(0, lmin - Math.log(Math.max(1e-4, zBoth)));
  const span = Math.abs(la - lb) + bump * 2 + dist * Math.min(a.z, b.z) / Math.max(w, h);
  const duration = Math.min(2200, Math.max(650, 520 + span * 320));
  return {
    duration,
    at: (t0: number) => {
      const t = ease(Math.max(0, Math.min(1, t0)));
      const lz = la + (lb - la) * t - bump * 4 * t * (1 - t);
      // Position : suit le zoom pour éviter les glissements (pondération par l'échelle).
      const z = Math.exp(lz);
      const wa = 1 / a.z;
      const wb = 1 / b.z;
      const wz = 1 / z;
      const k = Math.abs(wb - wa) > 1e-9 && bump === 0 ? Math.max(0, Math.min(1, (wz - wa) / (wb - wa))) : t;
      const kp = Number.isFinite(k) ? k : t;
      return { cx: a.cx + (b.cx - a.cx) * kp, cy: a.cy + (b.cy - a.cy) * kp, z, rot: angleLerp(a.rot, b.rot, t) };
    },
  };
}

export function camTransform(c: Cam, w: number, h: number): string {
  return `translate(${w / 2}px, ${h / 2}px) rotate(${c.rot}deg) scale(${c.z}) translate(${-c.cx}px, ${-c.cy}px)`;
}
