import type { Platform } from './types';

/** Navigateur : bibliothèque interne (IndexedDB), exports téléchargés. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const webPlatform: Platform = {
  kind: 'web',
  os: typeof navigator === 'undefined' ? 'web' : navigator.platform,
  version: '',
  async saveExport(blob, name) {
    download(blob, name);
    return { label: name };
  },
};
