import { create } from 'zustand';

export interface ToastAction {
  label: string;
  run: () => void;
}
export interface Toast {
  id: number;
  text: string;
  tone?: 'ok' | 'err';
  actions?: ToastAction[];
}

let seq = 0;
export const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }));

export function toast(text: string, opts?: { tone?: Toast['tone']; actions?: ToastAction[]; ms?: number }): void {
  const t: Toast = { id: ++seq, text, ...(opts?.tone ? { tone: opts.tone } : {}), ...(opts?.actions ? { actions: opts.actions } : {}) };
  useToasts.setState((s) => ({ list: [...s.list, t].slice(-3) }));
  setTimeout(() => dismiss(t.id), opts?.ms ?? (opts?.actions ? 9000 : 4000));
}

export function dismiss(id: number): void {
  useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) }));
}
