import { describe, expect, it } from 'vitest';
import { block, newDeck, newFrame, type Frame } from '../../src/core/model';
import { withImage, withMedia } from '../../src/core/ops';
import { sanitizeSvg, svgDataUrl } from '../../src/images/svg';
import { applySlots, emptySlots } from '../../src/images/slots';
import { unsplashPhoto } from '../../src/images/sources';
import { addTime, drift, fmtMs, paceLabel, plannedFor, summarize } from '../../src/core/rehearsal';
import { isPhoneMsg, isRemoteHostMsg } from '../../src/live/remote';
import { isSyncMsg } from '../../src/features/present/sync';
import { toFrame } from '../../src/ai/schema';

const credit = { name: 'Ada', url: 'https://unsplash.com/@ada?utm_source=menelik_slides&utm_medium=referral', source: 'Unsplash' };

describe('illustrations SVG', () => {
  it('retire scripts, gestionnaires et liens externes', () => {
    const svg = sanitizeSvg(
      `<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><rect width="10" height="10" fill="url(#g)" onclick="x()"/><a href="javascript:alert(1)"><circle r="2"/></a><image href="https://evil.example/x.png"/><use href="#g"/><use href="https://evil.example/s.svg#a"/></svg>`,
    );
    expect(svg).toBeTruthy();
    expect(svg).not.toMatch(/script|onload|onclick|javascript|evil\.example/i);
    expect(svg).toContain('fill="url(#g)"');
    expect(svg).toContain('href="#g"');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
  });

  it('déduit le viewBox des dimensions, refuse un SVG sans taille', () => {
    expect(sanitizeSvg('<svg width="160" height="90"><rect width="1" height="1"/></svg>')).toContain('viewBox="0 0 160 90"');
    expect(sanitizeSvg('<svg><rect/></svg>')).toBeNull();
    expect(sanitizeSvg('pas du svg')).toBeNull();
  });

  it('encode en data URL', () => {
    expect(svgDataUrl('<svg/>')).toMatch(/^data:image\/svg\+xml;base64,/);
  });
});

describe('images posées dans les frames', () => {
  it('remplace l’idée de l’IA par l’image et garde le crédit', () => {
    const b = block('image', { fit: 'cover', src: '', alt: 'Panneaux solaires au Sahel', caption: 'Panneaux solaires au Sahel' });
    const out = withImage(b, { src: 'https://images.unsplash.com/p', alt: 'Solar panels', credit });
    expect(out).toMatchObject({ src: 'https://images.unsplash.com/p', alt: 'Solar panels', caption: '', credit });
    const kept = withImage(block('image', { fit: 'cover', src: '', alt: '', caption: 'Ma légende' }), { src: 'data:x' });
    expect(kept).toMatchObject({ caption: 'Ma légende', src: 'data:x' });
    expect('credit' in kept).toBe(false);
  });

  it('pose l’image latérale et oublie l’idée', () => {
    const f = withMedia(newFrame({ layout: 'split', mediaIdea: 'un marché', mediaCredit: credit }), { src: 'data:y' });
    expect(f.media).toBe('data:y');
    expect(f.mediaIdea).toBeUndefined();
    expect(f.mediaCredit).toBeUndefined();
  });

  it('l’idée d’image de l’IA devient un emplacement à remplir', () => {
    const f = toFrame({ layout: 'split', shape: 'rect', tone: 'default', valign: 'top', blocks: [], imageIdea: 'un marché coloré à Dakar', notes: 'À dire.', build: false });
    expect(f.mediaIdea).toBe('un marché coloré à Dakar');
    expect(f.notes).not.toContain('Image suggérée');
  });
});

describe('remplir les images', () => {
  const head = (t: string) => block('heading', { text: t, level: 2 });
  const deck = () => {
    const a = newFrame({ layout: 'split', mediaIdea: 'soleil', blocks: [head('Solaire')] });
    const b = newFrame({ layout: 'cover', blocks: [head('Titre')] });
    const c = newFrame({ blocks: [head('Galerie'), block('image', { fit: 'cover', src: '', alt: 'un barrage', caption: 'un barrage' }), block('image', { fit: 'cover', src: 'data:ok', alt: '' })] });
    const hors: Frame = newFrame({ layout: 'split', blocks: [head('Hors parcours')] });
    const d = newDeck('Énergie', 'aurore', [a, b, c]);
    return { ...d, frames: [...d.frames, hors] };
  };

  it('liste les emplacements vides du parcours, dans l’ordre', () => {
    const slots = emptySlots(deck());
    expect(slots.map((s) => [s.title, s.idea, s.ratio, !!s.blockId])).toEqual([
      ['Solaire', 'soleil', 'portrait', false],
      ['Titre', 'Titre', 'landscape', false],
      ['Galerie', 'un barrage', 'landscape', true],
    ]);
  });

  it('applique seulement les images choisies', () => {
    const d = deck();
    const slots = emptySlots(d);
    const picks = new Map([
      [slots[0]!.key, { src: 'data:1', alt: 'soleil', credit }],
      [slots[2]!.key, { src: 'data:3', alt: 'barrage' }],
    ]);
    const out = applySlots(d, slots, picks);
    expect(out.frames[0]).toMatchObject({ media: 'data:1', mediaCredit: credit });
    expect(out.frames[1]!.media).toBeFalsy();
    expect(out.frames[2]!.blocks[1]).toMatchObject({ src: 'data:3', caption: '' });
    expect(emptySlots(out)).toHaveLength(1);
  });
});

describe('Unsplash', () => {
  it('affiche depuis Unsplash, crédite le photographe, signale le téléchargement', async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (u: string, init?: RequestInit) => {
      calls.push([u, init]);
      return new Response('{}');
    }) as typeof fetch;
    try {
      const p = unsplashPhoto(
        { id: 'x1', alt_description: 'solar farm', description: null, urls: { regular: 'https://images.unsplash.com/r', small: 'https://images.unsplash.com/s' }, links: { download_location: 'https://api.unsplash.com/photos/x1/download' }, user: { name: 'Ada', links: { html: 'https://unsplash.com/@ada' } } },
        'CLE',
      );
      expect(p.src).toBe('https://images.unsplash.com/r');
      expect(p.thumb).toBe('https://images.unsplash.com/s');
      expect(p.credit).toEqual(credit);
      p.track?.();
      await Promise.resolve();
      expect(calls[0]?.[0]).toBe('https://api.unsplash.com/photos/x1/download');
      expect((calls[0]?.[1]?.headers as Record<string, string>).Authorization).toBe('Client-ID CLE');
    } finally {
      globalThis.fetch = orig;
    }
  });
});

describe('répétition', () => {
  const path = ['a', 'b', 'c', 'd'].map((t) => newFrame({ blocks: [block('heading', { text: t, level: 2 })] }));
  const ids = path.map((f) => f.id);

  it('formate les durées', () => {
    expect(fmtMs(0)).toBe('0:00');
    expect(fmtMs(75000)).toBe('1:15');
    expect(fmtMs(3725000)).toBe('1:02:05');
  });

  it('cumule le temps par frame', () => {
    let per = addTime({}, 'a', 1000);
    per = addTime(per, 'a', 500);
    per = addTime(per, 'b', -20);
    expect(per).toEqual({ a: 1500 });
  });

  it('répartit l’objectif selon la dernière répétition', () => {
    const r = { at: 0, totalMs: 4000, targetMs: 8000, perFrame: { [ids[0]!]: 1000, [ids[1]!]: 3000 } };
    expect(plannedFor(r, path, ids[1]!)).toBe(6000);
    expect(plannedFor(r, path, ids[2]!)).toBe(0);
    expect(plannedFor({ ...r, perFrame: {} }, path, ids[2]!)).toBe(2000);
    expect(plannedFor(undefined, path, ids[0]!)).toBeUndefined();
  });

  it('indique l’avance ou le retard', () => {
    const r = { at: 0, totalMs: 0, targetMs: 240000, perFrame: {} };
    expect(drift(r, path, 2, 150000)).toBe(30000);
    expect(paceLabel(30000)).toBe('En retard de 0:30');
    expect(paceLabel(-61000)).toBe('En avance de 1:01');
    expect(paceLabel(5000)).toBe('Dans les temps');
    expect(paceLabel(undefined)).toBe('');
  });

  it('résume avec la répétition précédente', () => {
    const prev = { at: 0, totalMs: 4000, targetMs: 0, perFrame: { [ids[0]!]: 4000 } };
    const { rows, total } = summarize(path, { [ids[0]!]: 2000, [ids[1]!]: 1000 }, prev, 60000);
    expect(total).toBe(3000);
    expect(rows[0]).toMatchObject({ label: 'a', ms: 2000, prev: 4000, planned: 60000 });
    expect(rows[1]!.prev).toBeUndefined();
  });
});

describe('messages de pilotage', () => {
  it('télécommande : seules les commandes connues passent', () => {
    expect(isPhoneMsg({ t: 'hello', token: 'abc' })).toBe(true);
    expect(isPhoneMsg({ t: 'cmd', cmd: 'next' })).toBe(true);
    expect(isPhoneMsg({ t: 'cmd', cmd: 'rm -rf' })).toBe(false);
    expect(isPhoneMsg({ t: 'hello' })).toBe(false);
    expect(isRemoteHostMsg({ t: 'denied' })).toBe(true);
    expect(isRemoteHostMsg(null)).toBe(false);
  });

  it('deuxième écran', () => {
    expect(isSyncMsg({ t: 'cmd', cmd: { c: 'next' } })).toBe(true);
    expect(isSyncMsg({ t: 'autre' })).toBe(false);
  });
});
