import type { Command, RecentFile, SecretName, UpdateState } from './types';

/** API exposée par le preload Electron dans `window.menelikNative` (canal IPC, contexte isolé). */
export interface NativeBridge {
  os: string;
  version: string;
  pickFile(): Promise<{ path: string; text: string } | null>;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  saveFileAs(suggested: string, text: string): Promise<string | null>;
  recent(): Promise<RecentFile[]>;
  remember(r: { path: string; title: string; deckId: string }): Promise<void>;
  forget(path: string): Promise<void>;
  documentsDir(): Promise<string>;
  /** Boîte « Enregistrer sous » puis écriture ; renvoie le chemin écrit. */
  saveExport(name: string, data: ArrayBuffer): Promise<string | null>;
  openPath(path: string): Promise<void>;
  showItem(path: string): void;
  secretsInfo(): Promise<{ secure: boolean; backend: string }>;
  getSecret(name: SecretName): Promise<string>;
  setSecret(name: SecretName, value: string): Promise<void>;
  /** Fichier passé au lancement (double-clic sur un .menelik). */
  takeLaunchFile(): Promise<string | null>;
  onCommand(cb: (cmd: Command, arg?: string) => void): () => void;
  onOpenFile(cb: (path: string) => void): () => void;
  onUpdate(cb: (u: UpdateState) => void): () => void;
  checkUpdates(manual: boolean): void;
  installUpdate(): void;
}

declare global {
  interface Window {
    menelikNative?: NativeBridge;
  }
}
