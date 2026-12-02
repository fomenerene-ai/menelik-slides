import type { Slide } from './model';

/** Nombre d'éléments dévoilés un par un quand slide.build est actif. */
export function buildSteps(s: Slide): number {
  if (!s.build) return 0;
  switch (s.layout) {
    case 'bullets':
    case 'agenda':
      return s.bullets?.length ?? 0;
    case 'twoColumns':
      return (s.left?.bullets.length ?? 0) + (s.right?.bullets.length ?? 0);
    case 'stats':
      return s.stats?.length ?? 0;
    case 'timeline':
      return s.timeline?.length ?? 0;
    default:
      return 0;
  }
}
