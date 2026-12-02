import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';
import { parseRels, parseXml, resolvePath, textOf, find } from '../../src/import/xml';
import { parseMarkdown, parsePlainText } from '../../src/import/markdown';
import { docToDeck, docToFrames, emptyDoc, type Doc } from '../../src/import/doc';
import { parseChart, parsePptx } from '../../src/import/pptx';
import { parseDocx } from '../../src/import/docx';
import { itemsToLines, pagesToDoc, type PdfPage } from '../../src/import/pdf';
import { kindOf } from '../../src/import';
import { normalizeUrl, fetchedText } from '../../src/import/url';
import { replaceFrames, resolveRefs, withRefs } from '../../src/ai/transform';
import { block, newDeck, newFrame, stripTags } from '../../src/core/model';
import { sanitize } from '../../src/core/rich';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const heads = (d: ReturnType<typeof docToFrames>) => d.map((f) => (f.blocks[0]?.type === 'heading' ? stripTags(f.blocks[0].text) : ''));

describe('xml', () => {
  it('analyse balises, attributs, entités et CDATA', () => {
    const r = parseXml('<?xml version="1.0"?><a x="1 &amp; 2"><b>t&lt;1&#233;</b><c/><![CDATA[<raw>]]></a>');
    const a = find(r, 'a');
    expect(a?.attrs.x).toBe('1 & 2');
    expect(textOf(find(r, 'b'))).toBe('t<1é');
    expect(textOf(a)).toContain('<raw>');
  });
  it('résout les chemins de relations', () => {
    expect(resolvePath('ppt/slides/', '../media/image1.png')).toBe('ppt/media/image1.png');
    const rels = parseRels('<Relationships><Relationship Id="rId2" Type="x/image" Target="../media/a.png"/><Relationship Id="rId3" Target="https://a.b" TargetMode="External"/></Relationships>', 'ppt/slides/');
    expect(rels.get('rId2')?.target).toBe('ppt/media/a.png');
    expect(rels.get('rId3')?.external).toBe(true);
  });
});

describe('markdown', () => {
  it('découpe en diapositives avec ---', () => {
    const doc = parseMarkdown('# Titre\nSous-titre\n\n---\n\n## Partie\n- un **gras**\n- deux\n  - sous\n\n<!-- notes : dire bonjour -->\n\n---\n\n## Fin\n> Une citation forte -- Auteur');
    expect(doc.kind).toBe('slides');
    expect(doc.title).toBe('Titre');
    const frames = docToFrames(doc);
    expect(frames).toHaveLength(3);
    expect(heads(frames)).toEqual(['Titre', 'Partie', 'Fin']);
    const list = frames[1]?.blocks.find((b) => b.type === 'bullets');
    expect(list?.type === 'bullets' && list.items).toEqual(['un <b>gras</b>', 'deux', '<i>sous</i>']);
    expect(frames[1]?.notes).toBe('dire bonjour');
    const q = frames[2]?.blocks.find((b) => b.type === 'quote');
    expect(q?.type === 'quote' && q.author).toBe('Auteur');
    expect(frames[0]?.tone).toBe('hero');
  });
  it('document : tableaux, images, découpage par titres et suites', () => {
    const long = Array.from({ length: 8 }, (_, i) => `Phrase numéro ${i} avec assez de mots pour remplir une frame correctement.`).join(' ');
    const md = `# Rapport\n\n## Contexte\n${long}\n\n${long}\n\n## Données\n| A | B |\n|---|---|\n| 1 | 2 |\n\n![Photo](https://exemple.com/p.jpg)\n\n![Locale](img/a.png)`;
    const doc = parseMarkdown(md);
    expect(doc.kind).toBe('document');
    expect(doc.warnings.some((w) => w.includes('img/a.png'))).toBe(true);
    const frames = docToFrames(doc);
    const titles = heads(frames);
    expect(titles[0]).toBe('Rapport');
    expect(titles).toContain('Contexte (suite)');
    const data = frames.filter((f) => /Données/.test(titles[frames.indexOf(f)] ?? ''));
    expect(data.some((f) => f.blocks.some((b) => b.type === 'table'))).toBe(true);
    expect(data.some((f) => f.media === 'https://exemple.com/p.jpg' || f.blocks.some((b) => b.type === 'image'))).toBe(true);
    const deck = docToDeck(doc, 'aurore');
    expect(deck.title).toBe('Rapport');
    expect(deck.assets).toHaveLength(1);
    expect(deck.path).toHaveLength(deck.frames.length);
  });
  it('texte brut : lignes courtes isolées en titres, puces', () => {
    const doc = parsePlainText('Mon exposé\n\nIntroduction\n\nVoici le contexte du projet, en quelques phrases.\n\n• premier point\n• second point');
    const frames = docToFrames(doc);
    expect(heads(frames)[0]).toBe('Mon exposé');
    expect(frames.some((f) => f.blocks.some((b) => b.type === 'bullets'))).toBe(true);
  });
});

describe('pptx', () => {
  it('relit une présentation PowerPoint : ordre, titres, puces, image, tableau, graphique, notes', async () => {
    const p = new PptxGenJS();
    p.title = 'Mon deck';
    const s1 = p.addSlide();
    s1.addText('Grand titre', { x: 0.5, y: 0.5, w: 9, h: 1, fontSize: 40, bold: true });
    s1.addText('Sous-titre', { x: 0.5, y: 2, w: 9, h: 1 });
    s1.addNotes('Notes de la une');
    const s2 = p.addSlide();
    s2.addText('Deuxième', { x: 0.5, y: 0.3, w: 9, h: 1 });
    s2.addText(
      [
        { text: 'Point A', options: { bullet: true } },
        { text: 'Point B', options: { bullet: true } },
      ],
      { x: 0.5, y: 1.5, w: 5, h: 2 },
    );
    s2.addImage({ data: `image/png;base64,${PNG}`, x: 6, y: 1.5, w: 2, h: 2 });
    const s3 = p.addSlide();
    s3.addTable([[{ text: 'Année' }, { text: 'Total' }], [{ text: '2025' }, { text: '12' }]], { x: 0.5, y: 0.5, w: 6 });
    s3.addChart(p.ChartType.bar, [{ name: 'Ventes', labels: ['T1', 'T2'], values: [3, 5] }], { x: 0.5, y: 2.5, w: 6, h: 3 });
    const buf = (await p.write({ outputType: 'uint8array' })) as Uint8Array;

    const doc = await parsePptx(buf);
    expect(doc.kind).toBe('slides');
    expect(doc.title).toBe('Mon deck');
    const frames = docToFrames(doc);
    expect(frames).toHaveLength(3);
    expect(frames[0]?.notes).toBe('Notes de la une');
    const txt = JSON.stringify(frames[0]?.blocks);
    expect(txt).toContain('Grand titre');
    expect(txt).toContain('Sous-titre');
    // Zones de texte libres : le plus gros corps devient le titre.
    expect(heads(frames)[0]).toBe('Grand titre');
    expect(frames[0]?.tone).toBe('hero');
    const b2 = frames[1]?.blocks.find((b) => b.type === 'bullets');
    expect(b2?.type === 'bullets' && b2.items).toEqual(['Point A', 'Point B']);
    expect(frames[1]?.media ?? frames[1]?.blocks.find((b) => b.type === 'image')).toBeTruthy();
    expect(doc.assets).toHaveLength(1);
    const t = frames[2]?.blocks.find((b) => b.type === 'table');
    expect(t?.type === 'table' && t.rows).toEqual([
      ['Année', 'Total'],
      ['2025', '12'],
    ]);
    const c = frames[2]?.blocks.find((b) => b.type === 'chart');
    expect(c?.type === 'chart' && c.chart).toMatchObject({ type: 'bar', labels: ['T1', 'T2'], series: [{ name: 'Ventes', values: [3, 5] }] });
  });
  it('graphique en secteurs', () => {
    const xml = '<c:chartSpace><c:chart><c:plotArea><c:doughnutChart><c:ser><c:tx><c:strRef><c:strCache><c:pt idx="0"><c:v>Parts</c:v></c:pt></c:strCache></c:strRef></c:tx><c:cat><c:strRef><c:strCache><c:pt idx="0"><c:v>A</c:v></c:pt><c:pt idx="1"><c:v>B</c:v></c:pt></c:strCache></c:strRef></c:cat><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>40</c:v></c:pt><c:pt idx="1"><c:v>60</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:doughnutChart></c:plotArea></c:chart></c:chartSpace>';
    expect(parseChart(xml)).toEqual({ type: 'donut', labels: ['A', 'B'], series: [{ name: 'Parts', values: [40, 60] }] });
  });
});

describe('docx', () => {
  it('relit un document Word : styles, listes numérotées, gras, tableau, image', async () => {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const p = (style: string, runs: string, num = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${num}</w:pPr>${runs}</w:p>`;
    const r = (t: string, b = false) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
    const numPr = (id: string) => `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id}"/></w:numPr>`;
    const body = [
      p('Titre', r('Le projet')),
      p('Titre1', r('Contexte')),
      p('', r('Un ') + r('fait', true) + r(' marquant.')),
      p('', r('Étape une'), numPr('1')),
      p('', r('Étape deux'), numPr('1')),
      p('Titre1', r('Chiffres')),
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>X</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Y</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
      '<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="i" descr="Schéma"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="rId5"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>',
    ].join('');
    const zip = new JSZip();
    zip.file('word/document.xml', `<w:document ${W}><w:body>${body}</w:body></w:document>`);
    zip.file('word/styles.xml', `<w:styles ${W}><w:style w:styleId="Titre"><w:name w:val="Title"/></w:style><w:style w:styleId="Titre1"><w:name w:val="heading 1"/></w:style></w:styles>`);
    zip.file('word/numbering.xml', `<w:numbering ${W}><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num></w:numbering>`);
    zip.file('word/_rels/document.xml.rels', '<Relationships><Relationship Id="rId5" Type="x/image" Target="media/image1.png"/></Relationships>');
    zip.file('word/media/image1.png', PNG, { base64: true });
    const doc = await parseDocx(await zip.generateAsync({ type: 'uint8array' }));
    expect(doc.title).toBe('Le projet');
    expect(doc.nodes.map((n) => n.t)).toEqual(['h', 'h', 'p', 'li', 'li', 'h', 'table', 'img']);
    expect(doc.nodes[2]).toEqual({ t: 'p', text: 'Un <b>fait</b> marquant.' });
    expect(doc.nodes[3]).toMatchObject({ t: 'li', ordered: true });
    const img = doc.nodes[7];
    expect(img?.t === 'img' && img.src.startsWith('data:image/png;base64,')).toBe(true);
    expect(img?.t === 'img' && img.alt).toBe('Schéma');
    const frames = docToFrames(doc);
    // Un seul élément lourd par frame : l'image suit le tableau sur une frame « suite ».
    expect(heads(frames)).toEqual(['Le projet', 'Contexte', 'Chiffres', 'Chiffres (suite)']);
    const list = frames[1]?.blocks.find((b) => b.type === 'bullets');
    expect(list?.type === 'bullets' && list.style).toBe('number');
  });
});

describe('pdf', () => {
  it('regroupe les morceaux de texte en lignes', () => {
    const lines = itemsToLines([
      { str: 'Bonjour', transform: [24, 0, 0, 24, 50, 700], height: 24 },
      { str: 'le monde', transform: [24, 0, 0, 24, 160, 700], height: 24, hasEOL: true },
      { str: 'Corps', transform: [12, 0, 0, 12, 50, 650], height: 12 },
    ]);
    expect(lines).toEqual([
      { text: 'Bonjour le monde', size: 24, y: -700 },
      { text: 'Corps', size: 12, y: -650 },
    ]);
  });
  it('pages paysage : une frame par page, titres par taille, puces, page scannée en image', () => {
    const pages: PdfPage[] = [
      { landscape: true, lines: [{ text: 'Titre du cours', size: 36, y: 100 }, { text: 'Sous-titre explicatif', size: 18, y: 160 }], image: 'data:image/jpeg;base64,AAA' },
      {
        landscape: true,
        lines: [
          { text: 'Objectifs', size: 28, y: 60 },
          { text: '• Comprendre le modèle', size: 16, y: 120 },
          { text: '• Savoir l’appliquer', size: 16, y: 150 },
          { text: 'Un paragraphe de corps', size: 16, y: 230 },
          { text: 'qui continue ici.', size: 16, y: 240 },
          { text: '2', size: 10, y: 700 },
        ],
      },
      { landscape: true, lines: [], image: 'data:image/jpeg;base64,BBB' },
    ];
    const doc = pagesToDoc(pages);
    expect(doc.kind).toBe('slides');
    expect(doc.title).toBe('Titre du cours');
    expect(doc.assets).toHaveLength(2);
    expect(doc.warnings[0]).toContain('1 page sans texte');
    const frames = docToFrames(doc);
    expect(frames).toHaveLength(3);
    expect(heads(frames).slice(0, 2)).toEqual(['Titre du cours', 'Objectifs']);
    const b = frames[1]?.blocks.find((x) => x.type === 'bullets');
    expect(b?.type === 'bullets' && b.items).toEqual(['Comprendre le modèle', 'Savoir l’appliquer']);
    expect(JSON.stringify(frames[1]?.blocks)).toContain('Un paragraphe de corps qui continue ici.');
    expect(frames[2]?.media ?? '').toBe('data:image/jpeg;base64,BBB');
  });
});

describe('url et formats', () => {
  it('normalise les adresses et refuse le reste', () => {
    expect(normalizeUrl('exemple.com/a').href).toBe('https://exemple.com/a');
    expect(() => normalizeUrl('ftp://x.y')).toThrow();
    expect(kindOf('Rapport.PPTX')).toBe('pptx');
    expect(kindOf('notes.markdown')).toBe('md');
    expect(kindOf('a.key')).toBeNull();
  });
  it('lit le texte renvoyé et signale une page inaccessible', () => {
    expect(fetchedText([{ type: 'text', text: '```markdown\n# A\n```', citations: null }] as never)).toBe('# A');
    expect(() => fetchedText([{ type: 'web_fetch_tool_result', tool_use_id: 'x', content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_accessible' } }] as never)).toThrow(/inaccessible/);
  });
});

describe('transformations', () => {
  it('références d’images #n aller et retour', () => {
    const f = newFrame({ layout: 'split', media: 'data:m', blocks: [block('heading', { text: 'T', level: 2 }), block('image', { src: 'data:i', fit: 'cover', alt: 'Schéma' })] });
    const cat: string[] = [];
    const a = withRefs(f, cat);
    expect(cat).toEqual(['data:i', 'data:m']);
    expect(a.imageIdea).toBe('#2');
    expect(a.blocks[1]).toEqual({ type: 'image', idea: '#1 Schéma' });
    const back = resolveRefs(a, cat);
    expect(back.media).toBe('data:m');
    const img = back.blocks.find((b) => b.type === 'image');
    expect(img?.type === 'image' && img.src).toBe('data:i');
    // Sans image disponible, pas de mise en page vide.
    const none = resolveRefs({ ...a, imageIdea: 'une forêt' }, []);
    expect(none.layout).toBe('stack');
  });
  it('remplace des frames en gardant leur place', () => {
    const fr = [0, 1, 2].map((i) => newFrame({ x: i * 2000, blocks: [block('heading', { text: sanitize(`F${i}`), level: 2 })] }));
    const deck = newDeck('D', 'aurore', fr);
    const n1 = newFrame();
    const n2 = newFrame();
    const n3 = newFrame();
    const next = replaceFrames(deck, [fr[1]!.id], [n1, n2, n3]);
    expect(next.path).toEqual([fr[0]!.id, n1.id, n2.id, n3.id, fr[2]!.id]);
    expect(next.frames.find((f) => f.id === n1.id)?.x).toBe(fr[1]!.x);
    expect(next.frames).toHaveLength(5);
  });
});

it('document vide : aucune frame', () => {
  const d: Doc = emptyDoc('document');
  expect(docToFrames(d)).toEqual([]);
});
