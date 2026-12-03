// Répétition : temps passé par frame, objectif de durée, rythme (pur, testable).
import { frameLabel, type Frame, type Rehearsal } from './model';

/** 75 000 → « 1:15 », 3 725 000 → « 1:02:05 ». */
export function fmtMs(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export function addTime(per: Record<string, number>, id: string, ms: number): Record<string, number> {
  if (ms <= 0) return per;
  return { ...per, [id]: (per[id] ?? 0) + ms };
}

/** Temps prévu pour une frame : répartition de la dernière répétition ramenée à l'objectif, sinon part égale. */
export function plannedFor(r: Rehearsal | undefined, path: Frame[], id: string): number | undefined {
  if (!r || r.targetMs <= 0 || !path.length) return undefined;
  const known = path.reduce((a, f) => a + (r.perFrame[f.id] ?? 0), 0);
  if (known > 0) return ((r.perFrame[id] ?? 0) * r.targetMs) / known;
  return r.targetMs / path.length;
}

/** Écart au plan à l'arrivée sur la frame i : positif = en retard. */
export function drift(r: Rehearsal | undefined, path: Frame[], i: number, elapsed: number): number | undefined {
  if (!r || r.targetMs <= 0) return undefined;
  let planned = 0;
  for (const f of path.slice(0, i)) planned += plannedFor(r, path, f.id) ?? 0;
  return elapsed - planned;
}

export function paceLabel(d: number | undefined): string {
  if (d === undefined) return '';
  if (Math.abs(d) < 15000) return 'Dans les temps';
  return d > 0 ? `En retard de ${fmtMs(d)}` : `En avance de ${fmtMs(-d)}`;
}

export interface SummaryRow {
  id: string;
  label: string;
  ms: number;
  prev?: number;
  planned?: number;
}

export function summarize(path: Frame[], per: Record<string, number>, prev?: Rehearsal, targetMs?: number): { rows: SummaryRow[]; total: number } {
  const plan: Rehearsal | undefined = targetMs ? { at: 0, totalMs: 0, targetMs, perFrame: prev?.perFrame ?? per } : undefined;
  const rows = path.map((f): SummaryRow => {
    const row: SummaryRow = { id: f.id, label: frameLabel(f), ms: per[f.id] ?? 0 };
    const p = prev?.perFrame[f.id];
    if (p !== undefined) row.prev = p;
    const pl = plannedFor(plan, path, f.id);
    if (pl !== undefined) row.planned = pl;
    return row;
  });
  return { rows, total: rows.reduce((a, r) => a + r.ms, 0) };
}
