import type { Block, Frame } from './model';

/** Nombre d'unités dévoilées par un bloc (ses éléments pour une liste, 1 sinon). */
export function blockUnits(b: Block): number {
  switch (b.type) {
    case 'bullets':
    case 'cards':
    case 'stats':
    case 'timeline':
      return b.items.length;
    case 'diagram':
      return b.kind === 'process' || b.kind === 'funnel' || b.kind === 'pyramid' ? b.items.length : 1;
    default:
      return 1;
  }
}

/**
 * Index de départ de chaque bloc dans la séquence de dévoilement.
 * Le premier titre reste toujours visible (index -1).
 */
export function buildPlan(f: Frame): { start: Map<string, number>; total: number } {
  const start = new Map<string, number>();
  let n = 0;
  f.blocks.forEach((b, i) => {
    if (i === 0 && b.type === 'heading') {
      start.set(b.id, -1);
      return;
    }
    start.set(b.id, n);
    n += blockUnits(b);
  });
  return { start, total: f.build ? n : 0 };
}

export function buildSteps(f: Frame): number {
  return buildPlan(f).total;
}
