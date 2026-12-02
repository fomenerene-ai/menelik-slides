import { create } from 'zustand';
import type { Deck, Slide } from './model';
import { uid } from './model';
import { saveDeck } from './db';
import { loadSettings, storeSettings, type Settings } from './settings';

export type Route =
  | { name: 'home' }
  | { name: 'wizard' }
  | { name: 'editor'; deckId: string }
  | { name: 'present'; deckId: string; start: number }
  | { name: 'settings' }
  | { name: 'join'; peerId: string };

interface State {
  route: Route;
  settings: Settings;
  deck: Deck | null;
  selected: number;
  past: Deck[];
  future: Deck[];
  go: (r: Route) => void;
  setSettings: (patch: Partial<Settings>) => void;
  openDeck: (d: Deck) => void;
  /** Applique une modification au deck courant, avec historique et sauvegarde. */
  update: (fn: (d: Deck) => Deck, opts?: { coalesce?: boolean }) => void;
  updateSlide: (index: number, patch: Partial<Slide>, opts?: { coalesce?: boolean }) => void;
  select: (i: number) => void;
  undo: () => void;
  redo: () => void;
}

const HISTORY = 60;
let lastCoalesce = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave(d: Deck) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveDeck(d), 300);
}

export const useStore = create<State>((set, get) => ({
  route: { name: 'home' },
  settings: loadSettings(),
  deck: null,
  selected: 0,
  past: [],
  future: [],
  go: (route) => set({ route }),
  setSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    storeSettings(settings);
    set({ settings });
  },
  openDeck: (deck) => set({ deck, selected: 0, past: [], future: [] }),
  update: (fn, opts) => {
    const cur = get().deck;
    if (!cur) return;
    const next = { ...fn(cur), updatedAt: Date.now() };
    // Les frappes successives dans un même champ forment une seule étape d'annulation.
    const now = Date.now();
    const merge = opts?.coalesce && now - lastCoalesce < 1200;
    lastCoalesce = opts?.coalesce ? now : 0;
    const past = merge ? get().past : [...get().past, cur].slice(-HISTORY);
    const selected = Math.min(get().selected, Math.max(0, next.slides.length - 1));
    set({ deck: next, past, future: [], selected });
    scheduleSave(next);
  },
  updateSlide: (index, patch, opts) =>
    get().update(
      (d) => ({ ...d, slides: d.slides.map((s, i) => (i === index ? { ...s, ...patch } : s)) }),
      opts,
    ),
  select: (selected) => set({ selected }),
  undo: () => {
    const { past, deck, future } = get();
    const prev = past[past.length - 1];
    if (!prev || !deck) return;
    set({ deck: prev, past: past.slice(0, -1), future: [deck, ...future], selected: Math.min(get().selected, prev.slides.length - 1) });
    scheduleSave(prev);
  },
  redo: () => {
    const { past, deck, future } = get();
    const next = future[0];
    if (!next || !deck) return;
    set({ deck: next, past: [...past, deck], future: future.slice(1), selected: Math.min(get().selected, next.slides.length - 1) });
    scheduleSave(next);
  },
}));

/** Opérations pures sur la liste des slides (testées unitairement). */
export const slideOps = {
  insert(slides: Slide[], at: number, s: Slide): Slide[] {
    const copy = [...slides];
    copy.splice(at, 0, s);
    return copy;
  },
  remove(slides: Slide[], at: number): Slide[] {
    const removed = slides[at];
    return slides
      .filter((_, i) => i !== at)
      .map((s) => (s.links && removed ? { ...s, links: s.links.filter((l) => l.targetId !== removed.id) } : s));
  },
  move(slides: Slide[], from: number, to: number): Slide[] {
    if (to < 0 || to >= slides.length) return slides;
    const copy = [...slides];
    const [s] = copy.splice(from, 1);
    if (s) copy.splice(to, 0, s);
    return copy;
  },
  duplicate(slides: Slide[], at: number): Slide[] {
    const s = slides[at];
    if (!s) return slides;
    return slideOps.insert(slides, at + 1, { ...structuredClone(s), id: uid() });
  },
};
