import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, safeStorage, session, shell, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import electronUpdater from 'electron-updater';
import { existsSync, promises as fs } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Command, RecentFile, SecretName, UpdateState } from '../src/platform/types';

const { autoUpdater } = electronUpdater;

// L'interface est servie depuis app://menelik : origine stable (stockage persistant), pas de file://.
const SCHEME = 'app';
const ORIGIN = `${SCHEME}://menelik`;
const DEV_URL = process.env.MENELIK_DEV_URL;
const RELEASES = 'https://github.com/fomenerene-ai/menelik-slides/releases/latest';
const SECRET_NAMES: readonly SecretName[] = ['apiKey', 'unsplashKey', 'openaiKey'];
const MAX_FILE = 300 * 1024 * 1024;

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

let win: BrowserWindow | null = null;
let rendererReady = false;
let pendingFile: string | null = null;
let manualCheck = false;
let lastUpdate: UpdateState = { status: 'idle' };

const userFile = (name: string) => join(app.getPath('userData'), name);
const docsDir = () => join(app.getPath('documents'), 'Menelik Slides');

/* ---------- Fichiers autorisés ---------- */
// Le rendu ne peut lire ou écrire que des fichiers choisis par la personne (dialogue, double-clic, récents).
const granted = new Set<string>();
const exported = new Set<string>();
const grant = (p: string) => granted.add(resolve(p));
const isGranted = (p: string) => granted.has(resolve(p));

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function writeAtomic(file: string, data: string | Buffer) {
  await fs.mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, file);
}

let recentCache: RecentFile[] = [];
async function loadRecent(): Promise<RecentFile[]> {
  recentCache = (await readJson<RecentFile[]>(userFile('recent.json'), [])).filter((r) => typeof r?.path === 'string');
  recentCache.forEach((r) => grant(r.path));
  return recentCache;
}
async function storeRecent(list: RecentFile[]) {
  recentCache = list.slice(0, 30);
  await writeAtomic(userFile('recent.json'), JSON.stringify(recentCache, null, 1));
  buildMenu();
}

function checkMenelik(p: string) {
  if (!/\.(menelik|json)$/i.test(p)) throw new Error('Seuls les fichiers .menelik sont pris en charge.');
}

/* ---------- Coffre de clés ---------- */
type Vault = Partial<Record<SecretName, { enc: boolean; v: string }>>;
const vaultFile = () => userFile('secrets.json');
function backend(): string {
  return process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : 'os';
}
function vaultSecure(): boolean {
  return safeStorage.isEncryptionAvailable() && !['basic_text', 'unknown'].includes(backend());
}

/* ---------- Fenêtre ---------- */
function send(channel: string, ...args: unknown[]) {
  const target = BrowserWindow.getFocusedWindow() ?? win;
  target?.webContents.send(channel, ...args);
}
const cmd = (c: Command, arg?: string) => () => send('cmd', c, arg);

function openFromSystem(p: string) {
  if (!existsSync(p)) return;
  grant(p);
  if (win && rendererReady) {
    if (win.isMinimized()) win.restore();
    win.focus();
    win.webContents.send('open-file', p);
  } else pendingFile = p;
}
const fileArg = (argv: string[]) => argv.slice(1).find((a) => /\.menelik$/i.test(a) && existsSync(a));

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 860,
    minHeight: 560,
    show: false,
    backgroundColor: '#0C0D11',
    title: 'Menelik Slides',
    ...(process.platform === 'linux' ? { icon: join(app.getAppPath(), 'dist/icons/icon-512.png') } : {}),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => {
    win = null;
    rendererReady = false;
  });
  win.webContents.on('did-finish-load', () => {
    rendererReady = true;
  });
  void win.loadURL(DEV_URL ?? `${ORIGIN}/index.html`);
}

function allowedOrigin(url: string): boolean {
  return url.startsWith(`${ORIGIN}/`) || (!!DEV_URL && url.startsWith(DEV_URL));
}

function hardenContents() {
  app.on('web-contents-created', (_e, contents) => {
    // Fenêtre du public (mode présentateur) : même origine, autorisée ; liens externes : navigateur.
    contents.setWindowOpenHandler(({ url }) => {
      if (allowedOrigin(url)) return { action: 'allow', overrideBrowserWindowOptions: { backgroundColor: '#000000', autoHideMenuBar: true, title: 'Menelik Slides : public' } };
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (e, url) => {
      if (allowedOrigin(url)) return;
      e.preventDefault();
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    });
  });
  const allowed = new Set(['window-management', 'fullscreen', 'media', 'clipboard-sanitized-write', 'pointerLock']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm) && allowedOrigin(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allowed.has(perm) && !!wc && allowedOrigin(wc.getURL()));
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages(['fr', 'en-US']);
}

/* ---------- Protocole app:// ---------- */
function serveApp() {
  const root = join(app.getAppPath(), 'dist');
  protocol.handle(SCHEME, async (req) => {
    const { pathname } = new URL(req.url);
    const file = resolve(root, `.${decodeURIComponent(pathname === '/' ? '/index.html' : pathname)}`);
    const rel = relative(root, file);
    if (rel.startsWith('..') || resolve(root, rel) !== file) return new Response('Interdit', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

/* ---------- Menus ---------- */
function buildMenu() {
  const mac = process.platform === 'darwin';
  // Annuler, copier, etc. : l'interface les gère déjà au clavier ; hors macOS on affiche le raccourci sans l'intercepter.
  const passive = mac ? {} : { registerAccelerator: false };
  const recent: MenuItemConstructorOptions[] = recentCache.slice(0, 10).map((r) => ({ label: `${r.title || r.name}  (${r.name})`, click: cmd('openRecent', r.path) }));
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: 'Menelik Slides',
            submenu: [
              { role: 'about', label: 'À propos de Menelik Slides' },
              { type: 'separator' },
              { label: 'Réglages…', accelerator: 'Cmd+,', click: cmd('settings') },
              { type: 'separator' },
              { role: 'hide', label: 'Masquer Menelik Slides' },
              { role: 'hideOthers', label: 'Masquer les autres' },
              { role: 'unhide', label: 'Tout afficher' },
              { type: 'separator' },
              { role: 'quit', label: 'Quitter Menelik Slides' },
            ],
          } satisfies MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Fichier',
      submenu: [
        { label: 'Nouvelle présentation', accelerator: 'CmdOrCtrl+N', click: cmd('new') },
        { label: 'Ouvrir…', accelerator: 'CmdOrCtrl+O', click: cmd('open') },
        {
          label: 'Ouvrir un fichier récent',
          submenu: recent.length
            ? [...recent, { type: 'separator' }, { label: 'Effacer la liste', click: () => void storeRecent([]).then(() => app.clearRecentDocuments()) }]
            : [{ label: 'Aucun fichier récent', enabled: false }],
        },
        { label: 'Mes présentations', accelerator: 'CmdOrCtrl+Shift+H', click: cmd('home') },
        { type: 'separator' },
        { label: 'Enregistrer', accelerator: 'CmdOrCtrl+S', click: cmd('save') },
        { label: 'Enregistrer sous…', accelerator: 'CmdOrCtrl+Shift+S', click: cmd('saveAs') },
        { type: 'separator' },
        {
          label: 'Exporter',
          submenu: [
            { label: 'PowerPoint (.pptx)…', accelerator: 'CmdOrCtrl+E', click: cmd('export:pptx') },
            { label: 'PDF…', click: cmd('export:pdf') },
            { label: 'Fichier HTML autonome…', click: cmd('export:html') },
          ],
        },
        { label: 'Imprimer…', accelerator: 'CmdOrCtrl+P', click: cmd('print') },
        ...(mac ? [] : ([{ type: 'separator' }, { label: 'Réglages', accelerator: 'Ctrl+,', click: cmd('settings') }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { label: 'Annuler', accelerator: 'CmdOrCtrl+Z', ...passive, click: cmd('undo') },
        { label: 'Rétablir', accelerator: 'CmdOrCtrl+Shift+Z', ...passive, click: cmd('redo') },
        { type: 'separator' },
        { role: 'cut', label: 'Couper', ...passive },
        { role: 'copy', label: 'Copier', ...passive },
        { role: 'paste', label: 'Coller', ...passive },
        { role: 'selectAll', label: 'Tout sélectionner', ...passive },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { label: 'Toile', accelerator: 'CmdOrCtrl+1', click: cmd('view:canvas') },
        { label: 'Frame', accelerator: 'CmdOrCtrl+2', click: cmd('view:slide') },
        { type: 'separator' },
        { label: 'Afficher ou masquer le parcours', accelerator: 'CmdOrCtrl+Shift+1', click: cmd('panel:rail') },
        { label: 'Afficher ou masquer le panneau', accelerator: 'CmdOrCtrl+Shift+2', click: cmd('panel:insp') },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Taille réelle' },
        { role: 'zoomIn', label: 'Agrandir l’interface' },
        { role: 'zoomOut', label: 'Réduire l’interface' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        ...(app.isPackaged ? [] : ([{ role: 'toggleDevTools', label: 'Outils de développement' }] satisfies MenuItemConstructorOptions[])),
      ],
    },
    {
      label: 'Présentation',
      submenu: [
        { label: 'Présenter', accelerator: 'F5', click: cmd('present') },
        { label: 'Mode présentateur (2 écrans)', accelerator: 'Shift+F5', click: cmd('present:console') },
        { label: 'Répéter avec chrono', accelerator: 'Alt+F5', click: cmd('present:rehearse') },
      ],
    },
    {
      label: 'Aide',
      role: 'help',
      submenu: [
        { label: 'Rechercher les mises à jour…', click: cmd('update:check') },
        { label: 'Notes de version', click: () => void shell.openExternal(RELEASES) },
        { label: 'Version web', click: () => void shell.openExternal('https://fomenerene-ai.github.io/menelik-slides/') },
        ...(mac ? [] : ([{ type: 'separator' }, { label: 'À propos', click: about }] satisfies MenuItemConstructorOptions[])),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function about() {
  void dialog.showMessageBox({ type: 'info', title: 'À propos', message: `Menelik Slides ${app.getVersion()}`, detail: 'Présentations sur toile infinie, générées et sublimées par l’IA.' });
}

/* ---------- Mises à jour ---------- */
function setUpdate(u: UpdateState) {
  lastUpdate = u;
  win?.webContents.send('update', u);
}
function initUpdates() {
  autoUpdater.autoDownload = process.platform !== 'darwin';
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (info) => {
    // macOS sans signature Apple : pas d'installation automatique, on propose le téléchargement.
    if (process.platform === 'darwin') setUpdate({ status: 'available', version: info.version, url: RELEASES });
    else setUpdate({ status: 'downloading', version: info.version, percent: 0 });
  });
  autoUpdater.on('download-progress', (p) => setUpdate({ ...lastUpdate, status: 'downloading', percent: p.percent }));
  autoUpdater.on('update-downloaded', (info) => setUpdate({ status: 'ready', version: info.version }));
  autoUpdater.on('update-not-available', () => setUpdate({ status: manualCheck ? 'none' : 'idle' }));
  autoUpdater.on('error', () => setUpdate(manualCheck ? { status: 'error', message: 'Recherche de mises à jour impossible pour l’instant.' } : { status: 'idle' }));
}
function checkUpdates(manual: boolean) {
  manualCheck = manual;
  if (!app.isPackaged) {
    if (manual) setUpdate({ status: 'error', message: 'Les mises à jour concernent l’application installée.' });
    return;
  }
  if (manual) setUpdate({ status: 'checking' });
  autoUpdater.checkForUpdates().catch(() => undefined);
}

/* ---------- IPC ---------- */
function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>) {
  ipcMain.handle(channel, (e: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!e.senderFrame || !allowedOrigin(e.senderFrame.url)) throw new Error('Origine refusée');
    return fn(...(args as A));
  });
}

function registerIpc() {
  handle('pick-file', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Ouvrir une présentation', defaultPath: docsDir(), filters: [{ name: 'Présentations Menelik Slides', extensions: ['menelik', 'json'] }], properties: ['openFile'] });
    const p = r.filePaths[0];
    if (r.canceled || !p) return null;
    grant(p);
    return { path: p, text: await readGranted(p) };
  });
  handle('read-file', (p: string) => readGranted(p));
  handle('write-file', async (p: string, text: string) => {
    if (!isGranted(p)) throw new Error('Fichier non autorisé.');
    checkMenelik(p);
    await writeAtomic(p, text);
  });
  handle('save-file-as', async (suggested: string, text: string) => {
    await fs.mkdir(docsDir(), { recursive: true }).catch(() => undefined);
    const r = await dialog.showSaveDialog(win!, { title: 'Enregistrer la présentation', defaultPath: join(docsDir(), basename(suggested)), filters: [{ name: 'Présentation Menelik Slides', extensions: ['menelik'] }] });
    if (r.canceled || !r.filePath) return null;
    const p = extname(r.filePath).toLowerCase() === '.menelik' ? r.filePath : `${r.filePath}.menelik`;
    await writeAtomic(p, text);
    grant(p);
    return p;
  });
  handle('recent', async () => (await loadRecent()).filter((r) => existsSync(r.path)));
  handle('remember', async (r: { path: string; title: string; deckId: string }) => {
    if (!isGranted(r.path)) return;
    const entry: RecentFile = { path: resolve(r.path), name: basename(r.path), title: String(r.title).slice(0, 200), deckId: String(r.deckId), openedAt: Date.now() };
    await storeRecent([entry, ...recentCache.filter((x) => x.path !== entry.path)]);
    app.addRecentDocument(entry.path);
  });
  handle('forget', async (p: string) => storeRecent(recentCache.filter((x) => x.path !== resolve(p))));
  handle('documents-dir', () => docsDir());
  handle('save-export', async (name: string, data: ArrayBuffer) => {
    const prefs = await readJson<{ exportDir?: string }>(userFile('prefs.json'), {});
    const ext = extname(name).slice(1);
    const r = await dialog.showSaveDialog(win!, { title: 'Exporter', defaultPath: join(prefs.exportDir ?? app.getPath('documents'), basename(name)), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (r.canceled || !r.filePath) return null;
    await writeAtomic(r.filePath, Buffer.from(data));
    exported.add(resolve(r.filePath));
    await writeAtomic(userFile('prefs.json'), JSON.stringify({ ...prefs, exportDir: dirname(r.filePath) }));
    return r.filePath;
  });
  handle('open-path', async (p: string) => {
    if (exported.has(resolve(p)) || isGranted(p)) await shell.openPath(p);
  });
  handle('show-item', (p: string) => {
    if (exported.has(resolve(p)) || isGranted(p)) shell.showItemInFolder(p);
  });
  handle('secrets-info', () => ({ secure: vaultSecure(), backend: backend() }));
  handle('get-secret', async (name: SecretName) => {
    if (!SECRET_NAMES.includes(name)) return '';
    const item = (await readJson<Vault>(vaultFile(), {}))[name];
    if (!item) return '';
    try {
      return item.enc ? safeStorage.decryptString(Buffer.from(item.v, 'base64')) : item.v;
    } catch {
      return '';
    }
  });
  handle('set-secret', async (name: SecretName, value: string) => {
    if (!SECRET_NAMES.includes(name)) return;
    const vault = await readJson<Vault>(vaultFile(), {});
    if (!value) delete vault[name];
    else if (safeStorage.isEncryptionAvailable()) vault[name] = { enc: true, v: safeStorage.encryptString(value).toString('base64') };
    else vault[name] = { enc: false, v: value };
    await writeAtomic(vaultFile(), JSON.stringify(vault));
  });
  handle('take-launch-file', () => {
    const p = pendingFile;
    pendingFile = null;
    return p;
  });
  handle('check-updates', (manual: boolean) => checkUpdates(!!manual));
  handle('install-update', () => {
    if (lastUpdate.status === 'ready') autoUpdater.quitAndInstall();
    else if (lastUpdate.url) void shell.openExternal(lastUpdate.url);
  });
}

async function readGranted(p: string): Promise<string> {
  if (!isGranted(p)) throw new Error('Fichier non autorisé.');
  checkMenelik(p);
  const st = await fs.stat(p).catch(() => null);
  if (!st) throw new Error(`Fichier introuvable : ${basename(p)}`);
  if (st.size > MAX_FILE) throw new Error('Fichier trop volumineux.');
  return fs.readFile(p, 'utf8');
}

/* ---------- Démarrage ---------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  const first = fileArg(process.argv);
  if (first) {
    grant(first);
    pendingFile = first;
  }
  app.on('second-instance', (_e, argv) => {
    const f = fileArg(argv);
    if (f) openFromSystem(f);
    else if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('open-file', (e, p) => {
    e.preventDefault();
    openFromSystem(p);
  });
  if (process.platform === 'win32') app.setAppUserModelId('app.menelik.slides');
  app.setAboutPanelOptions({ applicationName: 'Menelik Slides', applicationVersion: app.getVersion() });

  void app.whenReady().then(async () => {
    serveApp();
    hardenContents();
    await loadRecent();
    buildMenu();
    registerIpc();
    initUpdates();
    createWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
