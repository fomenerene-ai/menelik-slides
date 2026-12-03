import { registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { isNewer, latestRelease } from './release';
import type { Platform, RecentFile, UpdateState } from './types';

/** Plugin natif de l'application (android/app/src/main/java/app/menelik/slides/MenelikPlugin.java). */
interface MenelikNative {
  getSecret(o: { name: string }): Promise<{ value: string }>;
  setSecret(o: { name: string; value: string }): Promise<void>;
  /** Lit un document partagé par une autre application (content://). */
  readUri(o: { uri: string }): Promise<{ text: string; name: string }>;
  openUrl(o: { url: string }): Promise<void>;
}
const Native = registerPlugin<MenelikNative>('Menelik');

const DIR = 'Menelik Slides';
const RECENT = 'menelik-slides:recent';
const docs = { directory: Directory.Documents };

function loadRecent(): RecentFile[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as RecentFile[];
  } catch {
    return [];
  }
}
function storeRecent(list: RecentFile[]) {
  localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 30)));
}

async function ensureAccess() {
  // Android 10 et moins : autorisation d'écrire dans Documents. Sans effet sur les versions récentes.
  const p = await Filesystem.checkPermissions().catch(() => null);
  if (p && p.publicStorage !== 'granted') await Filesystem.requestPermissions().catch(() => undefined);
}

async function exists(path: string): Promise<boolean> {
  return Filesystem.stat({ path, ...docs }).then(
    () => true,
    () => false,
  );
}

/** Range une copie dans Documents/Menelik Slides (les fichiers d'autres dossiers ne sont pas modifiables directement). */
async function keepCopy(name: string, text: string): Promise<string> {
  await ensureAccess();
  const base = (name.replace(/\.(menelik|json)$/i, '') || 'presentation').replace(/[\\/:*?"<>|]+/g, '-');
  for (let n = 1; n < 100; n++) {
    const path = `${DIR}/${base}${n > 1 ? ` (${n})` : ''}.menelik`;
    if (!(await exists(path))) {
      await Filesystem.writeFile({ path, data: text, encoding: Encoding.UTF8, recursive: true, ...docs });
      return path;
    }
    const cur = await Filesystem.readFile({ path, encoding: Encoding.UTF8, ...docs }).catch(() => null);
    if (cur && cur.data === text) return path;
  }
  throw new Error('Trop de fichiers portent ce nom.');
}

function pickWithInput(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.menelik,.json,application/json,application/octet-stream';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('Lecture impossible'));
    r.readAsDataURL(blob);
  });
}

export async function androidPlatform(): Promise<Platform> {
  const info = await App.getInfo();
  const openCbs = new Set<(p: string) => void>();
  const backCbs: (() => boolean)[] = [];
  const updCbs = new Set<(u: UpdateState) => void>();
  let upd: UpdateState = { status: 'idle' };
  const emit = (u: UpdateState) => {
    upd = u;
    updCbs.forEach((cb) => cb(u));
  };

  // Fichier reçu d'une autre application (« Ouvrir avec Menelik Slides »).
  const receive = async (uri: string) => {
    if (!uri.startsWith('content://') && !uri.startsWith('file://')) return;
    const { text, name } = await Native.readUri({ uri });
    const path = await keepCopy(name, text);
    openCbs.forEach((cb) => cb(path));
  };
  void App.addListener('appUrlOpen', (e) => void receive(e.url).catch((err: unknown) => alert(String(err))));
  void App.addListener('backButton', () => {
    for (let i = backCbs.length - 1; i >= 0; i--) if (backCbs[i]?.()) return;
    void App.exitApp();
  });
  const launch = await App.getLaunchUrl().catch(() => undefined);

  const platform: Platform = {
    kind: 'android',
    os: 'android',
    version: info.version,
    files: {
      async pick() {
        const f = await pickWithInput();
        if (!f) return null;
        const text = await f.text();
        return { path: await keepCopy(f.name, text), text };
      },
      async read(path) {
        return String((await Filesystem.readFile({ path, encoding: Encoding.UTF8, ...docs })).data);
      },
      async write(path, text) {
        await ensureAccess();
        await Filesystem.writeFile({ path, data: text, encoding: Encoding.UTF8, recursive: true, ...docs });
      },
      async saveAs(suggested, text) {
        const name = prompt('Nom du fichier', suggested.replace(/\.menelik$/, ''));
        if (!name?.trim()) return null;
        const path = `${DIR}/${name.trim().replace(/[\\/:*?"<>|]+/g, '-')}.menelik`;
        if ((await exists(path)) && !confirm('Un fichier porte déjà ce nom. Le remplacer ?')) return null;
        await platform.files!.write(path, text);
        return path;
      },
      async recent() {
        const list = loadRecent();
        const alive = await Promise.all(list.map((r) => exists(r.path)));
        return list.filter((_, i) => alive[i]);
      },
      async remember(r) {
        const name = r.path.split('/').pop() ?? r.path;
        storeRecent([{ ...r, name, openedAt: Date.now() }, ...loadRecent().filter((x) => x.path !== r.path)]);
      },
      async forget(path) {
        storeRecent(loadRecent().filter((x) => x.path !== path));
      },
      where: `Documents/${DIR}`,
    },
    secrets: {
      get: async (name) => (await Native.getSecret({ name })).value,
      set: (name, value) => Native.setSecret({ name, value }),
      secure: true,
      label: 'coffre Android (Keystore)',
    },
    async saveExport(blob, name) {
      await ensureAccess();
      const path = `${DIR}/Exports/${name}`;
      await Filesystem.writeFile({ path, data: await toBase64(blob), recursive: true, ...docs });
      const { uri } = await Filesystem.getUri({ path, ...docs });
      return { label: `Documents/${path}`, share: () => void Share.share({ title: name, files: [uri] }).catch(() => undefined) };
    },
    onOpenFile(cb) {
      openCbs.add(cb);
      if (launch?.url) void receive(launch.url).catch(() => undefined);
      return () => openCbs.delete(cb);
    },
    onBack(cb) {
      backCbs.push(cb);
      return () => {
        const i = backCbs.indexOf(cb);
        if (i >= 0) backCbs.splice(i, 1);
      };
    },
    updates: {
      onChange(cb) {
        updCbs.add(cb);
        cb(upd);
        return () => updCbs.delete(cb);
      },
      check(manual) {
        if (manual) emit({ status: 'checking' });
        void latestRelease()
          .then((r) => {
            const apk = r?.assets.find((a) => a.name.endsWith('.apk'));
            if (r && apk && isNewer(r.version, info.version)) emit({ status: 'available', version: r.version, url: apk.url });
            else emit({ status: manual ? 'none' : 'idle' });
          })
          .catch(() => emit(manual ? { status: 'error', message: 'Impossible de joindre GitHub.' } : { status: 'idle' }));
      },
      install() {
        if (upd.url) void Native.openUrl({ url: upd.url });
      },
    },
  };
  return platform;
}
