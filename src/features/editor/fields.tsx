import { useState } from 'react';

/** Éditeur de liste de textes : ajout, suppression, réordonnancement. */
export function ListEditor({ items, onChange, placeholder, max = 8 }: { items: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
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
          <button className="btn icon sm ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">↑</button>
          <button className="btn icon sm ghost" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Supprimer">✕</button>
        </div>
      ))}
      {items.length < max && (
        <button className="btn sm" onClick={() => onChange([...items, ''])}>
          + Ajouter
        </button>
      )}
    </div>
  );
}

export function Text({ label, value, onChange, area, placeholder }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; placeholder?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {area ? (
        <textarea rows={4} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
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
