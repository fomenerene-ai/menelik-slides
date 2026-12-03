import Dexie, { type Table } from 'dexie';
import type { Credit, Deck } from './model';

/** Image de la bibliothèque personnelle, partagée entre toutes les présentations. */
export interface LibImage {
  id: string;
  src: string;
  label: string;
  credit?: Credit;
  createdAt: number;
}
import { upgrade } from './migrate';

class SlidesDB extends Dexie {
  decks!: Table<Deck, string>;
  images!: Table<LibImage, string>;
  constructor() {
    super('menelik-slides');
    // Ne jamais modifier une version existante : en ajouter une avec migration.
    this.version(1).stores({ decks: 'id, updatedAt, title' });
    // V2 : slides V1 converties en frames sur toile.
    this.version(2)
      .stores({ decks: 'id, updatedAt, title' })
      .upgrade((tx) =>
        tx
          .table('decks')
          .toCollection()
          .modify((d, ref) => {
            ref.value = upgrade(d);
          }),
      );
    // V3 : bibliothèque « Mes images ».
    this.version(3).stores({ decks: 'id, updatedAt, title', images: 'id, createdAt' });
  }
}

export const db = new SlidesDB();

export async function listDecks(): Promise<Deck[]> {
  const all = await db.decks.orderBy('updatedAt').reverse().toArray();
  return all.map(upgrade);
}

export async function saveDeck(deck: Deck): Promise<void> {
  await db.decks.put(deck);
}

export async function deleteDeck(id: string): Promise<void> {
  await db.decks.delete(id);
}

export async function getDeck(id: string): Promise<Deck | undefined> {
  const d = await db.decks.get(id);
  return d ? upgrade(d) : undefined;
}

export async function listImages(): Promise<LibImage[]> {
  return db.images.orderBy('createdAt').reverse().toArray();
}

export async function addImage(img: Omit<LibImage, 'createdAt'>): Promise<void> {
  // Pas de doublon : une image déjà présente remonte en tête.
  const same = await db.images.filter((x) => x.src === img.src).first();
  await db.images.put({ ...img, id: same?.id ?? img.id, createdAt: Date.now() });
}

export async function deleteImage(id: string): Promise<void> {
  await db.images.delete(id);
}
