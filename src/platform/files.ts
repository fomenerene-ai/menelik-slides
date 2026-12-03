import { getDeck, saveDeck } from '../core/db';
import { deckFromJson, deckToJson } from '../core/io';
import type { Deck } from '../core/model';
import { useStore } from '../core/store';
import { fileName } from '../export/pptx';
import { platform } from './index';
import { toast } from './notify';

/** Ouvre un fichier .menelik : sélecteur si aucun chemin, puis éditeur. */
export async function openDeckFile(path?: string): Promise<boolean> {
  const files = platform.files;
  if (!files) return false;
  try {
    let p = path;
    let text: string;
    if (p) text = await files.read(p);
    else {
      const picked = await files.pick();
      if (!picked) return false;
      p = picked.path;
      text = picked.text;
    }
    let deck = deckFromJson(text, { keepId: true });
    // Même identifiant qu'une présentation d'un autre fichier : on en fait une nouvelle.
    const recent = await files.recent();
    if (recent.some((r) => r.deckId === deck.id && r.path !== p)) deck = deckFromJson(text);
    await saveDeck(deck);
    const st = useStore.getState();
    st.openDeck(deck);
    st.setFile(p, deck.updatedAt);
    await files.remember({ path: p, title: deck.title, deckId: deck.id });
    st.go({ name: 'editor', deckId: deck.id });
    return true;
  } catch (e) {
    if (path) await files.forget(path);
    toast(e instanceof Error ? e.message : 'Ouverture impossible.', { tone: 'err' });
    return false;
  }
}

/** Enregistre la présentation ouverte ; « sous » demande toujours l'emplacement. */
export async function saveDeckFile(as = false): Promise<boolean> {
  const files = platform.files;
  const st = useStore.getState();
  const deck = st.deck;
  if (!files || !deck) return false;
  try {
    const text = deckToJson(deck);
    let p = as ? null : st.filePath;
    if (p) await files.write(p, text);
    else {
      p = await files.saveAs(fileName(deck.title, 'menelik'), text);
      if (!p) return false;
    }
    st.setFile(p, deck.updatedAt);
    await files.remember({ path: p, title: deck.title, deckId: deck.id });
    toast(`Enregistré : ${p.split(/[\\/]/).pop() ?? p}`, { tone: 'ok' });
    return true;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Enregistrement impossible.', { tone: 'err' });
    return false;
  }
}

/** Présentation de la bibliothèque interne liée à un fichier récent (aperçu sur l'accueil). */
export async function cachedDeck(deckId: string): Promise<Deck | undefined> {
  return getDeck(deckId);
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Enregistrement automatique : une fois lié à un fichier, chaque modification y est écrite. */
export function startAutosave(): () => void {
  return useStore.subscribe((s, prev) => {
    const files = platform.files;
    if (!files || !s.deck || !s.filePath || s.deck === prev.deck || prev.deck?.id !== s.deck.id) return;
    if (s.deck.updatedAt <= s.fileSavedAt) return;
    clearTimeout(timer);
    const path = s.filePath;
    timer = setTimeout(() => {
      const d = useStore.getState().deck;
      if (!d || useStore.getState().filePath !== path) return;
      files
        .write(path, deckToJson(d))
        .then(() => {
          useStore.getState().setFile(path, d.updatedAt);
          if (d.title !== prev.deck?.title) void files.remember({ path, title: d.title, deckId: d.id });
        })
        .catch(() => toast('Enregistrement automatique impossible : vérifie que le fichier est accessible.', { tone: 'err' }));
    }, 800);
  });
}
