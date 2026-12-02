import Dexie, { type Table } from 'dexie';
import type { Deck } from './model';
import { upgrade } from './migrate';

class SlidesDB extends Dexie {
  decks!: Table<Deck, string>;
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
