import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { writeFileSync, mkdirSync } from 'node:fs';
import { exportPptx, fileName, transitionXml } from '../../src/export/pptx';
import { getTheme, DEFAULT_BRAND, THEME_IDS } from '../../src/core/themes';
import { sampleDeck } from './fixtures';

describe('export PPTX', () => {
  it('produit un fichier valide avec une slide par slide, notes, transitions et animations', async () => {
    const deck = sampleDeck();
    const blob = await exportPptx(deck, getTheme('corporate', DEFAULT_BRAND), { joinHint: 'Réponses en direct' });
    const buf = Buffer.from(await blob.arrayBuffer());
    if (process.env.PPTX_OUT) {
      mkdirSync(process.env.PPTX_OUT, { recursive: true });
      writeFileSync(`${process.env.PPTX_OUT}/sample.pptx`, buf);
    }
    const zip = await JSZip.loadAsync(buf);
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides.length).toBe(deck.slides.length);

    const bulletsIdx = deck.slides.findIndex((s) => s.layout === 'bullets') + 1;
    const xml = await zip.file(`ppt/slides/slide${bulletsIdx}.xml`)!.async('string');
    expect(xml).toContain('<p:fade/>');
    expect(xml).toContain('<p:bldP');
    // Ordre exigé par le schéma : clrMapOvr, transition, timing.
    expect(xml.indexOf('</p:clrMapOvr>')).toBeLessThan(xml.indexOf('<p:transition'));
    expect(xml.indexOf('<p:transition')).toBeLessThan(xml.indexOf('<p:timing>'));
    // 3 puces = 3 étapes de clic
    expect(xml.match(/nodeType="clickEffect"/g)?.length).toBe(3);

    const agendaXml = await zip.file('ppt/slides/slide3.xml')!.async('string');
    expect(agendaXml).toContain('ppaction://hlinksldjump');

    const notes = Object.keys(zip.files).filter((f) => /notesSlide\d+\.xml$/.test(f));
    expect(notes.length).toBeGreaterThan(0);
    const charts = Object.keys(zip.files).filter((f) => /ppt\/charts\/chart\d+\.xml$/.test(f));
    expect(charts.length).toBe(3);
  });

  it('exporte chaque thème', async () => {
    for (const id of THEME_IDS) {
      const blob = await exportPptx(sampleDeck(), getTheme(id, DEFAULT_BRAND));
      expect(blob.size).toBeGreaterThan(10000);
    }
  });

  it('XML de transition', () => {
    expect(transitionXml('none')).toBe('');
    expect(transitionXml('slide')).toContain('push');
  });

  it('nom de fichier sûr', () => {
    expect(fileName('Soutenance : thèse « IA » 2026', 'pptx')).toBe('Soutenance-these-IA-2026.pptx');
  });
});
