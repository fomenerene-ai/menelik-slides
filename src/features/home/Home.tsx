import { useEffect, useMemo, useState } from 'react';
import { deleteDeck, listDecks, saveDeck } from '../../core/db';
import { uid, type Deck, type Frame } from '../../core/model';
import { orderedFrames } from '../../core/ops';
import type { Theme } from '../../core/themes';
import { useStore } from '../../core/store';
import { deckToJson } from '../../core/io';
import { DECK_TEMPLATES, blankDeck, deckFromTemplate, type DeckTemplate } from '../../core/templates';
import { fileName } from '../../export/pptx';
import { saveBlob } from '../../platform/save';
import { cachedDeck, openDeckFile, saveDeckFile } from '../../platform/files';
import { platform } from '../../platform/index';
import type { RecentFile } from '../../platform/types';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { useLogo, useTheme } from '../../ui/hooks';
import { ImportDialog } from './ImportDialog';
import { relTime } from '../../ui/time';

const THUMB = 340;
const TPL = 300;

/** Survol : fait défiler les frames du parcours, comme un aperçu animé. */
function useCycle(n: number) {
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!on || n < 2) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 1100);
    return () => window.clearInterval(t);
  }, [on, n]);
  const bind = { onPointerEnter: () => setOn(true), onPointerLeave: () => (setOn(false), setI(0)), onFocus: () => setOn(true), onBlur: () => (setOn(false), setI(0)) };
  return { i: on ? i % Math.max(1, n) : 0, bind };
}

function previewFrames(frames: Frame[]): Frame[] {
  const shown = frames.filter((f) => f.shape !== 'invisible');
  return (shown.length ? shown : frames).slice(0, 8);
}

function Preview({ frames, theme, logo, width, i }: { frames: Frame[]; theme: Theme; logo?: string; width: number; i: number }) {
  const f = frames[i];
  return (
    <>
      {f && (
        <div className="pv-slide" key={f.id}>
          <ScaledFrame width={f.shape === 'circle' ? width * 0.5625 : width} frame={f} theme={theme} logo={logo} thumb />
        </div>
      )}
      {frames.length > 1 && (
        <div className="pv-dots" aria-hidden>
          {frames.map((x, k) => (
            <span key={x.id} className={k === i ? 'on' : ''} />
          ))}
        </div>
      )}
    </>
  );
}

function DeckCard({ deck, onChange }: { deck: Deck; onChange: () => void }) {
  const theme = useTheme(deck.themeId);
  const logo = useLogo(deck.themeId);
  const { go, openDeck } = useStore.getState();
  const [menu, setMenu] = useState(false);
  const frames = useMemo(() => previewFrames(orderedFrames(deck).inPath), [deck]);
  const { i, bind } = useCycle(frames.length);
  const open = () => {
    openDeck(deck);
    go({ name: 'editor', deckId: deck.id });
  };
  const present = () => {
    openDeck(deck);
    go({ name: 'present', deckId: deck.id, start: 0 });
  };
  return (
    <div className="deck-card" {...bind}>
      <button className="thumb" onClick={open} style={{ background: theme.canvas.bg }} aria-label={`Ouvrir ${deck.title}`}>
        <Preview frames={frames} theme={theme} logo={logo} width={THUMB} i={i} />
      </button>
      <button className="dc-play" onClick={present} title="Présenter" aria-label="Présenter">
        <Icon name="Play" size={18} />
      </button>
      <div className="meta">
        <div className="grow" style={{ minWidth: 0 }}>
          <b title={deck.title}>{deck.title}</b>
          <span className="muted small">
            {deck.path.length} étape{deck.path.length > 1 ? 's' : ''} · modifiée {relTime(deck.updatedAt)}
          </span>
        </div>
        <div className="sel-wrap" onPointerLeave={() => setMenu(false)}>
          <button className={`ib ${menu ? 'on' : ''}`} onClick={() => setMenu((m) => !m)} title="Plus d’actions" aria-label="Plus d’actions" aria-expanded={menu}>
            <Icon name="EllipsisVertical" size={18} />
          </button>
          {menu && (
            <div className="pop menu-up">
              <button className="menu-item" onClick={open}>
                <Icon name="Pencil" size={16} /> Modifier
              </button>
              <button className="menu-item" onClick={present}>
                <Icon name="Play" size={16} /> Présenter
              </button>
              {platform.files && (
                <button
                  className="menu-item"
                  onClick={async () => {
                    setMenu(false);
                    openDeck(deck);
                    if (await saveDeckFile(true)) onChange();
                  }}
                >
                  <Icon name="Save" size={16} /> Enregistrer dans un fichier
                </button>
              )}
              <button
                className="menu-item"
                onClick={async () => {
                  setMenu(false);
                  await saveDeck({ ...structuredClone(deck), id: uid(), title: deck.title + ' (copie)', createdAt: Date.now(), updatedAt: Date.now() });
                  onChange();
                }}
              >
                <Icon name="Copy" size={16} /> Dupliquer
              </button>
              <button
                className="menu-item"
                onClick={() => {
                  setMenu(false);
                  void saveBlob(new Blob([deckToJson(deck)], { type: 'application/json' }), fileName(deck.title, 'json'));
                }}
              >
                <Icon name="Download" size={16} /> Sauvegarder en fichier
              </button>
              <button
                className="menu-item danger"
                onClick={async () => {
                  setMenu(false);
                  if (!confirm(`Supprimer « ${deck.title} » ? Cette action est définitive.`)) return;
                  await deleteDeck(deck.id);
                  onChange();
                }}
              >
                <Icon name="Trash2" size={16} /> Supprimer
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Fichier .menelik récent : aperçu tiré de la copie de travail, ouverture depuis le disque. */
function FileCard({ file, onChange }: { file: RecentFile; onChange: () => void }) {
  const [deck, setDeck] = useState<Deck | null>(null);
  useEffect(() => void cachedDeck(file.deckId).then((d) => setDeck(d ?? null)), [file.deckId]);
  const theme = useTheme(deck?.themeId ?? 'aurore');
  const logo = useLogo(deck?.themeId ?? 'aurore');
  const [menu, setMenu] = useState(false);
  const frames = useMemo(() => (deck ? previewFrames(orderedFrames(deck).inPath) : []), [deck]);
  const { i, bind } = useCycle(frames.length);
  const open = () => void openDeckFile(file.path);
  const present = async () => {
    if (await openDeckFile(file.path)) {
      const st = useStore.getState();
      if (st.deck) st.go({ name: 'present', deckId: st.deck.id, start: 0 });
    }
  };
  return (
    <div className="deck-card" {...bind}>
      <button className="thumb" onClick={open} style={{ background: deck ? theme.canvas.bg : 'var(--c-raise)' }} aria-label={`Ouvrir ${file.title}`}>
        {deck ? <Preview frames={frames} theme={theme} logo={logo} width={THUMB} i={i} /> : <Icon name="FileText" size={40} />}
      </button>
      <button className="dc-play" onClick={() => void present()} title="Présenter" aria-label="Présenter">
        <Icon name="Play" size={18} />
      </button>
      <div className="meta">
        <div className="grow" style={{ minWidth: 0 }}>
          <b title={file.path}>{file.title || file.name}</b>
          <span className="muted small" title={file.path}>
            {file.name} · ouvert {relTime(file.openedAt)}
          </span>
        </div>
        <div className="sel-wrap" onPointerLeave={() => setMenu(false)}>
          <button className={`ib ${menu ? 'on' : ''}`} onClick={() => setMenu((m) => !m)} title="Plus d’actions" aria-label="Plus d’actions" aria-expanded={menu}>
            <Icon name="EllipsisVertical" size={18} />
          </button>
          {menu && (
            <div className="pop menu-up">
              <button className="menu-item" onClick={open}>
                <Icon name="Pencil" size={16} /> Ouvrir
              </button>
              <button className="menu-item" onClick={() => void present()}>
                <Icon name="Play" size={16} /> Présenter
              </button>
              {platform.files?.reveal && (
                <button className="menu-item" onClick={() => platform.files?.reveal?.(file.path)}>
                  <Icon name="FolderOpen" size={16} /> Afficher dans le dossier
                </button>
              )}
              <button
                className="menu-item"
                onClick={async () => {
                  setMenu(false);
                  await platform.files?.forget(file.path);
                  onChange();
                }}
              >
                <Icon name="X" size={16} /> Retirer de la liste
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function TemplateCard({ t, onPick }: { t: DeckTemplate; onPick: () => void }) {
  const theme = useTheme(t.themeId);
  const [frames] = useState(() => previewFrames(t.make()));
  const { i, bind } = useCycle(frames.length);
  return (
    <button className="tpl-card" onClick={onPick} {...bind}>
      <div className="tpl-thumb" style={{ background: theme.canvas.bg }}>
        <Preview frames={frames} theme={theme} width={TPL} i={i} />
      </div>
      <div className="tpl-meta">
        <b>{t.name}</b>
        <span className="muted small">{t.description}</span>
      </div>
    </button>
  );
}

export function Home() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [importing, setImporting] = useState(false);
  const { go, openDeck } = useStore.getState();
  const hasKey = useStore((s) => !!s.settings.apiKey);
  const footer = useStore((s) => s.settings.footer);

  const [recent, setRecent] = useState<RecentFile[]>([]);
  const refresh = () => {
    void listDecks().then(setDecks);
    void platform.files?.recent().then(setRecent);
  };
  useEffect(refresh, []);
  // Ordinateur et tablette : les présentations sont des fichiers ; la bibliothèque interne ne garde que les brouillons.
  const files = platform.files;
  const linked = useMemo(() => new Set(recent.map((r) => r.deckId)), [recent]);

  const openNew = async (d: Deck) => {
    if (footer && !d.footer) d.footer = footer;
    await saveDeck(d);
    openDeck(d);
    go({ name: 'editor', deckId: d.id });
  };

  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    const own = files && decks ? decks.filter((d) => !linked.has(d.id)) : decks;
    return !own || !k ? own : own.filter((d) => d.title.toLowerCase().includes(k));
  }, [decks, q, files, linked]);
  const shownRecent = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? recent.filter((r) => `${r.title} ${r.name}`.toLowerCase().includes(k)) : recent;
  }, [recent, q]);
  const total = (files ? recent.length : 0) + (shown?.length ?? 0);

  const templates = (
    <section className="home-sec">
      <div className="sec-row">
        <h2 className="sec-h">Partir d’un modèle</h2>
        <span className="muted small">Survole pour feuilleter le parcours</span>
      </div>
      <div className="tpl-strip">
        {DECK_TEMPLATES.map((t) => (
          <TemplateCard key={t.id} t={t} onPick={() => void openNew(deckFromTemplate(t))} />
        ))}
      </div>
    </section>
  );

  return (
    <div className="home">
      <header className="top home-top">
        <div className="logo-mark">M</div>
        <h1 className="grow">Menelik Slides</h1>
        <button className="btn ghost" onClick={() => go({ name: 'settings' })}>
          <Icon name="Settings" size={18} /> <span className="hide-narrow">Réglages</span>
        </button>
      </header>
      <main className="page home-page">
        <section className="hero">
          <div className="hero-glow" aria-hidden />
          <p className="hero-kicker">Toile infinie · zoom · récit</p>
          <h2 className="hero-title">
            Raconte ton idée,
            <br />
            <span className="grad-text">zoome dans l’histoire.</span>
          </h2>
          <p className="hero-sub">Pose tes frames sur une toile, trace un parcours, présente en mouvement. L’IA s’occupe du plan, des visuels et des notes.</p>
          <div className="hero-actions">
            <button className="action ai" onClick={() => go({ name: 'wizard' })}>
              <span className="action-ic">
                <Icon name="Sparkles" size={22} />
              </span>
              <b>Générer avec l’IA</b>
              <span>Décris ton sujet ou colle tes notes : plan, frames, visuels et notes d’orateur.</span>
              <span className="action-go"><Icon name="ArrowRight" size={18} /></span>
            </button>
            <button className="action" onClick={() => void openNew(blankDeck())}>
              <span className="action-ic">
                <Icon name="SquarePlus" size={22} />
              </span>
              <b>Page blanche</b>
              <span>Pars d’une frame vide et compose avec les blocs.</span>
              <span className="action-go"><Icon name="ArrowRight" size={18} /></span>
            </button>
            {files && (
              <button className="action" onClick={() => void openDeckFile().then((ok) => !ok && refresh())}>
                <span className="action-ic">
                  <Icon name="FolderOpen" size={22} />
                </span>
                <b>Ouvrir un fichier</b>
                <span>Une présentation .menelik enregistrée sur {platform.kind === 'android' ? 'la tablette' : 'ton ordinateur'}.</span>
                <span className="action-go">
                  <Icon name="ArrowRight" size={18} />
                </span>
              </button>
            )}
            <button className="action" onClick={() => setImporting(true)}>
              <span className="action-ic">
                <Icon name="Upload" size={22} />
              </span>
              <b>Importer</b>
              <span>PowerPoint, PDF, Word, page web ou texte : repris fidèlement, puis sublimé par l’IA si tu veux.</span>
              <span className="action-go"><Icon name="ArrowRight" size={18} /></span>
            </button>
          </div>
          {!hasKey && (
            <p className="note hero-note">
              Pour la génération IA, ajoute ta clé API Anthropic dans{' '}
              <a
                href="#"
                onClick={(e) => {
                  e.preventDefault();
                  go({ name: 'settings' });
                }}
              >
                les Réglages
              </a>
              .
            </p>
          )}
        </section>
        {importing && (
          <ImportDialog
            onClose={() => setImporting(false)}
            onOpen={(d) => {
              setImporting(false);
              void openNew(d);
            }}
            onSaved={(d) => {
              setImporting(false);
              void saveDeck(d).then(refresh);
            }}
          />
        )}

        {files && recent.length > 0 && (
          <section className="home-sec">
            <div className="sec-row">
              <h2 className="sec-h">Fichiers récents</h2>
              <span className="muted small">{files.where}</span>
              <div className="grow" />
              {total > 3 && (
                <label className="search">
                  <Icon name="Search" size={16} />
                  <input className="input" type="search" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une présentation" />
                </label>
              )}
            </div>
            {shownRecent.length === 0 ? (
              <p className="muted">Aucun fichier ne correspond.</p>
            ) : (
              <div className="grid deck-grid">
                {shownRecent.map((r) => (
                  <FileCard key={r.path} file={r} onChange={refresh} />
                ))}
              </div>
            )}
          </section>
        )}

        {shown && (shown.length > 0 || (!!q && !(files && recent.length > 0))) && (
          <section className="home-sec">
            <div className="sec-row">
              <h2 className="sec-h">{files ? 'Brouillons non enregistrés' : 'Mes présentations'}</h2>
              <span className="muted small">{shown.length}</span>
              <div className="grow" />
              {!(files && recent.length > 0) && total > 3 && (
                <label className="search">
                  <Icon name="Search" size={16} />
                  <input className="input" type="search" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une présentation" />
                </label>
              )}
            </div>
            {shown.length === 0 ? (
              <p className="muted">Aucune présentation ne correspond.</p>
            ) : (
              <div className="grid deck-grid">
                {shown.map((d) => (
                  <DeckCard key={d.id} deck={d} onChange={refresh} />
                ))}
              </div>
            )}
          </section>
        )}

        {templates}

        {decks === null && <p className="muted">Chargement…</p>}
        {decks !== null && decks.length === 0 && recent.length === 0 && (
          <section className="empty">
            <Icon name="Map" size={28} />
            <b>Ta première toile t’attend</b>
            <span className="muted">Choisis un modèle ci-dessus, importe un fichier ou laisse l’IA construire le parcours.</span>
          </section>
        )}
      </main>
    </div>
  );
}
