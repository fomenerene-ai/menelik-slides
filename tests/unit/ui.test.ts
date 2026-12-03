import { describe, expect, it } from 'vitest';
import { relTime } from '../../src/ui/time';

describe('dates relatives', () => {
  const now = Date.UTC(2026, 11, 3, 12);
  it('formate en français', () => {
    expect(relTime(now - 10_000, now)).toBe('à l’instant');
    expect(relTime(now - 5 * 60_000, now)).toBe('il y a 5 minutes');
    expect(relTime(now - 26 * 3600_000, now)).toBe('hier');
    expect(relTime(now - 3 * 86400_000, now)).toBe('il y a 3 jours');
    expect(relTime(now - 400 * 86400_000, now)).toBe('l’année dernière');
  });
});
