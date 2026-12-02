import type { Slide, Deck, Chart } from '../../core/model';
import { CHART_TYPES } from '../../core/model';
import { imageFileToDataUrl } from '../../ui/media';
import { pickFile } from '../../ui/hooks';
import { ListEditor, NumbersInput, Text } from './fields';

interface Props {
  slide: Slide;
  deck: Deck;
  patch: (p: Partial<Slide>, coalesce?: boolean) => void;
}

const CHART_LABELS: Record<Chart['type'], string> = { bar: 'Barres', line: 'Courbe', pie: 'Secteurs' };

export function ContentPanel({ slide: s, deck, patch }: Props) {
  const t = (p: Partial<Slide>) => patch(p, true);
  const hasBullets = ['agenda', 'bullets', 'image'].includes(s.layout);
  const hasSubtitle = ['title', 'section', 'closing', 'bullets', 'video'].includes(s.layout);

  const addImage = async () => {
    const f = await pickFile('image/*');
    if (f) patch({ image: await imageFileToDataUrl(f) });
  };

  return (
    <>
      {s.layout !== 'quiz' && s.layout !== 'poll' && <Text label={s.layout === 'quote' ? 'Sur-titre (facultatif)' : 'Titre'} value={s.title} onChange={(title) => t({ title })} />}
      {hasSubtitle && <Text label={s.layout === 'bullets' ? 'Phrase d’introduction' : 'Sous-titre'} value={s.subtitle ?? ''} onChange={(subtitle) => t({ subtitle })} />}

      {hasBullets && (
        <div className="field">
          <span>{s.layout === 'agenda' ? 'Parties' : 'Puces'}</span>
          <ListEditor items={s.bullets ?? []} onChange={(bullets) => t({ bullets })} />
        </div>
      )}

      {s.layout === 'twoColumns' &&
        (['left', 'right'] as const).map((side) => {
          const col = s[side] ?? { heading: '', bullets: [] };
          return (
            <div key={side}>
              <Text label={side === 'left' ? 'Colonne gauche : titre' : 'Colonne droite : titre'} value={col.heading} onChange={(heading) => t({ [side]: { ...col, heading } })} />
              <ListEditor items={col.bullets} onChange={(bullets) => t({ [side]: { ...col, bullets } })} />
            </div>
          );
        })}

      {s.layout === 'quote' && (
        <>
          <Text area label="Citation" value={s.quote?.text ?? ''} onChange={(text) => t({ quote: { text, author: s.quote?.author ?? '' } })} />
          <Text label="Auteur" value={s.quote?.author ?? ''} onChange={(author) => t({ quote: { text: s.quote?.text ?? '', author } })} />
        </>
      )}

      {s.layout === 'stats' && (
        <div className="field">
          <span>Chiffres (4 maximum)</span>
          {(s.stats ?? []).map((st, i) => (
            <div className="row" key={i} style={{ flexWrap: 'nowrap', marginBottom: 6 }}>
              <input className="input" style={{ width: 100 }} value={st.value} aria-label="Valeur" onChange={(e) => t({ stats: (s.stats ?? []).map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
              <input className="input grow" value={st.label} aria-label="Libellé" onChange={(e) => t({ stats: (s.stats ?? []).map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <button className="btn icon sm ghost" aria-label="Supprimer" onClick={() => patch({ stats: (s.stats ?? []).filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          {(s.stats?.length ?? 0) < 4 && <button className="btn sm" onClick={() => patch({ stats: [...(s.stats ?? []), { value: '0', label: 'Libellé' }] })}>+ Ajouter</button>}
        </div>
      )}

      {s.layout === 'chart' && s.chart && <ChartEditor key={s.id} chart={s.chart} onChange={(chart) => t({ chart })} />}

      {s.layout === 'timeline' && (
        <div className="field">
          <span>Étapes</span>
          {(s.timeline ?? []).map((st, i) => (
            <div className="row" key={i} style={{ flexWrap: 'nowrap', marginBottom: 6 }}>
              <input className="input" style={{ width: 100 }} value={st.date} aria-label="Date" onChange={(e) => t({ timeline: (s.timeline ?? []).map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} />
              <input className="input grow" value={st.label} aria-label="Étape" onChange={(e) => t({ timeline: (s.timeline ?? []).map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <button className="btn icon sm ghost" aria-label="Supprimer" onClick={() => patch({ timeline: (s.timeline ?? []).filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          {(s.timeline?.length ?? 0) < 6 && <button className="btn sm" onClick={() => patch({ timeline: [...(s.timeline ?? []), { date: '', label: '' }] })}>+ Ajouter</button>}
        </div>
      )}

      {s.layout === 'quiz' && s.quiz && (
        <>
          <Text area label="Question" value={s.quiz.question} onChange={(question) => t({ quiz: { ...s.quiz!, question } })} />
          <div className="field">
            <span>Réponses (coche la bonne)</span>
            {s.quiz.options.map((o, i) => (
              <div className="row" key={i} style={{ flexWrap: 'nowrap', marginBottom: 6 }}>
                <input type="radio" name="answer" checked={s.quiz!.answer === i} onChange={() => patch({ quiz: { ...s.quiz!, answer: i } })} style={{ width: 22, height: 22 }} aria-label="Bonne réponse" />
                <input className="input grow" value={o} onChange={(e) => t({ quiz: { ...s.quiz!, options: s.quiz!.options.map((x, j) => (j === i ? e.target.value : x)) } })} />
                <button className="btn icon sm ghost" disabled={s.quiz!.options.length <= 2} aria-label="Supprimer" onClick={() => {
                  const options = s.quiz!.options.filter((_, j) => j !== i);
                  patch({ quiz: { ...s.quiz!, options, answer: Math.min(s.quiz!.answer > i ? s.quiz!.answer - 1 : s.quiz!.answer, options.length - 1) } });
                }}>✕</button>
              </div>
            ))}
            {s.quiz.options.length < 6 && <button className="btn sm" onClick={() => patch({ quiz: { ...s.quiz!, options: [...s.quiz!.options, ''] } })}>+ Ajouter</button>}
          </div>
          <Text area label="Explication affichée après la réponse" value={s.quiz.explanation ?? ''} onChange={(explanation) => t({ quiz: { ...s.quiz!, explanation } })} />
        </>
      )}

      {s.layout === 'poll' && s.poll && (
        <>
          <Text area label="Question" value={s.poll.question} onChange={(question) => t({ poll: { ...s.poll!, question } })} />
          <div className="field">
            <span>Choix</span>
            <ListEditor items={s.poll.options} max={6} onChange={(options) => t({ poll: { ...s.poll!, options } })} />
          </div>
        </>
      )}

      {(s.layout === 'image' || s.layout === 'bullets') && (
        <div className="field">
          <span>{s.layout === 'image' ? 'Image' : 'Illustration (facultative, à droite)'}</span>
          <div className="row">
            <button className="btn sm" onClick={addImage}>Choisir une image</button>
            {s.image && <button className="btn sm danger" onClick={() => patch({ image: undefined })}>Retirer</button>}
          </div>
          <input className="input" style={{ marginTop: 6 }} placeholder="… ou colle une URL https://" value={s.image?.startsWith('data:') ? '' : (s.image ?? '')} onChange={(e) => t({ image: e.target.value || undefined })} />
        </div>
      )}
      {s.layout === 'image' && <Text label="Légende" value={s.imageCaption ?? ''} onChange={(imageCaption) => t({ imageCaption })} />}

      {s.layout === 'video' && (
        <Text label="URL de la vidéo (YouTube, Vimeo ou .mp4)" value={s.video ?? ''} onChange={(video) => t({ video })} placeholder="https://www.youtube.com/watch?v=…" />
      )}

      <h3>Liens vers d’autres slides</h3>
      <p className="muted small">Boutons cliquables pendant la présentation (et dans le PowerPoint) pour une navigation non linéaire.</p>
      {(s.links ?? []).map((l, i) => (
        <div className="row" key={i} style={{ flexWrap: 'nowrap', marginBottom: 6 }}>
          <input className="input grow" value={l.label} aria-label="Libellé du lien" onChange={(e) => t({ links: (s.links ?? []).map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
          <select className="input" style={{ width: 120 }} value={l.targetId} aria-label="Slide cible" onChange={(e) => patch({ links: (s.links ?? []).map((x, j) => (j === i ? { ...x, targetId: e.target.value } : x)) })}>
            {deck.slides.map((x, k) => (
              <option key={x.id} value={x.id}>
                {k + 1}. {(x.title || x.layout).slice(0, 24)}
              </option>
            ))}
          </select>
          <button className="btn icon sm ghost" aria-label="Supprimer le lien" onClick={() => patch({ links: (s.links ?? []).filter((_, j) => j !== i) })}>✕</button>
        </div>
      ))}
      {(s.links?.length ?? 0) < 3 && (
        <button className="btn sm" onClick={() => patch({ links: [...(s.links ?? []), { label: 'En savoir plus', targetId: deck.slides[deck.slides.length - 1]?.id ?? s.id }] })}>
          + Ajouter un lien
        </button>
      )}

      <h3>Notes de l’orateur</h3>
      <label className="field">
        <textarea rows={6} value={s.notes ?? ''} onChange={(e) => t({ notes: e.target.value })} aria-label="Notes de l’orateur" placeholder="Ce que tu dis pendant cette slide." />
      </label>
    </>
  );
}

function ChartEditor({ chart, onChange }: { chart: Chart; onChange: (c: Chart) => void }) {
  const n = chart.labels.length;
  const fit = (vals: number[]) => Array.from({ length: n }, (_, i) => vals[i] ?? 0);
  return (
    <>
      <div className="field">
        <span>Type</span>
        <div className="seg">
          {CHART_TYPES.map((ty) => (
            <button key={ty} className={chart.type === ty ? 'on' : ''} onClick={() => onChange({ ...chart, type: ty, series: ty === 'pie' ? chart.series.slice(0, 1) : chart.series })}>
              {CHART_LABELS[ty]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Catégories (séparées par ;)</span>
        <input
          defaultValue={chart.labels.join(' ; ')}
          onChange={(e) => {
            const labels = e.target.value.split(';').map((x) => x.trim()).filter(Boolean);
            onChange({ ...chart, labels, series: chart.series.map((sr) => ({ ...sr, values: Array.from({ length: labels.length }, (_, i) => sr.values[i] ?? 0) })) });
          }}
        />
      </label>
      {chart.series.map((sr, i) => (
        <div key={i} className="card" style={{ padding: 12, marginBottom: 10 }}>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input grow" value={sr.name} aria-label="Nom de la série" onChange={(e) => onChange({ ...chart, series: chart.series.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
            {chart.series.length > 1 && (
              <button className="btn icon sm ghost" aria-label="Supprimer la série" onClick={() => onChange({ ...chart, series: chart.series.filter((_, j) => j !== i) })}>✕</button>
            )}
          </div>
          <NumbersInput label={`Valeurs (${n}, séparées par ;)`} values={sr.values} onChange={(v) => onChange({ ...chart, series: chart.series.map((x, j) => (j === i ? { ...x, values: fit(v) } : x)) })} />
        </div>
      ))}
      {chart.type !== 'pie' && chart.series.length < 4 && (
        <button className="btn sm" onClick={() => onChange({ ...chart, series: [...chart.series, { name: `Série ${chart.series.length + 1}`, values: fit([]) }] })}>
          + Ajouter une série
        </button>
      )}
      <Text label="Unité (facultative)" value={chart.unit ?? ''} onChange={(unit) => onChange({ ...chart, unit })} />
    </>
  );
}
