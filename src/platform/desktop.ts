import type { NativeBridge } from './bridge';
import type { Platform } from './types';

/** Ordinateur (Electron) : tout passe par le preload, le processus principal valide chaque accès disque. */
export async function desktopPlatform(n: NativeBridge): Promise<Platform> {
  const [info, docs] = await Promise.all([n.secretsInfo(), n.documentsDir()]);
  return {
    kind: 'desktop',
    os: n.os,
    version: n.version,
    files: {
      pick: () => n.pickFile(),
      read: (p) => n.readFile(p),
      write: (p, t) => n.writeFile(p, t),
      saveAs: (s, t) => n.saveFileAs(s, t),
      recent: () => n.recent(),
      remember: (r) => n.remember(r),
      forget: (p) => n.forget(p),
      reveal: (p) => n.showItem(p),
      where: docs,
    },
    secrets: {
      get: (k) => n.getSecret(k),
      set: (k, v) => n.setSecret(k, v),
      secure: info.secure,
      label: n.os === 'darwin' ? 'Trousseau macOS' : n.os === 'win32' ? 'coffre Windows (DPAPI)' : info.secure ? 'trousseau du système' : 'fichier local (aucun trousseau détecté)',
    },
    async saveExport(blob, name) {
      const path = await n.saveExport(name, await blob.arrayBuffer());
      if (!path) return null;
      return { label: path.split(/[\\/]/).pop() ?? path, open: () => void n.openPath(path), reveal: () => n.showItem(path) };
    },
    onCommand: (cb) => n.onCommand(cb),
    onOpenFile(cb) {
      const off = n.onOpenFile(cb);
      void n.takeLaunchFile().then((p) => p && cb(p));
      return off;
    },
    updates: {
      onChange: (cb) => n.onUpdate(cb),
      check: (manual) => n.checkUpdates(manual),
      install: () => n.installUpdate(),
    },
  };
}
