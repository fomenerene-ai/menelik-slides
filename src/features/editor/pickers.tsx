import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BLOCK_LABELS, uid, type Asset, type BlockType, type Frame } from '../../core/model';
import type { PickedImage } from '../../core/ops';
import { addImage, deleteImage, listImages, type LibImage } from '../../core/db';
import { claudeIllustration, openaiImage, unsplashSearch, type Picked, type Ratio, type UnsplashPhoto } from '../../images/sources';
import type { Theme } from '../../core/themes';
import { FRAME_PRESETS } from '../../core/templates';
import { Icon } from '../../ui/blocks';
import { ICON_NAMES, ICON_TAGS } from '../../ui/icons';
import { ScaledFrame } from '../../ui/FrameView';
import { imageFileToDataUrl } from '../../ui/media';
import { pickFile, useTheme } from '../../ui/hooks';
import { useStore } from '../../core/store';

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  // Écouteur posé une seule fois : un re-rendu pendant la touche (Échap désélectionne aussi) ne doit pas le remplacer en vol.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="ib" onClick={onClose} aria-label="Fermer">
            <Icon name="X" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const BLOCK_ICONS: Record<BlockType, string> = {
  heading: 'Heading',
  text: 'Type',
  bullets: 'List',
  cards: 'LayoutGrid',
  stats: 'Hash',
  chart: 'ChartBar',
  timeline: 'Milestone',
  diagram: 'Workflow',
  quote: 'Quote',
  callout: 'MessageSquareWarning',
  image: 'Image',
  video: 'Play',
  table: 'Table',
  quiz: 'CircleHelp',
  poll: 'Vote',
  buttons: 'MousePointerClick',
  divider: 'Minus',
};

const GROUPS: { name: string; types: BlockType[] }[] = [
  { name: 'Texte', types: ['heading', 'text', 'bullets', 'quote', 'callout', 'divider'] },
  { name: 'Mise en forme', types: ['cards', 'stats', 'timeline', 'diagram', 'table'] },
  { name: 'Médias et données', types: ['image', 'video', 'chart'] },
  { name: 'Interactif', types: ['quiz', 'poll', 'buttons'] },
];

/** Menu d'insertion de bloc. */
export function InsertMenu({ onPick, onClose }: { onPick: (t: BlockType) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const match = (t: BlockType) => !q || BLOCK_LABELS[t].toLowerCase().includes(q.toLowerCase());
  return (
    <Modal title="Insérer un bloc" onClose={onClose}>
      <input className="input" autoFocus placeholder="Rechercher (titre, cartes, graphique…)" value={q} onChange={(e) => setQ(e.target.value)} />
      {GROUPS.map((g) => {
        const ts = g.types.filter(match);
        if (!ts.length) return null;
        return (
          <div key={g.name}>
            <h3 className="mini-h">{g.name}</h3>
            <div className="insert-grid">
              {ts.map((t) => (
                <button key={t} className="insert-item" onClick={() => onPick(t)}>
                  <Icon name={BLOCK_ICONS[t]} size={22} />
                  <span>{BLOCK_LABELS[t]}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </Modal>
  );
}

/** Choix d'icône avec recherche par mots-clés français. */
export function IconPicker({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return ICON_NAMES;
    return ICON_NAMES.filter((n) => n.toLowerCase().includes(s) || (ICON_TAGS[n] ?? '').toLowerCase().includes(s));
  }, [q]);
  return (
    <Modal title="Choisir une icône" onClose={onClose}>
      <input className="input" autoFocus placeholder="Rechercher : idée, argent, équipe…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="icon-grid">
        {list.map((n) => (
          <button key={n} onClick={() => onPick(n)} title={ICON_TAGS[n] ?? n} aria-label={n}>
            <Icon name={n} size={24} />
          </button>
        ))}
        {!list.length && <p className="muted">Aucune icône trouvée.</p>}
      </div>
    </Modal>
  );
}

/** Galerie de frames prêtes à l'emploi, rendues dans le thème courant. */
export function FrameGallery({ theme, onPick, onClose }: { theme: Theme; onPick: (f: Frame) => void; onClose: () => void }) {
  const items = useMemo(() => FRAME_PRESETS.map((p) => ({ p, f: p.make() })), []);
  return (
    <Modal title="Ajouter une frame" onClose={onClose} wide>
      <div className="gallery">
        {items.map(({ p, f }) => (
          <button key={p.id} className="gal-item" onClick={() => onPick(p.make())}>
            <div className="gal-thumb">
              <ScaledFrame width={200} frame={f} theme={theme} thumb />
            </div>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

type ImgTab = 'device' | 'mine' | 'deck' | 'unsplash' | 'ai';

// Référence stable : un `?? []` dans un sélecteur zustand relancerait le rendu sans fin.
const NO_ASSETS: Asset[] = [];

/** Image : appareil, mes images, présentation, Unsplash, IA (illustration Claude ou image OpenAI). */
export function ImageDialog({ onPick, onClose, idea = '', ratio = 'landscape' }: { onPick: (p: PickedImage) => void; onClose: () => void; idea?: string; ratio?: Ratio }) {
  const settings = useStore((s) => s.settings);
  const assets = useStore((s) => s.deck?.assets ?? NO_ASSETS);
  const theme = useTheme(useStore((s) => s.deck?.themeId));
  const [tab, setTab] = useState<ImgTab>(idea ? (settings.unsplashKey ? 'unsplash' : 'ai') : 'device');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [mine, setMine] = useState<LibImage[] | null>(null);
  const [query, setQuery] = useState(idea);
  const [photos, setPhotos] = useState<UnsplashPhoto[] | null>(null);
  const [prompt, setPrompt] = useState(idea);
  const [aiResult, setAiResult] = useState<Picked | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    if (tab === 'mine' && mine === null) void listImages().then(setMine);
  }, [tab, mine]);

  const run = async (label: string, fn: (signal: AbortSignal) => Promise<void>) => {
    setErr('');
    setBusy(label);
    abort.current?.abort();
    abort.current = new AbortController();
    try {
      await fn(abort.current.signal);
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setErr(e instanceof Error ? e.message : 'Erreur.');
    } finally {
      setBusy('');
    }
  };

  // Toute image choisie rejoint « Mes images » pour être réutilisée ailleurs.
  const choose = (p: Picked, keep = true) => {
    p.track?.();
    if (keep) void addImage({ id: uid(), src: p.src, label: p.alt || 'Image', ...(p.credit ? { credit: p.credit } : {}) });
    onPick({ src: p.src, alt: p.alt, ...(p.credit ? { credit: p.credit } : {}) });
  };

  const fromFile = () =>
    run('Préparation…', async () => {
      const f = await pickFile('image/*');
      if (!f) return;
      try {
        choose({ src: await imageFileToDataUrl(f), alt: f.name.replace(/\.[^.]+$/, '') });
      } catch {
        throw new Error('Image illisible.');
      }
    });

  const search = () => run('Recherche…', async (signal) => setPhotos(await unsplashSearch(settings, query.trim(), ratio, 1, signal)));
  const generate = (src: 'svg' | 'openai') =>
    run(src === 'svg' ? 'Claude dessine l’illustration…' : 'Génération de l’image…', async (signal) =>
      setAiResult(src === 'svg' ? await claudeIllustration(settings, prompt.trim(), theme, ratio, signal) : await openaiImage(settings, prompt.trim(), ratio, signal)),
    );

  const tabs: [ImgTab, string, string][] = [
    ['device', 'Upload', 'Appareil'],
    ['mine', 'Images', 'Mes images'],
    ...(assets.length ? ([['deck', 'Presentation', 'Présentation']] as [ImgTab, string, string][]) : []),
    ['unsplash', 'Camera', 'Unsplash'],
    ['ai', 'WandSparkles', 'IA'],
  ];
  const needKey = (what: string) => <p className="note">Ajoute ta clé {what} dans les Réglages pour utiliser cette source.</p>;

  return (
    <Modal title="Ajouter une image" onClose={onClose} wide>
      <div className="seg img-tabs" role="tablist">
        {tabs.map(([id, icon, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => (setTab(id), setErr(''))}>
            <Icon name={icon} size={16} /> {label}
          </button>
        ))}
      </div>

      {tab === 'device' && (
        <>
          <button className="btn primary wide" onClick={() => void fromFile()} disabled={!!busy}>
            <Icon name="Upload" size={18} /> {busy || 'Choisir sur l’appareil'}
          </button>
          <div className="or">ou</div>
          <div className="row">
            <input className="input grow" placeholder="https://… (adresse d’une image)" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn" disabled={!/^https:\/\/\S+$/.test(url.trim())} onClick={() => choose({ src: url.trim(), alt: '' })}>
              Utiliser
            </button>
          </div>
          <p className="muted small">Les images importées restent sur ton appareil, intégrées à la présentation et rangées dans « Mes images ».</p>
        </>
      )}

      {tab === 'mine' &&
        (mine === null ? (
          <p className="muted">Chargement…</p>
        ) : mine.length === 0 ? (
          <p className="muted">Aucune image pour l’instant. Les images que tu ajoutes ou génères s’y rangent automatiquement.</p>
        ) : (
          <div className="asset-grid big">
            {mine.map((m) => (
              <div key={m.id} className="asset-cell">
                <button onClick={() => choose({ src: m.src, alt: m.label, ...(m.credit ? { credit: m.credit } : {}) })} title={m.label} aria-label={m.label}>
                  <img src={m.src} alt="" loading="lazy" />
                </button>
                <button
                  className="asset-del"
                  aria-label={`Retirer ${m.label} de mes images`}
                  title="Retirer de mes images"
                  onClick={() => void deleteImage(m.id).then(() => setMine((l) => l?.filter((x) => x.id !== m.id) ?? null))}
                >
                  <Icon name="X" size={14} />
                </button>
              </div>
            ))}
          </div>
        ))}

      {tab === 'deck' && (
        <div className="asset-grid big">
          {assets.map((a) => (
            <button key={a.id} onClick={() => choose({ src: a.src, alt: a.label }, false)} title={a.label} aria-label={a.label}>
              <img src={a.src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {tab === 'unsplash' &&
        (!settings.unsplashKey ? (
          needKey('Unsplash (gratuite)')
        ) : (
          <>
            <div className="row">
              <input className="input grow" placeholder="Rechercher des photos (en anglais de préférence)" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && query.trim() && void search()} />
              <button className="btn primary" disabled={!query.trim() || !!busy} onClick={() => void search()}>
                Rechercher
              </button>
            </div>
            {busy && <p className="muted">{busy}</p>}
            {photos && photos.length === 0 && <p className="muted">Aucune photo trouvée. Essaie des mots plus simples, en anglais.</p>}
            {photos && photos.length > 0 && (
              <div className="asset-grid big">
                {photos.map((p) => (
                  <div key={p.id} className="asset-cell">
                    <button onClick={() => choose(p)} title={p.alt} aria-label={p.alt || 'Photo'}>
                      <img src={p.thumb} alt="" loading="lazy" />
                    </button>
                    <a className="asset-credit" href={p.credit?.url} target="_blank" rel="noreferrer">
                      {p.credit?.name}
                    </a>
                  </div>
                ))}
              </div>
            )}
            <p className="muted small">
              Photos{' '}
              <a href="https://unsplash.com/?utm_source=menelik_slides&utm_medium=referral" target="_blank" rel="noreferrer">
                Unsplash
              </a>
              , libres d’utilisation. Le nom du photographe s’affiche sur l’image, comme le demandent leurs conditions.
            </p>
          </>
        ))}

      {tab === 'ai' && (
        <>
          <textarea className="input" rows={3} placeholder="Décris l’image : sujet, cadrage, ambiance…" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={!settings.apiKey || !prompt.trim() || !!busy} onClick={() => void generate('svg')} title={settings.apiKey ? '' : 'Clé Anthropic requise'}>
              <Icon name="PenLine" size={18} /> Illustration Claude
            </button>
            <button className="btn" disabled={!settings.openaiKey || !prompt.trim() || !!busy} onClick={() => void generate('openai')} title={settings.openaiKey ? '' : 'Clé OpenAI requise'}>
              <Icon name="Camera" size={18} /> Image OpenAI
            </button>
            {busy && (
              <>
                <span className="muted small">{busy}</span>
                <button className="btn ghost" onClick={() => abort.current?.abort()}>
                  Arrêter
                </button>
              </>
            )}
          </div>
          {!settings.openaiKey && <p className="muted small">Image OpenAI : ajoute ta clé OpenAI dans les Réglages (facturé par OpenAI).</p>}
          {aiResult && (
            <div className="ai-result">
              <img src={aiResult.src} alt={aiResult.alt} />
              <div className="row end">
                <button className="btn primary" onClick={() => choose(aiResult)}>
                  <Icon name="Check" size={18} /> Utiliser
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}
