// Deuxième écran : la console du présentateur pilote une fenêtre « public » ouverte sur l'autre écran.
// Les deux fenêtres (même origine) se parlent par BroadcastChannel.
import type { LiveView } from '../../ui/blocks';

export type Cmd =
  | { c: 'next' | 'prev' | 'back' | 'home' | 'end' | 'overview' | 'black' }
  | { c: 'go'; i: number }
  | { c: 'link'; id: string };

export interface NavState {
  i: number;
  step: number;
  detour: string | null;
  overview: boolean;
  black: boolean;
  live?: LiveView | undefined;
}

export type SyncMsg = { t: 'hello' } | { t: 'bye'; from: 'console' | 'audience' } | { t: 'state'; s: NavState } | { t: 'cmd'; cmd: Cmd };

export function presentChannel(deckId: string): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`menelik-present-${deckId}`);
}

export function isSyncMsg(x: unknown): x is SyncMsg {
  if (!x || typeof x !== 'object') return false;
  const t = (x as { t?: unknown }).t;
  return t === 'hello' || t === 'bye' || t === 'state' || t === 'cmd';
}

interface ScreenLike {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  isPrimary?: boolean;
}
interface ScreenDetailsLike {
  screens: ScreenLike[];
  currentScreen: ScreenLike;
}

/** Écran autre que celui de la console (API Window Management, Chrome et Edge), sinon null. */
async function otherScreen(): Promise<ScreenLike | null> {
  const w = window as Window & { getScreenDetails?: () => Promise<ScreenDetailsLike> };
  if (!w.getScreenDetails) return null;
  try {
    const st = await navigator.permissions.query({ name: 'window-management' as PermissionName });
    if (st.state === 'denied') return null;
    const d = await Promise.race([w.getScreenDetails(), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
    if (!d) return null;
    return d.screens.find((s) => s !== d.currentScreen) ?? null;
  } catch {
    return null;
  }
}

/** Ouvre la fenêtre du public, sur le deuxième écran quand le navigateur sait le désigner. */
export async function openAudienceWindow(deckId: string, start: number): Promise<Window | null> {
  const url = `${location.href.split('#')[0]}#/screen/${deckId}/${start}`;
  const s = await otherScreen();
  const feat = s ? `popup,left=${s.availLeft},top=${s.availTop},width=${s.availWidth},height=${s.availHeight}` : 'popup,width=1280,height=720';
  return window.open(url, `menelik-audience-${deckId}`, feat);
}
