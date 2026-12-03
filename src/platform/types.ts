/** Commandes envoyées par les menus natifs (ordinateur) ou les raccourcis globaux. */
export type Command =
  | 'new'
  | 'open'
  | 'openRecent'
  | 'save'
  | 'saveAs'
  | 'export:pptx'
  | 'export:pdf'
  | 'export:html'
  | 'print'
  | 'undo'
  | 'redo'
  | 'view:canvas'
  | 'view:slide'
  | 'panel:rail'
  | 'panel:insp'
  | 'present'
  | 'present:console'
  | 'present:rehearse'
  | 'home'
  | 'settings'
  | 'update:check';

export const SECRET_NAMES = ['apiKey', 'unsplashKey', 'openaiKey'] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

export interface RecentFile {
  path: string;
  /** Nom du fichier, sans dossier. */
  name: string;
  title: string;
  deckId: string;
  openedAt: number;
}

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'none' | 'error';
  version?: string;
  percent?: number;
  /** Page où télécharger la version à la main (macOS non signé, Android). */
  url?: string;
  message?: string;
}

export interface SavedExport {
  /** Chemin ou nom lisible du fichier écrit. */
  label: string;
  open?: () => void;
  reveal?: () => void;
  share?: () => void;
}

/** Ce que l'application attend de l'environnement : navigateur, ordinateur (Electron) ou tablette (Android). */
export interface Platform {
  kind: 'web' | 'desktop' | 'android';
  /** Système sous-jacent, pour les libellés (Ctrl ou Cmd). */
  os: string;
  version: string;
  /** Fichiers .menelik sur le disque ; absent sur le web (bibliothèque interne seulement). */
  files?: {
    /** Ouvre le sélecteur ; null si annulé. */
    pick(): Promise<{ path: string; text: string } | null>;
    read(path: string): Promise<string>;
    write(path: string, text: string): Promise<void>;
    /** Demande où enregistrer ; renvoie le chemin choisi ou null. */
    saveAs(suggested: string, text: string): Promise<string | null>;
    recent(): Promise<RecentFile[]>;
    remember(r: Omit<RecentFile, 'openedAt' | 'name'>): Promise<void>;
    forget(path: string): Promise<void>;
    reveal?(path: string): void;
    /** Où sont rangés les fichiers, pour l'interface. */
    where: string;
  };
  /** Coffre de clés du système (trousseau, DPAPI, Keystore Android). */
  secrets?: {
    get(name: SecretName): Promise<string>;
    set(name: SecretName, value: string): Promise<void>;
    /** Faux si le système n'offre pas de vrai coffre (Linux sans trousseau). */
    secure: boolean;
    label: string;
  };
  /** Enregistre un export (PPTX, PDF, HTML, JSON). Null si annulé. */
  saveExport(blob: Blob, name: string): Promise<SavedExport | null>;
  onCommand?(cb: (cmd: Command, arg?: string) => void): () => void;
  /** Fichier à ouvrir (double-clic dans l'explorateur, « Ouvrir avec »). */
  onOpenFile?(cb: (path: string) => void): () => void;
  updates?: {
    onChange(cb: (u: UpdateState) => void): () => void;
    check(manual: boolean): void;
    install(): void;
  };
  /** Bouton retour Android : renvoie vrai si l'application l'a traité. */
  onBack?(cb: () => boolean): () => void;
}
