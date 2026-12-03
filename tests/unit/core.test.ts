import { describe, expect, it } from 'vitest';
import { block, convertBlock, frameHeight, newDeck, newFrame, type Frame } from '../../src/core/model';
import { addFrame, duplicateFrame, insertBlock, movePath, removeFrame } from '../../src/core/ops';
import { buildPlan, buildSteps } from '../../src/core/build';
import { deckFromJson, deckToJson } from '../../src/core/io';
import { upgrade } from '../../src/core/migrate';
import { arrange, bounds } from '../../src/core/arrange';
import { sanitize } from '../../src/core/rich';
import { DECK_TEMPLATES, FRAME_PRESETS, deckFromTemplate } from '../../src/core/templates';
import { DEFAULT_BRAND, THEME_IDS, contrast, getTheme, luminance, mix, readableOn, toneColors } from '../../src/core/themes';
import { AiDeckSchema, fromFrame, toBlock, toFrame } from '../../src/ai/schema';
import { Tally, isGuestMsg } from '../../src/live/protocol';
import { embedUrl } from '../../src/ui/media';
import { parseNumbers } from '../../src/features/editor/fields';
import { firstGradientColor, parseColor, tidyParas } from '../../src/export/scene';
import { camFor, flight } from '../../src/features/present/camera';
import { sampleDeck, v1Deck } from './fixtures';

const frame = (title: string, p: Partial<Frame> = {}) => newFrame({ blocks: [block('heading', { text: title, level: 2 })], ...p });

describe('opérations sur la présentation', () => {
  const base = () => newDeck('Test', 'aurore', [frame('a'), frame('b'), frame('c')]);

  it('ajoute une frame après une autre dans le parcours et sur la toile', () => {
    const d = base();
    const n = frame('n');
    const out = addFrame(d, n, d.path[0]);
    expect(out.path.indexOf(n.id)).toBe(1);
    expect(out.frames).toHaveLength(4);
  });

  it('supprimer une frame retire ses étapes et les liens qui la visent', () => {
    const d = base();
    const target = d.frames[2]!;
    const linked = { ...d, frames: d.frames.map((f, i) => (i === 0 ? { ...f, blocks: [...f.blocks, block('buttons', { items: [{ label: 'x', targetId: target.id }] })] } : f)) };
    const out = removeFrame(linked, target.id);
    expect(out.path).not.toContain(target.id);
    const btn = out.frames[0]!.blocks.find((b) => b.type === 'buttons');
    expect(btn?.type === 'buttons' && btn.items).toEqual([]);
  });

  it('duplique avec de nouveaux identifiants', () => {
    const d = base();
    const { deck, newId } = duplicateFrame(d, d.path[1]!);
    const copy = deck.frames.find((f) => f.id === newId)!;
    expect(deck.path.indexOf(newId)).toBe(2);
    expect(copy.blocks[0]!.id).not.toBe(d.frames[1]!.blocks[0]!.id);
  });

  it('réordonne le parcours et insère des blocs', () => {
    const d = base();
    expect(movePath(d, 0, 2).path).toEqual([d.path[1], d.path[2], d.path[0]]);
    expect(movePath(d, 0, -1)).toBe(d);
    const b = block('text', { text: 'x', size: 'md' });
    const out = insertBlock(d, d.path[0]!, b, d.frames[0]!.blocks[0]!.id);
    expect(out.frames[0]!.blocks[1]!.id).toBe(b.id);
  });

  it('convertit une liste en un autre type de liste sans perdre le texte', () => {
    const b = block('bullets', { items: ['Un', 'Deux'], style: 'dot' });
    const c = convertBlock(b, 'cards');
    expect(c.type).toBe('cards');
    expect(c.id).toBe(b.id);
    expect(c.type === 'cards' && c.items.map((i) => i.title)).toEqual(['Un', 'Deux']);
  });
});

describe('dévoilement progressif', () => {
  it('le titre reste visible, chaque élément de liste est une étape', () => {
    const f = newFrame({ build: true, blocks: [block('heading', { text: 'T', level: 2 }), block('bullets', { items: ['a', 'b', 'c'], style: 'dot' }), block('chart', { chart: { type: 'bar', labels: ['x'], series: [{ name: 's', values: [1] }] } })] });
    const plan = buildPlan(f);
    expect(plan.start.get(f.blocks[0]!.id)).toBe(-1);
    expect(plan.start.get(f.blocks[1]!.id)).toBe(0);
    expect(plan.start.get(f.blocks[2]!.id)).toBe(3);
    expect(buildSteps(f)).toBe(4);
    expect(buildSteps({ ...f, build: false })).toBe(0);
  });
});

describe('fichiers et migration', () => {
  it('aller-retour JSON fidèle, nouvel identifiant de présentation', () => {
    const d = sampleDeck();
    const back = deckFromJson(deckToJson(d));
    expect(back.id).not.toBe(d.id);
    expect(back.path).toEqual(d.path);
    expect(back.frames.map((f) => f.id)).toEqual(d.frames.map((f) => f.id));
  });

  it('refuse un fichier invalide avec un message clair', () => {
    expect(() => deckFromJson('pas du json')).toThrow(/JSON/);
    expect(() => deckFromJson('{"title":"x"}')).toThrow(/valide/);
  });

  it('migre une présentation V1 : une frame par slide, liens et pied de page conservés', () => {
    const v1 = v1Deck();
    const d = upgrade(v1);
    expect(d.version).toBe(2);
    expect(d.frames).toHaveLength(v1.slides.length);
    expect(d.path).toHaveLength(v1.slides.length);
    expect(d.footer).toBe('Master 2');
    const links = d.frames.flatMap((f) => f.blocks.flatMap((b) => (b.type === 'buttons' ? b.items : [])));
    expect(links.length).toBe(1);
    expect(d.frames.some((f) => f.id === links[0]!.targetId)).toBe(true);
    // Le fichier V1 se relit aussi.
    expect(deckFromJson(JSON.stringify(v1)).version).toBe(2);
  });
});

describe('modèles et disposition', () => {
  it('chaque modèle produit un parcours valide', () => {
    for (const t of DECK_TEMPLATES) {
      const d = deckFromTemplate(t);
      expect(d.path.length, t.id).toBeGreaterThan(3);
      for (const id of d.path) expect(d.frames.some((f) => f.id === id), t.id).toBe(true);
      expect(THEME_IDS).toContain(d.themeId);
    }
    expect(FRAME_PRESETS.length).toBeGreaterThanOrEqual(20);
  });

  it('« thèmes » : bulles rondes, enfants dans la moitié basse, vue d’ensemble', () => {
    const sec = (t: string) => newFrame({ tone: 'hero', blocks: [block('heading', { text: t, level: 1 })] });
    const frames = [frame('Titre'), frame('Intro'), sec('Partie 1'), frame('A'), frame('B'), sec('Partie 2'), frame('C'), sec('Fin')];
    const d = arrange(newDeck('T', 'aurore', frames), 'topics');
    const bubble = d.frames.find((f) => f.id === frames[2]!.id)!;
    expect(bubble.shape).toBe('circle');
    expect(bubble.valign).toBe('top');
    const child = d.frames.find((f) => f.id === frames[3]!.id)!;
    expect(child.x).toBeGreaterThan(bubble.x);
    expect(child.y).toBeGreaterThan(bubble.y + frameHeight(bubble) / 2 - frameHeight(child));
    // L'intro (avant la première section) n'est pas dans une bulle.
    expect(d.frames.filter((f) => f.shape === 'circle')).toHaveLength(2);
    const ov = d.frames.find((f) => f.shape === 'invisible')!;
    const b = bounds(d.frames.filter((f) => f.shape !== 'invisible'));
    expect(ov.x).toBeLessThanOrEqual(b.x);
    expect(d.path.filter((id) => id === ov.id).length).toBeGreaterThanOrEqual(2);
  });
});

describe('thèmes', () => {
  it('couleurs', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(luminance('#FFFFFF')).toBeCloseTo(1);
    expect(readableOn('#14213D')).toBe('#FFFFFF');
  });
  it('texte lisible dans tous les thèmes et ambiances', () => {
    for (const id of THEME_IDS) {
      const t = getTheme(id, DEFAULT_BRAND);
      for (const tone of ['default', 'soft', 'hero'] as const) {
        const c = toneColors(t, tone);
        expect(contrast(c.text, c.bg), `${id}/${tone}`).toBeGreaterThan(4.5);
      }
    }
  });
});

describe('conversion IA', () => {
  it('aller-retour frame vers IA vers frame : identifiant et blocs conservés', () => {
    for (const p of FRAME_PRESETS) {
      const f = p.make();
      const back = toFrame(fromFrame(f), f);
      expect(back.id, p.id).toBe(f.id);
      expect(back.blocks.length, p.id).toBeGreaterThan(0);
    }
  });
  it('corrige les sorties incohérentes', () => {
    const q = toBlock({ type: 'quiz', question: 'Q', options: ['a', 'b'], answer: 7, explanation: null });
    expect(q?.type === 'quiz' && q.quiz.answer).toBe(1);
    const c = toBlock({ type: 'chart', chartType: 'bar', labels: ['a', 'b', 'c'], series: [{ name: 's', values: [1] }], unit: null });
    expect(c?.type === 'chart' && c.chart.series[0]!.values).toEqual([1, 0, 0]);
    expect(toBlock({ type: 'diagram', kind: 'cycle', items: [{ label: 'seul', text: null }] })).toBeNull();
    const h = toBlock({ type: 'heading', text: 'Un <script>x</script><b>titre</b>', level: '2', kicker: null });
    expect(h?.type === 'heading' && h.text).toBe('Un x<b>titre</b>');
  });
  it('le schéma valide une sortie type', () => {
    const r = AiDeckSchema.safeParse({ title: 'T', arrangement: 'topics', frames: [fromFrame(FRAME_PRESETS[0]!.make())] });
    expect(r.success).toBe(true);
  });
});

describe('export : lecture des couleurs calculées', () => {
  it('formats rgb, rgba, color(srgb) et hexadécimal', () => {
    expect(parseColor('rgb(255, 0, 128)')).toEqual({ hex: '#FF0080', a: 1 });
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual({ hex: '#000000', a: 0.5 });
    expect(parseColor('color(srgb 1 0.5 0 / 0.25)')).toEqual({ hex: '#FF8000', a: 0.25 });
    expect(parseColor('#abc')).toEqual({ hex: '#AABBCC', a: 1 });
    expect(parseColor('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseColor('transparent')).toBeNull();
    expect(firstGradientColor('linear-gradient(90deg, rgb(10, 20, 30), rgb(0, 0, 0))')?.hex).toBe('#0A141E');
  });
  it('fusionne les segments de même style et retire les blancs', () => {
    const p = tidyParas([{ runs: [] }, { runs: [{ text: '  Bon', bold: true }, { text: 'jour ', bold: true }] }, { runs: [] }]);
    expect(p).toEqual([{ runs: [{ text: 'Bonjour', bold: true }] }]);
  });
});

describe('caméra de présentation', () => {
  it('cadre une frame et vole entre deux frames', () => {
    const a = newFrame({ x: 0, y: 0, w: 1280 });
    const b = newFrame({ x: 20000, y: 0, w: 640 });
    const ca = camFor(a, 1280, 720);
    const cb = camFor(b, 1280, 720);
    expect(ca.z).toBeCloseTo(1);
    expect(cb.z).toBeCloseTo(2);
    const fl = flight(ca, cb, 1280, 720);
    expect(fl.at(0).cx).toBeCloseTo(ca.cx);
    expect(fl.at(1).cx).toBeCloseTo(cb.cx);
    // Recul au milieu du trajet (effet de zoom arrière).
    expect(fl.at(0.5).z).toBeLessThan(Math.min(ca.z, cb.z));
    expect(fl.duration).toBeLessThanOrEqual(2200);
  });
});

describe('divers', () => {
  it('live : un vote par participant, le dernier compte', () => {
    const t = new Tally();
    t.vote('s', 'u1', 0, 3);
    t.vote('s', 'u2', 0, 3);
    t.vote('s', 'u1', 2, 3);
    expect(t.vote('s', 'u3', 5, 3)).toBe(false);
    expect(t.counts('s', 3)).toEqual([1, 0, 1]);
    expect(isGuestMsg({ t: 'vote', slideId: 'a', voter: 'b', choice: 1.5 })).toBe(false);
  });
  it('URL vidéo intégrée', () => {
    expect(embedUrl('https://youtu.be/abc123')).toBe('https://www.youtube-nocookie.com/embed/abc123');
    expect(embedUrl('https://example.com/v.mp4')).toBeNull();
  });
  it('nombres à la française et texte riche nettoyé', () => {
    expect(parseNumbers('1,5 ; 2 ; 1 000')).toEqual([1.5, 2, 1000]);
    expect(sanitize('<div>a</div><div>b <strong>c</strong><span>d</span></div>')).toBe('a<br>b <b>c</b>d');
  });
});

describe('sorties structurées', () => {
  it('schéma sans énumération d’icônes (grammaire compacte)', async () => {
    const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
    const { AiDeckSchema } = await import('../../src/ai/schema');
    const s = JSON.stringify((betaZodOutputFormat(AiDeckSchema) as unknown as { schema: unknown }).schema);
    expect(s).not.toContain('Lightbulb');
    expect(s.length).toBeLessThan(5000);
  });
  it('lit une réponse JSON libre et la valide', async () => {
    const { parseLoose, SYSTEM } = await import('../../src/ai/generate');
    const { AiOneFrameSchema, toFrame } = await import('../../src/ai/schema');
    const frame = { layout: 'stack', shape: 'rect', tone: 'default', valign: 'center', imageIdea: null, notes: 'n', build: false,
      blocks: [{ type: 'cards', variant: 'icons', items: [{ icon: 'Inconnue', title: 'A', text: 'b' }] }] };
    const out = parseLoose(AiOneFrameSchema, 'Voici :\n```json\n' + JSON.stringify({ frame }) + '\n```');
    expect(out).not.toBeNull();
    const b = toFrame(out!.frame).blocks[0];
    expect(b?.type === 'cards' && b.items[0]?.icon).toBe('Sparkles');
    expect(parseLoose(AiOneFrameSchema, '{"frame":{}}')).toBeNull();
    expect(SYSTEM).toContain('Lightbulb');
  });
});
