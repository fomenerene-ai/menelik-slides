import { blankSlide, LAYOUTS, newDeck as newDeckV1, type Deck as DeckV1 } from '../../src/core/model-v1';
import { DECK_TEMPLATES, deckFromTemplate } from '../../src/core/templates';
import type { Deck } from '../../src/core/model';

/** Présentation V1 (une slide par mise en page), pour tester la migration. */
export function v1Deck(): DeckV1 {
  const d = newDeckV1('Ancienne présentation', 'corporate', LAYOUTS.map((l) => blankSlide(l)));
  d.footer = 'Master 2';
  const agenda = d.slides[2];
  const target = d.slides[5];
  if (agenda && target) agenda.links = [{ label: 'Voir', targetId: target.id }];
  return d;
}

/** Présentation V2 complète issue d'un modèle. */
export function sampleDeck(id = 'soutenance'): Deck {
  const t = DECK_TEMPLATES.find((x) => x.id === id) ?? DECK_TEMPLATES[0]!;
  return deckFromTemplate(t, 'Exemple');
}
