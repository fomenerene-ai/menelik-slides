import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildGroups, buildTimingXml, fileName, scenesToPptx, transitionXml } from '../../src/export/pptx';
import type { Scene } from '../../src/export/scene';
import { DEFAULT_BRAND, getTheme } from '../../src/core/themes';

const theme = getTheme('corporate', DEFAULT_BRAND);
const font = 'Inter';

function scenes(): Scene[] {
  return [
    {
      frameId: 'a',
      bg: '#14213D',
      notes: 'Bonjour le jury.',
      transition: 'auto',
      items: [
        { t: 'shape', shape: 'roundRect', x: 80, y: 80, w: 400, h: 200, radius: 24, fill: '#FFFFFF', fillAlpha: 0.1, line: '#FFFFFF', lineW: 2, shadow: true },
        { t: 'text', x: 100, y: 100, w: 900, h: 80, paras: [{ runs: [{ text: 'Titre ' }, { text: 'clé', bold: true, color: '#F59E0B' }] }], font, size: 64, color: '#FFFFFF', align: 'left', lineHeight: 1.1, tracking: 0 },
        { t: 'text', x: 100, y: 300, w: 400, h: 40, paras: [{ runs: [{ text: 'Aller au détail' }] }], font, size: 24, color: '#FFFFFF', align: 'left', lineHeight: 1.3, tracking: 1, link: 'c' },
        { t: 'line', x: 100, y: 400, w: 300, h: 0, color: '#F59E0B', width: 4, arrowEnd: true, dash: true },
      ],
    },
    {
      frameId: 'b',
      bg: '#FFFFFF',
      notes: '',
      transition: 'fade',
      items: [
        { t: 'text', x: 80, y: 60, w: 900, h: 60, paras: [{ runs: [{ text: 'Trois points' }] }], font, size: 44, color: '#14213D', align: 'left', lineHeight: 1.1, tracking: 0 },
        { t: 'text', x: 80, y: 160, w: 900, h: 40, step: 0, paras: [{ runs: [{ text: 'Un' }] }], font, size: 26, color: '#14213D', align: 'left', lineHeight: 1.3, tracking: 0 },
        { t: 'shape', shape: 'ellipse', x: 60, y: 170, w: 12, h: 12, step: 0, fill: '#2563EB' },
        { t: 'text', x: 80, y: 220, w: 900, h: 40, step: 1, paras: [{ runs: [{ text: 'Deux' }] }], font, size: 26, color: '#14213D', align: 'left', lineHeight: 1.3, tracking: 0 },
        { t: 'text', x: 80, y: 280, w: 900, h: 40, step: 2, paras: [{ runs: [{ text: 'Trois' }] }], font, size: 26, color: '#14213D', align: 'left', lineHeight: 1.3, tracking: 0 },
      ],
    },
    {
      frameId: 'c',
      bg: '#FFFFFF',
      notes: 'Les chiffres.',
      transition: 'none',
      items: [
        { t: 'chart', x: 80, y: 120, w: 560, h: 400, chart: { type: 'donut', labels: ['A', 'B'], series: [{ name: 'Part', values: [60, 40] }], unit: '%' }, colors: theme.chart, text: '#111111', muted: '#666666', grid: '#DDDDDD', font },
        { t: 'chart', x: 660, y: 120, w: 560, h: 400, chart: { type: 'hbar', labels: ['x', 'y'], series: [{ name: 'S1', values: [1, 2] }, { name: 'S2', values: [3, 4] }], unit: 'k€' }, colors: theme.chart, text: '#111111', muted: '#666666', grid: '#DDDDDD', font },
        {
          t: 'table',
          x: 80,
          y: 540,
          w: 600,
          h: 120,
          rows: [
            [{ text: 'Critère', fill: '#14213D', color: '#FFFFFF', bold: true, size: 20, font, align: 'left' }, { text: 'Nous', fill: '#14213D', color: '#FFFFFF', bold: true, size: 20, font, align: 'left' }],
            [{ text: 'Prix', color: '#111111', bold: false, size: 20, font, align: 'left' }, { text: '29 €', color: '#111111', bold: false, size: 20, font, align: 'left' }],
          ],
          colW: [300, 300],
          rowH: [60, 60],
          border: '#DDDDDD',
        },
      ],
    },
  ];
}

describe('export PPTX', () => {
  it('produit un fichier valide : diapositives, notes, transitions, dévoilements, liens, graphiques et tableau natifs', async () => {
    const blob = await scenesToPptx(scenes(), { title: 'Test', author: 'Moi', theme });
    const buf = Buffer.from(await blob.arrayBuffer());
    if (process.env.PPTX_OUT) {
      mkdirSync(process.env.PPTX_OUT, { recursive: true });
      writeFileSync(`${process.env.PPTX_OUT}/sample.pptx`, buf);
    }
    const zip = await JSZip.loadAsync(buf);
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides).toHaveLength(3);

    const s1 = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(s1).toContain('<p:zoom/>');
    expect(s1).toContain('ppaction://hlinksldjump');
    expect(s1).toContain('prstGeom prst="roundRect"');
    expect(s1).toContain('Titre ');

    const s2 = await zip.file('ppt/slides/slide2.xml')!.async('string');
    expect(s2).toContain('<p:fade/>');
    // Ordre exigé par le schéma : clrMapOvr, transition, timing.
    expect(s2.indexOf('</p:clrMapOvr>')).toBeLessThan(s2.indexOf('<p:transition'));
    expect(s2.indexOf('<p:transition')).toBeLessThan(s2.indexOf('<p:timing>'));
    // 3 étapes = 3 clics ; la puce de la première étape apparaît avec son texte.
    expect(s2.match(/nodeType="clickEffect"/g)).toHaveLength(3);
    expect(s2.match(/nodeType="withEffect"/g)).toHaveLength(1);

    const s3 = await zip.file('ppt/slides/slide3.xml')!.async('string');
    expect(s3).not.toContain('<p:transition');
    expect(s3).toContain('<a:tbl>');

    const notes = Object.keys(zip.files).filter((f) => /notesSlide\d+\.xml$/.test(f));
    expect(notes.length).toBeGreaterThanOrEqual(2);
    const charts = Object.keys(zip.files).filter((f) => /ppt\/charts\/chart\d+\.xml$/.test(f));
    expect(charts).toHaveLength(2);
  });

  it('groupes de dévoilement triés par étape', () => {
    const xml = '<p:cNvPr id="7" name="MS_S2_3"/><p:cNvPr id="4" name="MS_S0_1"/><p:cNvPr id="5" name="MS_S0_2"/><p:cNvPr id="9" name="Autre"/>';
    expect(buildGroups(xml)).toEqual([['4', '5'], ['7']]);
    expect(buildTimingXml([])).toBe('');
  });

  it('XML de transition', () => {
    expect(transitionXml('none')).toBe('');
    expect(transitionXml('slide')).toContain('push');
    expect(transitionXml('auto')).toContain('zoom');
  });

  it('nom de fichier sûr', () => {
    expect(fileName('Soutenance : thèse « IA » 2026', 'pptx')).toBe('Soutenance-these-IA-2026.pptx');
  });
});
