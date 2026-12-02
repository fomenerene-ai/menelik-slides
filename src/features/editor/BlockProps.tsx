import { CHART_TYPES, frameLabel, stripTags, type Block, type BlockOf, type ChartType, type Deck } from '../../core/model';
import { Field, IconBtn, ListEditor, NumbersInput, Seg, Toggle, type SegOpt } from './fields';
import { Icon } from '../../ui/blocks';

const CHART_ICONS: Record<ChartType, [string, string]> = {
  bar: ['ChartColumn', 'Barres'],
  hbar: ['ChartBar', 'Barres horizontales'],
  line: ['ChartLine', 'Courbe'],
  area: ['ChartArea', 'Aire'],
  pie: ['ChartPie', 'Secteurs'],
  donut: ['CircleDashed', 'Anneau'],
};

type Set = (fn: (b: Block) => Block, key?: string) => void;

function as<T extends Block['type']>(fn: (x: BlockOf<T>) => BlockOf<T>, type: T) {
  return (b: Block): Block => (b.type === type ? fn(b as BlockOf<T>) : b);
}

/** Liste d'éléments générique : libellé, monter, supprimer, ajouter. */
function Items({ labels, onMove, onRemove, onAdd, max = 8, min = 1 }: { labels: string[]; onMove: (i: number) => void; onRemove: (i: number) => void; onAdd: () => void; max?: number; min?: number }) {
  return (
    <div className="items">
      {labels.map((l, i) => (
        <div key={i} className="item-row">
          <span className="item-n">{i + 1}</span>
          <span className="item-l">{l || <i className="muted">vide</i>}</span>
          <IconBtn icon="ArrowUp" label="Monter" disabled={i === 0} onClick={() => onMove(i)} />
          <IconBtn icon="X" label="Supprimer" disabled={labels.length <= min} onClick={() => onRemove(i)} />
        </div>
      ))}
      {labels.length < max && (
        <button className="btn sm" onClick={onAdd}>
          <Icon name="Plus" size={16} /> Ajouter
        </button>
      )}
      <p className="muted small">Modifie les textes directement sur la frame.</p>
    </div>
  );
}

function swap<T>(a: T[], i: number): T[] {
  if (i <= 0) return a;
  const c = [...a];
  [c[i - 1], c[i]] = [c[i] as T, c[i - 1] as T];
  return c;
}

export function BlockProps({ b, set, deck, onPickImage }: { b: Block; set: Set; deck: Deck; onPickImage: () => void }) {
  switch (b.type) {
    case 'heading':
      return (
        <>
          <Field label="Niveau">
            <Seg value={String(b.level) as '1' | '2' | '3'} options={[{ v: '1', label: 'Grand' }, { v: '2', label: 'Moyen' }, { v: '3', label: 'Petit' }]} onChange={(v) => set(as((x) => ({ ...x, level: Number(v) as 1 | 2 | 3 }), 'heading'))} />
          </Field>
          <Toggle
            label="Sur-titre"
            value={b.kicker !== undefined}
            onChange={(on) =>
              set(
                as((x) => {
                  if (on) return { ...x, kicker: 'Sur-titre' };
                  const { kicker: _k, ...rest } = x;
                  return rest;
                }, 'heading'),
              )
            }
          />
        </>
      );
    case 'text':
      return (
        <Field label="Taille">
          <Seg value={b.size} options={[{ v: 'sm', label: 'Petit' }, { v: 'md', label: 'Normal' }, { v: 'lg', label: 'Grand' }]} onChange={(size) => set(as((x) => ({ ...x, size }), 'text'))} />
        </Field>
      );
    case 'bullets':
      return (
        <>
          <Field label="Puces">
            <Seg
              value={b.style}
              options={[
                { v: 'dot', label: 'Points', icon: 'Dot' },
                { v: 'check', label: 'Coches', icon: 'Check' },
                { v: 'arrow', label: 'Flèches', icon: 'ArrowRight' },
                { v: 'number', label: 'Numéros', icon: 'ListOrdered' },
              ]}
              onChange={(style) => set(as((x) => ({ ...x, style }), 'bullets'))}
            />
          </Field>
          <Items
            labels={b.items.map(stripTags)}
            onMove={(i) => set(as((x) => ({ ...x, items: swap(x.items, i) }), 'bullets'))}
            onRemove={(i) => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'bullets'))}
            onAdd={() => set(as((x) => ({ ...x, items: [...x.items, 'Nouveau point'] }), 'bullets'))}
          />
        </>
      );
    case 'cards':
      return (
        <>
          <Field label="Style">
            <Seg
              value={b.variant}
              options={[
                { v: 'cards', label: 'Cartes', icon: 'LayoutGrid' },
                { v: 'icons', label: 'Icônes', icon: 'Smile' },
                { v: 'numbered', label: 'Numérotées', icon: 'ListOrdered' },
                { v: 'compare', label: 'Comparaison', icon: 'Columns2' },
                { v: 'minimal', label: 'Minimal', icon: 'Minus' },
              ]}
              onChange={(variant) => set(as((x) => ({ ...x, variant }), 'cards'))}
            />
          </Field>
          <Items
            labels={b.items.map((i) => i.title)}
            onMove={(i) => set(as((x) => ({ ...x, items: swap(x.items, i) }), 'cards'))}
            onRemove={(i) => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'cards'))}
            onAdd={() => set(as((x) => ({ ...x, items: [...x.items, { icon: 'Sparkles', title: 'Titre', text: 'Texte court.' }] }), 'cards'))}
          />
        </>
      );
    case 'stats':
      return (
        <>
          <Field label="Style">
            <Seg
              value={b.variant}
              options={[
                { v: 'big', label: 'Grands chiffres' },
                { v: 'ring', label: 'Jauges' },
                { v: 'bar', label: 'Barres' },
              ]}
              onChange={(variant) => set(as((x) => ({ ...x, variant }), 'stats'))}
            />
          </Field>
          {b.variant !== 'big' && <p className="muted small">Jauges et barres lisent un pourcentage dans la valeur (ex. 75 %).</p>}
          <Items
            max={5}
            labels={b.items.map((i) => `${i.value} · ${i.label}`)}
            onMove={(i) => set(as((x) => ({ ...x, items: swap(x.items, i) }), 'stats'))}
            onRemove={(i) => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'stats'))}
            onAdd={() => set(as((x) => ({ ...x, items: [...x.items, { value: '50 %', label: 'Libellé' }] }), 'stats'))}
          />
        </>
      );
    case 'timeline':
      return (
        <>
          <Field label="Orientation">
            <Seg value={b.variant} options={[{ v: 'horizontal', label: 'Horizontale' }, { v: 'vertical', label: 'Verticale' }]} onChange={(variant) => set(as((x) => ({ ...x, variant }), 'timeline'))} />
          </Field>
          <Items
            labels={b.items.map((i) => `${i.date} · ${i.label}`)}
            onMove={(i) => set(as((x) => ({ ...x, items: swap(x.items, i) }), 'timeline'))}
            onRemove={(i) => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'timeline'))}
            onAdd={() => set(as((x) => ({ ...x, items: [...x.items, { date: 'Date', label: 'Étape' }] }), 'timeline'))}
          />
        </>
      );
    case 'diagram':
      return (
        <>
          <Field label="Type de diagramme">
            <Seg
              value={b.kind}
              options={[
                { v: 'process', label: 'Processus', icon: 'Workflow' },
                { v: 'cycle', label: 'Cycle', icon: 'RefreshCw' },
                { v: 'pyramid', label: 'Pyramide', icon: 'Triangle' },
                { v: 'funnel', label: 'Entonnoir', icon: 'Filter' },
                { v: 'matrix', label: 'Matrice', icon: 'Grid2x2' },
                { v: 'venn', label: 'Venn', icon: 'Circle' },
              ]}
              onChange={(kind) => set(as((x) => ({ ...x, kind }), 'diagram'))}
            />
          </Field>
          <Items
            max={b.kind === 'matrix' ? 4 : b.kind === 'venn' ? 3 : 6}
            labels={b.items.map((i) => i.label)}
            onMove={(i) => set(as((x) => ({ ...x, items: swap(x.items, i) }), 'diagram'))}
            onRemove={(i) => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'diagram'))}
            onAdd={() => set(as((x) => ({ ...x, items: [...x.items, { label: 'Étape' }] }), 'diagram'))}
          />
        </>
      );
    case 'chart': {
      const ch = b.chart;
      const setC = (fn: (c: typeof ch) => typeof ch, key?: string) => set(as((x) => ({ ...x, chart: fn(x.chart) }), 'chart'), key);
      const opts: SegOpt<ChartType>[] = CHART_TYPES.map((t) => ({ v: t, label: CHART_ICONS[t][1], icon: CHART_ICONS[t][0] }));
      return (
        <>
          <Field label="Type">
            <Seg value={ch.type} options={opts} onChange={(type) => setC((c) => ({ ...c, type }))} />
          </Field>
          <Field label="Catégories">
            <ListEditor items={ch.labels} max={12} onChange={(labels) => setC((c) => ({ ...c, labels }), `${b.id}:labels`)} />
          </Field>
          {ch.series.map((s, si) => (
            <div key={si} className="series">
              <div className="row">
                <input className="input grow" value={s.name} aria-label="Nom de la série" onChange={(e) => setC((c) => ({ ...c, series: c.series.map((x, j) => (j === si ? { ...x, name: e.target.value } : x)) }), `${b.id}:sn${si}`)} />
                <IconBtn icon="X" label="Supprimer la série" disabled={ch.series.length <= 1} onClick={() => setC((c) => ({ ...c, series: c.series.filter((_, j) => j !== si) }))} />
              </div>
              <NumbersInput key={`${b.id}-${si}-${ch.labels.length}`} label={`Valeurs (${ch.labels.length}, séparées par ;)`} values={s.values} onChange={(values) => setC((c) => ({ ...c, series: c.series.map((x, j) => (j === si ? { ...x, values } : x)) }), `${b.id}:sv${si}`)} />
            </div>
          ))}
          {ch.type !== 'pie' && ch.type !== 'donut' && ch.series.length < 4 && (
            <button className="btn sm" onClick={() => setC((c) => ({ ...c, series: [...c.series, { name: `Série ${c.series.length + 1}`, values: c.labels.map(() => 10) }] }))}>
              <Icon name="Plus" size={16} /> Ajouter une série
            </button>
          )}
          <Field label="Unité">
            <input className="input" value={ch.unit ?? ''} placeholder="%, €, k…" onChange={(e) => setC((c) => ({ ...c, unit: e.target.value }), `${b.id}:unit`)} />
          </Field>
        </>
      );
    }
    case 'callout':
      return (
        <Field label="Ton">
          <Seg
            value={b.tone}
            options={[
              { v: 'key', label: 'À retenir', icon: 'Sparkles' },
              { v: 'info', label: 'Info', icon: 'Info' },
              { v: 'success', label: 'Succès', icon: 'CircleCheck' },
              { v: 'warning', label: 'Attention', icon: 'TriangleAlert' },
            ]}
            onChange={(tone) => set(as((x) => ({ ...x, tone }), 'callout'))}
          />
        </Field>
      );
    case 'image':
      return (
        <>
          <button className="btn wide" onClick={onPickImage}>
            <Icon name="ImagePlus" size={18} /> {b.src ? 'Changer l’image' : 'Ajouter une image'}
          </button>
          <Field label="Cadrage">
            <Seg value={b.fit} options={[{ v: 'cover', label: 'Remplir' }, { v: 'contain', label: 'Entière' }]} onChange={(fit) => set(as((x) => ({ ...x, fit }), 'image'))} />
          </Field>
          <Field label="Texte alternatif">
            <input className="input" value={b.alt ?? ''} placeholder="Décris l’image (accessibilité)" onChange={(e) => set(as((x) => ({ ...x, alt: e.target.value }), 'image'), `${b.id}:alt`)} />
          </Field>
        </>
      );
    case 'video':
      return (
        <Field label="Adresse de la vidéo" hint="YouTube, Vimeo ou fichier .mp4 en https.">
          <input className="input" value={b.url} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => set(as((x) => ({ ...x, url: e.target.value.trim() }), 'video'), `${b.id}:url`)} />
        </Field>
      );
    case 'table': {
      const cols = b.rows[0]?.length ?? 0;
      return (
        <>
          <Toggle label="Ligne d’en-tête" value={b.header} onChange={(header) => set(as((x) => ({ ...x, header }), 'table'))} />
          <div className="row">
            <button className="btn sm" onClick={() => set(as((x) => ({ ...x, rows: [...x.rows, Array.from({ length: cols }, () => '')] }), 'table'))}>
              + Ligne
            </button>
            <button className="btn sm" disabled={b.rows.length <= 1} onClick={() => set(as((x) => ({ ...x, rows: x.rows.slice(0, -1) }), 'table'))}>
              − Ligne
            </button>
            <button className="btn sm" disabled={cols >= 6} onClick={() => set(as((x) => ({ ...x, rows: x.rows.map((r) => [...r, '']) }), 'table'))}>
              + Colonne
            </button>
            <button className="btn sm" disabled={cols <= 1} onClick={() => set(as((x) => ({ ...x, rows: x.rows.map((r) => r.slice(0, -1)) }), 'table'))}>
              − Colonne
            </button>
          </div>
        </>
      );
    }
    case 'quiz':
      return (
        <>
          <Field label="Réponses">
            <ListEditor items={b.quiz.options} min={2} max={6} onChange={(options) => set(as((x) => ({ ...x, quiz: { ...x.quiz, options, answer: Math.min(x.quiz.answer, options.length - 1) } }), 'quiz'), `${b.id}:opts`)} />
          </Field>
          <Field label="Bonne réponse">
            <select className="input" value={b.quiz.answer} onChange={(e) => set(as((x) => ({ ...x, quiz: { ...x.quiz, answer: Number(e.target.value) } }), 'quiz'))}>
              {b.quiz.options.map((o, i) => (
                <option key={i} value={i}>
                  {String.fromCharCode(65 + i)} · {o}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Explication (affichée à la révélation)">
            <textarea className="input" rows={2} value={b.quiz.explanation ?? ''} onChange={(e) => set(as((x) => ({ ...x, quiz: { ...x.quiz, explanation: e.target.value } }), 'quiz'), `${b.id}:exp`)} />
          </Field>
          <p className="muted small">En présentation, lance le direct : le public répond depuis son téléphone.</p>
        </>
      );
    case 'poll':
      return (
        <>
          <Field label="Choix">
            <ListEditor items={b.poll.options} min={2} max={6} onChange={(options) => set(as((x) => ({ ...x, poll: { ...x.poll, options } }), 'poll'), `${b.id}:opts`)} />
          </Field>
          <p className="muted small">En présentation, lance le direct : le public vote depuis son téléphone.</p>
        </>
      );
    case 'buttons': {
      const frames = deck.frames.filter((f) => f.shape !== 'invisible' || f.blocks.length === 0);
      return (
        <>
          {b.items.map((it, i) => (
            <div key={i} className="series">
              <div className="row">
                <input className="input grow" value={it.label} aria-label="Libellé" onChange={(e) => set(as((x) => ({ ...x, items: x.items.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) }), 'buttons'), `${b.id}:l${i}`)} />
                <IconBtn icon="X" label="Supprimer" onClick={() => set(as((x) => ({ ...x, items: x.items.filter((_, j) => j !== i) }), 'buttons'))} />
              </div>
              <select className="input" value={it.targetId} aria-label="Destination" onChange={(e) => set(as((x) => ({ ...x, items: x.items.map((y, j) => (j === i ? { ...y, targetId: e.target.value } : y)) }), 'buttons'))}>
                {frames.map((f) => (
                  <option key={f.id} value={f.id}>
                    {frameLabel(f)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <button className="btn sm" onClick={() => set(as((x) => ({ ...x, items: [...x.items, { label: 'Aller à…', targetId: deck.path[0] ?? deck.frames[0]?.id ?? '' }] }), 'buttons'))}>
            <Icon name="Plus" size={16} /> Ajouter un lien
          </button>
          <p className="muted small">En présentation, un clic saute à la frame choisie. Retour avec la touche Retour arrière.</p>
        </>
      );
    }
    default:
      return <p className="muted small">Modifie ce bloc directement sur la frame.</p>;
  }
}
