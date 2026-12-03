import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { NativeBridge } from '../src/platform/bridge';

// Seul pont entre l'interface et le système : chaque appel est revalidé par le processus principal.
function listen<A extends unknown[]>(channel: string, cb: (...args: A) => void): () => void {
  const fn = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as A));
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
}

const bridge: NativeBridge = {
  os: process.platform,
  version: process.env.MENELIK_VERSION ?? '',
  pickFile: () => ipcRenderer.invoke('pick-file'),
  readFile: (p) => ipcRenderer.invoke('read-file', p),
  writeFile: (p, t) => ipcRenderer.invoke('write-file', p, t),
  saveFileAs: (s, t) => ipcRenderer.invoke('save-file-as', s, t),
  recent: () => ipcRenderer.invoke('recent'),
  remember: (r) => ipcRenderer.invoke('remember', r),
  forget: (p) => ipcRenderer.invoke('forget', p),
  documentsDir: () => ipcRenderer.invoke('documents-dir'),
  saveExport: (n, d) => ipcRenderer.invoke('save-export', n, d),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  showItem: (p) => void ipcRenderer.invoke('show-item', p),
  secretsInfo: () => ipcRenderer.invoke('secrets-info'),
  getSecret: (n) => ipcRenderer.invoke('get-secret', n),
  setSecret: (n, v) => ipcRenderer.invoke('set-secret', n, v),
  takeLaunchFile: () => ipcRenderer.invoke('take-launch-file'),
  onCommand: (cb) => listen('cmd', cb),
  onOpenFile: (cb) => listen('open-file', cb),
  onUpdate: (cb) => listen('update', cb),
  checkUpdates: (manual) => void ipcRenderer.invoke('check-updates', manual),
  installUpdate: () => void ipcRenderer.invoke('install-update'),
};

contextBridge.exposeInMainWorld('menelikNative', bridge);
