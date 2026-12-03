import { useEffect, useRef } from 'react';
import type { Command } from './types';

type Handler = (arg?: string) => void;
const handlers = new Map<Command, Handler[]>();

/** Le dernier écran monté qui gère une commande la reçoit (l'éditeur passe avant l'accueil). */
export function onCommand(cmd: Command, fn: Handler): () => void {
  const list = handlers.get(cmd) ?? [];
  list.push(fn);
  handlers.set(cmd, list);
  return () => {
    const l = handlers.get(cmd);
    const i = l?.indexOf(fn) ?? -1;
    if (l && i >= 0) l.splice(i, 1);
  };
}

export function runCommand(cmd: Command, arg?: string): boolean {
  const fn = handlers.get(cmd)?.at(-1);
  fn?.(arg);
  return !!fn;
}

export function useCommand(cmd: Command, fn: Handler) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => onCommand(cmd, (a) => ref.current(a)), [cmd]);
}
