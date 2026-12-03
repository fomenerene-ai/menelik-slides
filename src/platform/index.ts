import { runCommand } from './commands';
import type { Platform } from './types';
import { webPlatform } from './web';

export let platform: Platform = webPlatform;

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

/** Détecte l'environnement : Electron (preload), Capacitor (WebView Android) ou navigateur. */
export async function initPlatform(): Promise<Platform> {
  const cap = (window as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (window.menelikNative) {
    const { desktopPlatform } = await import('./desktop');
    platform = await desktopPlatform(window.menelikNative);
  } else if (cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android') {
    const { androidPlatform } = await import('./android');
    platform = await androidPlatform();
  }
  platform.onCommand?.((cmd, arg) => void runCommand(cmd, arg));
  document.documentElement.dataset.platform = platform.kind;
  return platform;
}

export const isNative = () => platform.kind !== 'web';
export const modKey = () => (platform.os === 'darwin' || /Mac/.test(platform.os) ? 'Cmd' : 'Ctrl');
