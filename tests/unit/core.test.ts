import { describe, expect, it } from 'vitest';
import { blankSlide, LAYOUTS } from '../../src/core/model';
import { slideOps } from '../../src/core/store';
import { buildSteps } from '../../src/core/build';
import { deckFromJson, deckToJson } from '../../src/core/io';
import { brandTheme, DEFAULT_BRAND, luminance, mix, readableOn } from '../../src/core/themes';
import { AiDeckSchema, fromSlide, toSlide, type AiSlide } from '../../src/ai/schema';
import { Tally, isGuestMsg } from '../../src/live/protocol';
import { embedUrl } from '../../src/ui/media';
import { parseNumbers } from '../../src/features/editor/fields';
import { changeLayout } from '../../src/features/editor/Editor';
import { sampleDeck } from './fixtures';

describe('opérations sur les slides', () => {
  const s = ['a', 'b', 'c'].map((t) => ({ ...blankSlide('bullets'), title: t }));
  it('déplace, insère, duplique', () => {
    expect(slideOps.move(s, 0, 2).map((x) => x.title)).toEqual(['b', 'c', 'a']);
    expect(slideOps.move(s, 0, -1)).toBe(s);
    const d = slideOps.duplicate(s, 1);
    expect(d).toHaveLength(4);
    expect(d[2]?.title).toBe('b');
    expect(d[2]?.id).not.toBe(d[1]?.id);
  });
  it('supprimer une slide retire les liens qui la visent', () => {
    const withLink = [{ ...s[0]!, links: [{ label: 'x', targetId: s[2]!.id }] }, s[1]!, s[2]!];
    expect(slideOps.remove(withLink, 2)[0]?.links).toEqual([]);
  });
});

describe('builds', () => {
  it('compte les étapes', () => {
    expect(buildSteps(blankSlide('bullets'))).toBe(3);
    expect(buildSteps({ ...blankSlide('bullets'), build: false })).toBe(0);
    expect(buildSteps({ ...blankSlide('twoColumns'), build: true })).toBe(2);
    expect(buildSteps({ ...blankSlide('quiz'), build: true })).toBe(0);
  });
});

describe('import / export JSON', () => {
  it('aller-retour fidèle, nouvel identifiant de deck, liens conservés', () => {
    const d = sampleDeck();
    const back = deckFromJson(deckToJson(d));
    expect(back.id).not.toBe(d.id);
    expect(back.slides.map((s) => s.id)).toEqual(d.slides.map((s) => s.id));
    expect(back.slides[2]?.links?.[0]?.targetId).toBe(d.slides[2]?.links?.[0]?.targetId);
    expect(back.footer).toBe(d.footer);
  });
  it('refuse un fichier invalide avec un message clair', () => {
    expect(() => deckFromJson('pas du json')).toThrow(/JSON/);
    expect(() => deckFromJson('{"title":"x","slides":[]}')).toThrow(/valide/);
  });
});

describe('thèmes', () => {
  it('couleurs', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(luminance('#FFFFFF')).toBeCloseTo(1);
    expect(readableOn('#FFFFFF')).toBe('#14141A');
    expect(readableOn('#14213D')).toBe('#FFFFFF');
  });
  it('charte sombre : texte lisible sur les slides titre', () => {
    const t = brandTheme({ ...DEFAULT_BRAND, background: '#101010', text: '#FAFAFA' });
    expect(luminance(t.colors.heroText)).toBeGreaterThan(0.5);
  });
});

function ai(p: Partial<AiSlide>): AiSlide {
  return { ...fromSlide(blankSlide('bullets')), ...p };
}

describe('conversion des slides IA', () => {
  it('aller-retour sur toutes les mises en page', () => {
    for (const l of LAYOUTS) {
      const s = blankSlide(l);
      const back = toSlide(fromSlide(s), s.id);
      expect(back.layout).toBe(l);
      expect(back.id).toBe(s.id);
    }
  });
  it('corrige les incohérences', () => {
    const q = toSlide(ai({ layout: 'quiz', quiz: { question: 'Q', options: ['a', 'b'], answer: 7, explanation: null } }));
    expect(q.quiz?.answer).toBe(1);
    const missing = toSlide(ai({ layout: 'chart', chart: null }));
    expect(missing.layout).toBe('bullets');
    const c = toSlide(ai({ layout: 'chart', chart: { type: 'bar', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1] }], unit: null } }));
    expect(c.chart?.series[0]?.values).toEqual([1, 0, 0]);
  });
  it('le schéma valide une sortie type', () => {
    const r = AiDeckSchema.safeParse({ title: 'T', slides: [fromSlide(blankSlide('stats'))] });
    expect(r.success).toBe(true);
  });
});

describe('live', () => {
  it('un vote par participant, le dernier compte', () => {
    const t = new Tally();
    t.vote('s', 'u1', 0, 3);
    t.vote('s', 'u2', 0, 3);
    t.vote('s', 'u1', 2, 3);
    expect(t.vote('s', 'u3', 5, 3)).toBe(false);
    expect(t.counts('s', 3)).toEqual([1, 0, 1]);
    t.reset('s');
    expect(t.counts('s', 3)).toEqual([0, 0, 0]);
  });
  it('valide les messages du public', () => {
    expect(isGuestMsg({ t: 'vote', slideId: 'a', voter: 'b', choice: 1 })).toBe(true);
    expect(isGuestMsg({ t: 'vote', slideId: 'a', voter: 'b', choice: 1.5 })).toBe(false);
    expect(isGuestMsg('x')).toBe(false);
  });
});

describe('divers', () => {
  it('URL vidéo intégrée', () => {
    expect(embedUrl('https://www.youtube.com/watch?v=abc123')).toBe('https://www.youtube-nocookie.com/embed/abc123');
    expect(embedUrl('https://youtu.be/abc123')).toBe('https://www.youtube-nocookie.com/embed/abc123');
    expect(embedUrl('https://vimeo.com/42')).toBe('https://player.vimeo.com/video/42');
    expect(embedUrl('https://example.com/v.mp4')).toBeNull();
  });
  it('saisie de nombres à la française', () => {
    expect(parseNumbers('1,5 ; 2 ; 1 000')).toEqual([1.5, 2, 1000]);
  });
  it('changer de mise en page garde le contenu et complète le manquant', () => {
    const s = { ...blankSlide('bullets'), title: 'Mon titre' };
    const c = changeLayout(s, 'chart');
    expect(c.title).toBe('Mon titre');
    expect(c.chart).toBeDefined();
    expect(c.id).toBe(s.id);
  });
});
