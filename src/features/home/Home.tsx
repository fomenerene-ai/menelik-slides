import { useEffect, useState } from 'react';
import { deleteDeck, listDecks, saveDeck } from '../../core/db';
import { uid, type Deck } from '../../core/model';
import { useStore } from '../../core/store';
import { deckToJson } from '../../core/io';
import { DECK_TEMPLATES, blankDeck, deckFromTemplate, type DeckTemplate } from '../../core/templates';
import { download, fileName } from '../../export/pptx';
import { ScaledFrame } from '../../ui/FrameView';
import { Icon } from '../../ui/blocks';
import { useLogo, useTheme } from '../../ui/hooks';
import { ImportDialog } from './ImportDialog';

const THUMB = 296;

function DeckCard({ deck, onChange }: { deck: Deck; onChange: () => void }) {
  const theme = useTheme(deck.themeId);
  const logo = useLogo(deck.themeId);
  const { go, openDeck } = useStore.getState();
  const first = deck.frames.find((f) => f.id === deck.path[0]) ?? deck.frames[0];
  const open = () => {
    openDeck(deck);
    go({ name: 'editor', deckId: deck.id });
  };
  return (
    <div className="deck-card">
      <button className="thumb" onClick={open} style={{ background: theme.canvas.bg }} aria-label={`Ouvrir ${deck.title}`}>
        {first && <ScaledFrame width={first.shape === 'circle' ? THUMB * 0.5625 : THUMB} frame={first} theme={theme} logo={logo} thumb />}
      </button>
      <div className="meta">
        <div className="grow" style={{ minWidth: 0 }}>
          <b title={deck.title}>{deck.title}</b>
          <span className="muted small">
            {deck.path.length} étape{deck.path.length > 1 ? 's' : ''} · {new Date(deck.updatedAt).toLocaleDateString('fr-FR')}
          </span>
        </div>
        <button
          className="ib"
          title="Présenter"
          aria-label="Présenter"
          onClick={() => {
            openDeck(deck);
            go({ name: 'present', deckId: deck.id, start: 0 });
          }}
        >
          <Icon name="Play" size={18} />
        </button>
        <button
          className="ib"
          title="Dupliquer"
          aria-label="Dupliquer"
          onClick={async () => {
            await saveDeck({ ...structuredClone(deck), id: uid(), title: deck.title + ' (copie)', createdAt: Date.now(), updatedAt: Date.now() });
            onChange();
          }}
        >
          <Icon name="Copy" size={18} />
        </button>
        <button className="ib" title="Sauvegarder (.json)" aria-label="Sauvegarder en fichier" onClick={() => download(new Blob([deckToJson(deck)], { type: 'application/json' }), fileName(deck.title, 'json'))}>
          <Icon name="Download" size={18} />
        </button>
        <button
          className="ib danger"
          title="Supprimer"
          aria-label="Supprimer"
          onClick={async () => {
            if (!confirm(`Supprimer « ${deck.title} » ? Cette action est définitive.`)) return;
            await deleteDeck(deck.id);
            onChange();
          }}
        >
          <Icon name="Trash2" size={18} />
        </button>
      </div>
    </div>
  );
}

function TemplateCard({ t, onPick }: { t: DeckTemplate; onPick: () => void }) {
  const theme = useTheme(t.themeId);
  const [first] = useState(() => t.make()[0]);
  return (
    <button className="tpl-card" onClick={onPick}>
      <div className="tpl-thumb" style={{ background: theme.canvas.bg }}>
        {first && <ScaledFrame width={232} frame={first} theme={theme} thumb />}
      </div>
      <b>{t.name}</b>
      <span className="muted small">{t.description}</span>
    </button>
  );
}

export function Home() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [importing, setImporting] = useState(false);
  const { go, openDeck } = useStore.getState();
  const hasKey = useStore((s) => !!s.settings.apiKey);
  const footer = useStore((s) => s.settings.footer);

  const refresh = () => void listDecks().then(setDecks);
  useEffect(refresh, []);

  const openNew = async (d: Deck) => {
    if (footer && !d.footer) d.footer = footer;
    await saveDeck(d);
    openDeck(d);
    go({ name: 'editor', deckId: d.id });
  };

  return (
    <div className="home">
      <header className="top">
        <div className="logo-mark">M</div>
        <h1 className="grow">Menelik Slides</h1>
        <button className="btn ghost" onClick={() => go({ name: 'settings' })}>
          <Icon name="Settings" size={18} /> <span className="hide-narrow">Réglages</span>
        </button>
      </header>
      <main className="page">
        <section className="hero-actions">
          <button className="action ai" onClick={() => go({ name: 'wizard' })}>
            <Icon name="Sparkles" size={28} />
            <b>Générer avec l’IA</b>
            <span>Décris ton sujet ou colle tes notes : plan, frames, visuels et notes d’orateur.</span>
          </button>
          <button className="action" onClick={() => void openNew(blankDeck())}>
            <Icon name="SquarePlus" size={28} />
            <b>Page blanche</b>
            <span>Pars d’une frame vide et compose avec les blocs.</span>
          </button>
          <button className="action" onClick={() => setImporting(true)}>
            <Icon name="Upload" size={28} />
            <b>Importer</b>
            <span>PowerPoint, PDF, Word, page web ou texte : repris fidèlement, puis sublimé par l’IA si tu veux.</span>
          </button>
        </section>
        {!hasKey && (
          <p className="note">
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

        <h2 className="sec-h">Modèles</h2>
        <div className="tpl-strip">
          {DECK_TEMPLATES.map((t) => (
            <TemplateCard key={t.id} t={t} onPick={() => void openNew(deckFromTemplate(t))} />
          ))}
        </div>

        <h2 className="sec-h">Mes présentations</h2>
        {decks === null ? (
          <p className="muted">Chargement…</p>
        ) : decks.length === 0 ? (
          <p className="muted">Aucune présentation pour l’instant. Choisis un modèle ou génère-en une avec l’IA.</p>
        ) : (
          <div className="grid">
            {decks.map((d) => (
              <DeckCard key={d.id} deck={d} onChange={refresh} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
