import { blankSlide, LAYOUTS, newDeck, type Deck } from '../../src/core/model';

/** Deck couvrant toutes les mises en page, avec builds, liens et notes. */
export function sampleDeck(): Deck {
  const slides = LAYOUTS.map((l) => ({ ...blankSlide(l), notes: `Notes de la slide ${l}` }));
  const deck = newDeck('Présentation d’essai', 'corporate', slides);
  deck.footer = 'Ménélik · Université';
  const agenda = deck.slides[2];
  const closing = deck.slides[deck.slides.length - 1];
  if (agenda && closing) agenda.links = [{ label: 'Aller à la fin', targetId: closing.id }];
  const chart = deck.slides.find((s) => s.layout === 'chart');
  if (chart?.chart) chart.chart.series.push({ name: 'Objectif', values: [12, 20, 30] });
  deck.slides.push({ ...blankSlide('chart'), chart: { type: 'pie', labels: ['A', 'B', 'C'], series: [{ name: 'Part', values: [50, 30, 20] }] } });
  deck.slides.push({ ...blankSlide('chart'), chart: { type: 'line', labels: ['J', 'F', 'M', 'A'], series: [{ name: 'Ventes', values: [3, 5, 4, 8] }] } });
  return deck;
}
