import { create } from 'zustand';
import type { Deck, Elem } from './model';
import { saveDeck } from './db';
import { loadSettings, storeSettings, type Settings } from './settings';

export type Route =
  | { name: 'home' }
  | { name: 'wizard' }
  | { name: 'templates' }
  | { name: 'editor'; deckId: string }
  | { name: 'present'; deckId: string; start: number; mode?: PresentMode }
  | { name: 'settings' }
  | { name: 'join'; peerId: string }
  | { name: 'remote'; peerId: string; token: string };

/** normal : plein écran ; console : vue présentateur + fenêtre public ; audience : fenêtre public ; rehearse : répétition chronométrée. */
export type PresentMode = 'normal' | 'console' | 'audience' | 'rehearse';

export type Selection =
  | { kind: 'none' }
  | { kind: 'block'; frameId: string; blockId: string }
  | { kind: 'elems'; frameId: string | null; ids: string[] }
  | { kind: 'frames'; ids: string[] };

export type View = 'slide' | 'canvas';

interface State {
  route: Route;
  settings: Settings;
  deck: Deck | null;
  /** Frame affichée dans la vue Slide. */
  frameId: string | null;
  sel: Selection;
  view: View;
  past: Deck[];
  future: Deck[];
  clipboard: { elems: Elem[] } | null;
  /** Demande à la toile de voler vers une frame (enter : puis l'ouvrir en vue Frame). */
  camTarget: { id: string; enter: boolean; seq: number } | null;
  /** Frame d'où l'on revient quand la toile s'ouvre (zoom arrière animé). */
  backFrom: string | null;
  /** Fichier .menelik lié à la présentation ouverte (ordinateur, tablette). */
  filePath: string | null;
  /** Dernière écriture réussie du fichier (comparée à deck.updatedAt). */
  fileSavedAt: number;
  setFile: (path: string | null, savedAt?: number) => void;
  go: (r: Route) => void;
  setSettings: (patch: Partial<Settings>) => void;
  openDeck: (d: Deck, view?: View) => void;
  focusFrame: (id: string, enter?: boolean) => void;
  update: (fn: (d: Deck) => Deck, opts?: { coalesce?: string }) => void;
  setFrame: (id: string | null) => void;
  select: (s: Selection) => void;
  setView: (v: View) => void;
  undo: () => void;
  redo: () => void;
  setClipboard: (c: State['clipboard']) => void;
}

const HISTORY = 80;
let lastKey = '';
let lastAt = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleSave(d: Deck) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveDeck(d), 400);
}

/** Corrige la frame courante et la sélection si elles n'existent plus. */
function sanitize(deck: Deck, frameId: string | null, sel: Selection): { frameId: string | null; sel: Selection } {
  const has = (id: string | null) => id !== null && deck.frames.some((f) => f.id === id);
  const fid = has(frameId) ? frameId : (deck.path[0] ?? deck.frames[0]?.id ?? null);
  let s: Selection = sel;
  if (sel.kind === 'block') {
    const f = deck.frames.find((x) => x.id === sel.frameId);
    if (!f?.blocks.some((b) => b.id === sel.blockId)) s = { kind: 'none' };
  } else if (sel.kind === 'elems') {
    const els = sel.frameId === null ? deck.canvas.elements : deck.frames.find((x) => x.id === sel.frameId)?.elements;
    const ids = sel.ids.filter((id) => els?.some((e) => e.id === id));
    s = ids.length ? { ...sel, ids } : { kind: 'none' };
  } else if (sel.kind === 'frames') {
    const ids = sel.ids.filter((id) => has(id));
    s = ids.length ? { kind: 'frames', ids } : { kind: 'none' };
  }
  return { frameId: fid, sel: s };
}

export const useStore = create<State>((set, get) => ({
  route: { name: 'home' },
  settings: loadSettings(),
  deck: null,
  frameId: null,
  sel: { kind: 'none' },
  view: 'slide',
  past: [],
  future: [],
  clipboard: null,
  camTarget: null,
  backFrom: null,
  filePath: null,
  fileSavedAt: 0,
  setFile: (filePath, savedAt) => set({ filePath, fileSavedAt: savedAt ?? Date.now() }),
  go: (route) => set({ route }),
  setSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    storeSettings(settings);
    set({ settings });
  },
  // La toile est l'écran principal ; une présentation d'une seule frame s'ouvre directement dessus.
  openDeck: (deck, view) => set({ deck, frameId: deck.path[0] ?? deck.frames[0]?.id ?? null, sel: { kind: 'none' }, past: [], future: [], view: view ?? (deck.frames.length > 1 ? 'canvas' : 'slide'), backFrom: null, camTarget: null, filePath: null, fileSavedAt: 0 }),
  focusFrame: (id, enter = false) => set((s) => ({ frameId: id, sel: { kind: 'frames', ids: [id] }, camTarget: { id, enter, seq: (s.camTarget?.seq ?? 0) + 1 } })),
  update: (fn, opts) => {
    const cur = get().deck;
    if (!cur) return;
    const next = { ...fn(cur), updatedAt: Date.now() };
    // Les modifications successives d'un même champ (frappe, glisser) forment une seule étape d'annulation.
    const now = Date.now();
    const merge = !!opts?.coalesce && opts.coalesce === lastKey && now - lastAt < 1500;
    lastKey = opts?.coalesce ?? '';
    lastAt = now;
    const past = merge ? get().past : [...get().past, cur].slice(-HISTORY);
    set({ deck: next, past, future: [], ...sanitize(next, get().frameId, get().sel) });
    scheduleSave(next);
  },
  setFrame: (frameId) => set({ frameId, sel: { kind: 'none' } }),
  select: (sel) => set({ sel }),
  setView: (view) => set((s) => ({ view, sel: { kind: 'none' }, backFrom: view === 'canvas' && s.view === 'slide' ? s.frameId : null })),
  undo: () => {
    const { past, deck, future } = get();
    const prev = past[past.length - 1];
    if (!prev || !deck) return;
    lastKey = '';
    set({ deck: prev, past: past.slice(0, -1), future: [deck, ...future], ...sanitize(prev, get().frameId, get().sel) });
    scheduleSave(prev);
  },
  redo: () => {
    const { past, deck, future } = get();
    const next = future[0];
    if (!next || !deck) return;
    lastKey = '';
    set({ deck: next, past: [...past, deck], future: future.slice(1), ...sanitize(next, get().frameId, get().sel) });
    scheduleSave(next);
  },
  setClipboard: (clipboard) => set({ clipboard }),
}));
