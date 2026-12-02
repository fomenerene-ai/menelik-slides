import { useEffect, useState } from 'react';
import { deleteDeck, listDecks, saveDeck } from '../../core/db';
import { newDeck, uid, type Deck } from '../../core/model';
import { useStore } from '../../core/store';
import { deckFromJson, deckToJson } from '../../core/io';
import { download, fileName } from '../../export/pptx';
import { ScaledSlide } from '../../ui/SlideView';
import { pickFile, useLogo, useTheme } from '../../ui/hooks';

function DeckCard({ deck, onChange }: { deck: Deck; onChange: () => void }) {
  const theme = useTheme(deck.themeId);
  const logo = useLogo(deck.themeId);
  const { go, openDeck } = useStore.getState();
  const first = deck.slides[0];
  const open = () => {
    openDeck(deck);
    go({ name: 'editor', deckId: deck.id });
  };
  return (
    <div className="deck-card">
      <div className="thumb" onClick={open}>
        {first && <ScaledSlide slide={first} theme={theme} index={0} total={deck.slides.length} logo={logo} thumb />}
      </div>
      <div className="meta">
        <div className="grow" style={{ minWidth: 0 }}>
          <b title={deck.title}>{deck.title}</b>
          <span className="muted small">
            {deck.slides.length} slides · {new Date(deck.updatedAt).toLocaleDateString('fr-FR')}
          </span>
        </div>
        <button
          className="btn icon ghost"
          title="Présenter"
          aria-label="Présenter"
          onClick={() => {
            openDeck(deck);
            go({ name: 'present', deckId: deck.id, start: 0 });
          }}
        >
          ▶
        </button>
        <button
          className="btn icon ghost"
          title="Dupliquer"
          aria-label="Dupliquer"
          onClick={async () => {
            await saveDeck({ ...structuredClone(deck), id: uid(), title: deck.title + ' (copie)', createdAt: Date.now(), updatedAt: Date.now() });
            onChange();
          }}
        >
          ⧉
        </button>
        <button
          className="btn icon ghost"
          title="Sauvegarder (.json)"
          aria-label="Sauvegarder en fichier"
          onClick={() => download(new Blob([deckToJson(deck)], { type: 'application/json' }), fileName(deck.title, 'json'))}
        >
          ⤓
        </button>
        <button
          className="btn icon ghost danger"
          title="Supprimer"
          aria-label="Supprimer"
          onClick={async () => {
            if (!confirm(`Supprimer « ${deck.title} » ? Cette action est définitive.`)) return;
            await deleteDeck(deck.id);
            onChange();
          }}
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export function Home() {
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [error, setError] = useState('');
  const { go, openDeck } = useStore.getState();
  const hasKey = useStore((s) => !!s.settings.apiKey);
  const footer = useStore((s) => s.settings.footer);

  const refresh = () => void listDecks().then(setDecks);
  useEffect(refresh, []);

  const blank = async () => {
    const d = newDeck('Nouvelle présentation');
    if (footer) d.footer = footer;
    await saveDeck(d);
    openDeck(d);
    go({ name: 'editor', deckId: d.id });
  };

  const importFile = async () => {
    setError('');
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const d = deckFromJson(await f.text());
      await saveDeck(d);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import impossible.');
    }
  };

  return (
    <>
      <header className="top">
        <div className="logo-mark">M</div>
        <h1 className="grow">Menelik Slides</h1>
        <button className="btn ghost" onClick={() => go({ name: 'settings' })}>
          ⚙ Réglages
        </button>
      </header>
      <main className="page">
        <section className="card" style={{ marginBottom: 24 }}>
          <h2 style={{ marginTop: 0 }}>Nouvelle présentation</h2>
          <p className="muted">Décris ton sujet, colle tes notes : l’IA construit le plan, les slides, les graphiques, les quiz et tes notes d’orateur. Tu retouches ensuite tout.</p>
          <div className="row">
            <button className="btn primary" onClick={() => go({ name: 'wizard' })}>
              ✨ Générer avec l’IA
            </button>
            <button className="btn" onClick={blank}>
              Partir d’une page blanche
            </button>
            <button className="btn" onClick={importFile}>
              Importer une sauvegarde
            </button>
          </div>
          {!hasKey && (
            <p className="note" style={{ marginTop: 14 }}>
              Pour la génération IA, ajoute ta clé API Anthropic dans{' '}
              <a href="#" onClick={(e) => { e.preventDefault(); go({ name: 'settings' }); }}>les Réglages</a>.
            </p>
          )}
          {error && <p className="err">{error}</p>}
        </section>

        <h2>Mes présentations</h2>
        {decks === null ? (
          <p className="muted">Chargement…</p>
        ) : decks.length === 0 ? (
          <p className="muted">Aucune présentation pour l’instant.</p>
        ) : (
          <div className="grid">
            {decks.map((d) => (
              <DeckCard key={d.id} deck={d} onChange={refresh} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
