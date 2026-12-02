import Dexie, { type Table } from 'dexie';
import type { Deck } from './model';

class SlidesDB extends Dexie {
  decks!: Table<Deck, string>;
  constructor() {
    super('menelik-slides');
    // Ne jamais modifier version(1) : ajouter version(2) avec migration.
    this.version(1).stores({ decks: 'id, updatedAt, title' });
  }
}

export const db = new SlidesDB();

export async function listDecks(): Promise<Deck[]> {
  return db.decks.orderBy('updatedAt').reverse().toArray();
}

export async function saveDeck(deck: Deck): Promise<void> {
  await db.decks.put(deck);
}

export async function deleteDeck(id: string): Promise<void> {
  await db.decks.delete(id);
}

export async function getDeck(id: string): Promise<Deck | undefined> {
  return db.decks.get(id);
}
