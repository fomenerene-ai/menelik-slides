import { useState, type ReactNode } from 'react';
import type { ColorRef } from '../../core/model';
import type { ThemeColors } from '../../core/themes';
import { resolveColor } from '../../core/themes';
import { Icon } from '../../ui/blocks';

/** Bouton icône compact avec infobulle. */
export function IconBtn({ icon, label, onClick, active, disabled, danger }: { icon: string; label: string; onClick: () => void; active?: boolean; disabled?: boolean; danger?: boolean }) {
  return (
    <button className={`ib ${active ? 'on' : ''} ${danger ? 'danger' : ''}`} onClick={onClick} disabled={disabled} title={label} aria-label={label} aria-pressed={active}>
      <Icon name={icon} size={18} />
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}

export interface SegOpt<T extends string> {
  v: T;
  label: string;
  icon?: string;
}

/** Choix exclusif en segments (icônes ou textes). */
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: SegOpt<T>[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg2" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={o.v === value} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} title={o.label}>
          {o.icon ? <Icon name={o.icon} size={17} /> : null}
          {(!o.icon || options.length <= 3) && <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <label className="slider">
      <span>
        {label}
        <b>
          {Math.round(value * 100) / 100}
          {unit}
        </b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

const REFS: { ref: ColorRef; label: string }[] = [
  { ref: 'primary', label: 'Principale' },
  { ref: 'accent', label: 'Accent' },
  { ref: 'text', label: 'Texte' },
  { ref: 'muted', label: 'Discret' },
  { ref: 'surface', label: 'Surface' },
  { ref: 'bg', label: 'Fond' },
  { ref: 'white', label: 'Blanc' },
  { ref: 'black', label: 'Noir' },
];

/** Couleur liée au thème (suit les changements de thème) ou couleur libre. */
export function ColorPick({ label, value, colors, onChange, allowNone }: { label: string; value: ColorRef | undefined; colors: ThemeColors; onChange: (v: ColorRef) => void; allowNone?: boolean }) {
  const custom = value?.startsWith('#') ? value : undefined;
  return (
    <div className="field">
      <span>{label}</span>
      <div className="swatches">
        {allowNone && (
          <button className={`sw none ${value === 'none' ? 'on' : ''}`} title="Aucune" aria-label="Aucune" onClick={() => onChange('none')} />
        )}
        {REFS.map((r) => (
          <button key={r.ref} className={`sw ${value === r.ref ? 'on' : ''}`} title={r.label} aria-label={r.label} style={{ background: resolveColor(r.ref, colors) }} onClick={() => onChange(r.ref)} />
        ))}
        <label className={`sw custom ${custom ? 'on' : ''}`} title="Couleur libre" style={custom ? { background: custom } : undefined}>
          <input type="color" value={custom ?? '#888888'} onChange={(e) => onChange(e.target.value as ColorRef)} aria-label="Couleur libre" />
        </label>
      </div>
    </div>
  );
}

/** Saisie de nombres séparés par des points-virgules (tolère la virgule décimale). */
export function NumbersInput({ label, values, onChange }: { label: string; values: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState(values.map((v) => String(v).replace('.', ',')).join(' ; '));
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={text}
        inputMode="decimal"
        onChange={(e) => {
          setText(e.target.value);
          onChange(parseNumbers(e.target.value));
        }}
      />
    </label>
  );
}

export function parseNumbers(s: string): number[] {
  return s
    .split(/[;\t\n]+/)
    .map((x) => x.trim().replace(/\s/g, '').replace(',', '.'))
    .filter(Boolean)
    .map(Number)
    .map((n) => (Number.isFinite(n) ? n : 0));
}

/** Liste de textes : ajout, suppression, réordonnancement. */
export function ListEditor({ items, onChange, placeholder, max = 10, min = 1 }: { items: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number; min?: number }) {
  const set = (i: number, v: string) => onChange(items.map((x, j) => (j === i ? v : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const c = [...items];
    [c[i], c[j]] = [c[j] as string, c[i] as string];
    onChange(c);
  };
  return (
    <div className="list-edit">
      {items.map((it, i) => (
        <div className="row" key={i}>
          <input value={it} placeholder={placeholder} onChange={(e) => set(i, e.target.value)} aria-label={`Élément ${i + 1}`} />
          <IconBtn icon="ArrowUp" label="Monter" onClick={() => move(i, -1)} disabled={i === 0} />
          <IconBtn icon="X" label="Supprimer" onClick={() => onChange(items.filter((_, j) => j !== i))} disabled={items.length <= min} />
        </div>
      ))}
      {items.length < max && (
        <button className="btn sm" onClick={() => onChange([...items, ''])}>
          <Icon name="Plus" size={16} /> Ajouter
        </button>
      )}
    </div>
  );
}

/** Déplacement au pointeur avec seuil ; renvoie les écarts en pixels écran. */
export function startDrag(
  e: { clientX: number; clientY: number; pointerId: number; currentTarget: EventTarget | null },
  onMove: (dx: number, dy: number, ev: PointerEvent) => void,
  onEnd?: (moved: boolean, ev: PointerEvent) => void,
  threshold = 3,
) {
  const x0 = e.clientX;
  const y0 = e.clientY;
  let moved = false;
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - x0;
    const dy = ev.clientY - y0;
    if (!moved && Math.hypot(dx, dy) < threshold) return;
    moved = true;
    onMove(dx, dy, ev);
  };
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    onEnd?.(moved, ev);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

let dragSeq = 0;
/** Clé de regroupement d'annulation pour une session de glisser. */
export function dragKey(prefix: string): string {
  dragSeq += 1;
  return `${prefix}:${dragSeq}`;
}
