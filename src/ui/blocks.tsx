import type { ReactNode } from 'react';
import type { Block, BlockOf, CardItem, Credit } from '../core/model';
import type { Theme, ThemeColors } from '../core/themes';
import { mix } from '../core/themes';
import { Chart, fmtNum } from './Chart';
import { Editable } from './Editable';
import { ICONS, UI_ICONS } from './icons';
import { embedUrl } from './media';

export interface LiveView {
  counts: number[];
  total: number;
  reveal: boolean;
  qr?: string | undefined;
  joinUrl?: string | undefined;
}

/** API d'édition en place, absente en lecture seule. */
export interface EditApi {
  setBlock: (id: string, fn: (b: Block) => Block, key?: string) => void;
  selectBlock: (id: string) => void;
  pickIcon: (blockId: string, index: number) => void;
  pickImage: (blockId: string) => void;
  pickMedia: () => void;
  selectedBlock?: string | undefined;
  focusId?: string | undefined;
}

export interface BlockCtx {
  theme: Theme;
  c: ThemeColors;
  edit: EditApi | null;
  /** Visibilité d'une unité de dévoilement. */
  shown: (unit: number) => boolean;
  start: number;
  thumb: boolean;
  live?: LiveView | undefined;
  onLink?: ((id: string) => void) | undefined;
}

export function Icon({ name, size = '1em', color, stroke = 2 }: { name?: string | undefined; size?: string | number; color?: string; stroke?: number }) {
  const C = (name && (ICONS[name] ?? UI_ICONS[name])) || ICONS.Sparkles;
  if (!C) return null;
  return <C size={size} color={color ?? 'currentColor'} strokeWidth={stroke} data-x="icon" />;
}

function vis(ctx: BlockCtx, i: number) {
  return ctx.shown(ctx.start + i) ? 'in' : 'out';
}

function step(ctx: BlockCtx, i: number) {
  return ctx.start >= 0 ? ctx.start + i : undefined;
}

/** Champ texte riche ou simple, éditable si l'API d'édition est fournie. */
function T(props: {
  ctx: BlockCtx;
  b: Block;
  value: string;
  set: (b: Block, v: string) => Block;
  plain?: boolean;
  className?: string;
  tag?: 'div' | 'span' | 'h1' | 'h2' | 'h3' | 'p';
  placeholder?: string;
  onEnter?: () => void;
  onBackspaceEmpty?: () => void;
  field: string;
}) {
  const { ctx, b } = props;
  const e = ctx.edit;
  return (
    <Editable
      value={props.value}
      plain={props.plain}
      className={props.className}
      tag={props.tag}
      placeholder={props.placeholder}
      onEnter={props.onEnter}
      onBackspaceEmpty={props.onBackspaceEmpty}
      autoFocus={e?.focusId === `${b.id}:${props.field}`}
      onFocus={e ? () => e.selectBlock(b.id) : undefined}
      onChange={e ? (v) => e.setBlock(b.id, (x) => props.set(x, v), `${b.id}:${props.field}`) : undefined}
    />
  );
}

function upd<T extends Block['type']>(b: Block, type: T, fn: (x: BlockOf<T>) => BlockOf<T>): Block {
  return b.type === type ? fn(b as BlockOf<T>) : b;
}

export function BlockView({ b, ctx }: { b: Block; ctx: BlockCtx }): ReactNode {
  const { c, theme } = ctx;
  switch (b.type) {
    case 'heading': {
      const Tag = (['h1', 'h2', 'h3'] as const)[b.level - 1] ?? 'h2';
      return (
        <div className={`bk-heading lv${b.level} ${ctx.start >= 0 ? vis(ctx, 0) : ''}`} data-step={step(ctx, 0)}>
          {(b.kicker || ctx.edit) && b.kicker !== undefined && (
            <T ctx={ctx} b={b} field="kicker" plain className="bk-kicker" value={b.kicker} set={(x, v) => upd(x, 'heading', (h) => ({ ...h, kicker: v }))} placeholder="Sur-titre" />
          )}
          <T ctx={ctx} b={b} field="text" tag={Tag} className="bk-h" value={b.text} set={(x, v) => upd(x, 'heading', (h) => ({ ...h, text: v }))} placeholder="Titre" />
        </div>
      );
    }
    case 'text':
      return (
        <div className={`bk-text sz-${b.size} ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
          <T ctx={ctx} b={b} field="text" value={b.text} set={(x, v) => upd(x, 'text', (h) => ({ ...h, text: v }))} placeholder="Écris ici…" />
        </div>
      );
    case 'bullets':
      return (
        <ul className={`bk-bullets st-${b.style}`}>
          {b.items.map((it, i) => (
            <li key={i} className={vis(ctx, i)} data-step={step(ctx, i)}>
              <span className="bk-marker" data-x="box">
                {b.style === 'number' ? <span data-x="text">{i + 1}</span> : b.style === 'check' ? <Icon name="Check" /> : b.style === 'arrow' ? <Icon name="ArrowRight" /> : null}
              </span>
              <T
                ctx={ctx}
                b={b}
                field={`i${i}`}
                className="bk-li"
                value={it}
                placeholder="Point…"
                set={(x, v) => upd(x, 'bullets', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? v : y)) }))}
                onEnter={ctx.edit ? () => ctx.edit?.setBlock(b.id, (x) => upd(x, 'bullets', (h) => ({ ...h, items: [...h.items.slice(0, i + 1), '', ...h.items.slice(i + 1)] }))) : undefined}
                onBackspaceEmpty={ctx.edit && b.items.length > 1 ? () => ctx.edit?.setBlock(b.id, (x) => upd(x, 'bullets', (h) => ({ ...h, items: h.items.filter((_, j) => j !== i) }))) : undefined}
              />
            </li>
          ))}
        </ul>
      );
    case 'cards':
      return <Cards b={b} ctx={ctx} />;
    case 'stats':
      return (
        <div className={`bk-stats v-${b.variant}`} style={{ ['--n' as string]: b.items.length }}>
          {b.items.map((s, i) => {
            const pct = parsePct(s.value);
            return (
              <div key={i} className={`bk-stat ${vis(ctx, i)}`} data-step={step(ctx, i)}>
                {b.variant === 'ring' && (
                  <div className="bk-ring" data-x="raster">
                    <svg viewBox="0 0 120 120">
                      <circle cx="60" cy="60" r="50" fill="none" stroke={c.line} strokeWidth="12" />
                      <circle cx="60" cy="60" r="50" fill="none" stroke={i % 2 ? c.accent : c.primary} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${(pct ?? 100) * 3.1416} 400`} transform="rotate(-90 60 60)" />
                    </svg>
                  </div>
                )}
                <T ctx={ctx} b={b} field={`v${i}`} plain className="bk-stat-v" value={s.value} set={(x, v) => upd(x, 'stats', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, value: v } : y)) }))} />
                {b.variant === 'bar' && (
                  <div className="bk-statbar" data-x="box">
                    <div data-x="box" style={{ width: `${pct ?? 100}%`, background: i % 2 ? c.accent : c.primary }} />
                  </div>
                )}
                <T ctx={ctx} b={b} field={`l${i}`} plain className="bk-stat-l" value={s.label} set={(x, v) => upd(x, 'stats', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, label: v } : y)) }))} />
              </div>
            );
          })}
        </div>
      );
    case 'chart':
      return (
        <div className={`bk-chart ${vis(ctx, 0)}`} data-step={step(ctx, 0)} data-x="chart" data-chart={JSON.stringify(b.chart)}>
          <Chart chart={b.chart} palette={theme.chart} text={c.text} muted={c.muted} grid={c.line} font="var(--bfont)" />
        </div>
      );
    case 'timeline':
      return (
        <div className={`bk-timeline v-${b.variant}`} style={{ ['--n' as string]: b.items.length }}>
          {b.variant === 'horizontal' && <div className="bk-tl-rail" data-x="box" />}
          {b.items.map((t, i) => (
            <div key={i} className={`bk-tl-item ${vis(ctx, i)}`} data-step={step(ctx, i)}>
              <div className="bk-tl-dot" data-x="box" />
              <div className="bk-tl-body">
                <T ctx={ctx} b={b} field={`d${i}`} plain className="bk-tl-date" value={t.date} set={(x, v) => upd(x, 'timeline', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, date: v } : y)) }))} />
                <T ctx={ctx} b={b} field={`t${i}`} plain className="bk-tl-label" value={t.label} set={(x, v) => upd(x, 'timeline', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, label: v } : y)) }))} />
                {(t.text || ctx.edit) && (
                  <T ctx={ctx} b={b} field={`x${i}`} plain className="bk-tl-text" placeholder="Détail" value={t.text ?? ''} set={(x, v) => upd(x, 'timeline', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, text: v } : y)) }))} />
                )}
              </div>
            </div>
          ))}
        </div>
      );
    case 'diagram':
      return <Diagram b={b} ctx={ctx} />;
    case 'quote':
      return (
        <figure className={`bk-quote ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
          <div className="bk-qmark" data-x="text">“</div>
          <T ctx={ctx} b={b} field="q" plain tag="p" className="bk-qtext" value={b.text} set={(x, v) => upd(x, 'quote', (h) => ({ ...h, text: v }))} />
          <figcaption>
            <T ctx={ctx} b={b} field="a" plain tag="span" className="bk-qauthor" value={b.author} set={(x, v) => upd(x, 'quote', (h) => ({ ...h, author: v }))} placeholder="Auteur" />
            {(b.role || ctx.edit) && <T ctx={ctx} b={b} field="r" plain tag="span" className="bk-qrole" value={b.role ?? ''} placeholder="Fonction" set={(x, v) => upd(x, 'quote', (h) => ({ ...h, role: v }))} />}
          </figcaption>
        </figure>
      );
    case 'callout':
      return (
        <div className={`bk-callout tone-${b.tone} ${vis(ctx, 0)}`} data-step={step(ctx, 0)} data-x="box">
          <span className="bk-callout-ic">
            <Icon name={b.tone === 'warning' ? 'TriangleAlert' : b.tone === 'success' ? 'CircleCheck' : b.tone === 'info' ? 'Info' : 'Sparkles'} />
          </span>
          <T ctx={ctx} b={b} field="t" className="bk-callout-t" value={b.text} set={(x, v) => upd(x, 'callout', (h) => ({ ...h, text: v }))} />
        </div>
      );
    case 'image':
      return (
        <figure className={`bk-image fit-${b.fit} ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
          {b.src ? (
            <>
              <img src={b.src} alt={b.alt ?? b.caption ?? ''} data-x="image" data-fit={b.fit} draggable={false} />
              {b.credit && <CreditTag c={b.credit} />}
            </>
          ) : (
            <div className="bk-ph" onClick={ctx.edit ? () => ctx.edit?.pickImage(b.id) : undefined}>
              <Icon name="Image" size={48} />
              <span>{ctx.edit ? 'Ajouter une image' : 'Image'}</span>
            </div>
          )}
          {(b.caption || (ctx.edit && b.src)) && (
            <T ctx={ctx} b={b} field="c" plain tag="span" className="bk-caption" value={b.caption ?? ''} placeholder="Légende" set={(x, v) => upd(x, 'image', (h) => ({ ...h, caption: v }))} />
          )}
        </figure>
      );
    case 'video': {
      const embed = b.url ? embedUrl(b.url) : null;
      const live = !ctx.thumb && !ctx.edit;
      return (
        <div className={`bk-video ${vis(ctx, 0)}`} data-step={step(ctx, 0)} data-x="video" data-url={b.url}>
          {b.url && live ? (
            embed ? <iframe src={embed} title="Vidéo" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen /> : <video src={b.url} controls />
          ) : (
            <div className="bk-ph dark">
              <Icon name="Play" size={64} />
              <span>{b.url ? 'Vidéo (lecture en présentation)' : 'Ajoute une URL de vidéo'}</span>
            </div>
          )}
        </div>
      );
    }
    case 'table':
      return (
        <table className={`bk-table ${vis(ctx, 0)}`} data-step={step(ctx, 0)} data-x="table">
          <tbody>
            {b.rows.map((row, r) => (
              <tr key={r} className={b.header && r === 0 ? 'th' : ''}>
                {row.map((cell, k) => (
                  <td key={k} data-x="box">
                    <T ctx={ctx} b={b} field={`c${r}-${k}`} plain value={cell} set={(x, v) => upd(x, 'table', (h) => ({ ...h, rows: h.rows.map((rr, i) => (i === r ? rr.map((cc, j) => (j === k ? v : cc)) : rr)) }))} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'quiz':
    case 'poll':
      return <QuizView b={b} ctx={ctx} />;
    case 'buttons':
      return (
        <div className={`bk-buttons ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
          {b.items.map((it, i) => (
            <button
              key={i}
              className="bk-btn"
              data-x="box"
              data-link={it.targetId}
              disabled={ctx.thumb}
              onClick={(e) => {
                if (!ctx.onLink) return;
                e.stopPropagation();
                ctx.onLink(it.targetId);
              }}
            >
              <T ctx={ctx} b={b} field={`b${i}`} plain tag="span" value={it.label} set={(x, v) => upd(x, 'buttons', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, label: v } : y)) }))} />
              <Icon name="ArrowRight" />
            </button>
          ))}
          {ctx.edit && b.items.length === 0 && <span className="bk-hint">Ajoute des liens depuis le panneau de droite.</span>}
        </div>
      );
    case 'divider':
      return <hr className={`bk-divider ${vis(ctx, 0)}`} data-x="box" />;
  }
}

function parsePct(v: string): number | null {
  const m = v.replace(',', '.').match(/(-?\d+(\.\d+)?)\s*%/);
  if (!m?.[1]) return null;
  return Math.max(0, Math.min(100, Number(m[1])));
}

function Cards({ b, ctx }: { b: BlockOf<'cards'>; ctx: BlockCtx }) {
  const n = b.items.length;
  const cols = b.variant === 'compare' ? Math.min(n, 3) : n <= 4 ? n : n === 5 || n === 6 ? 3 : 4;
  const setItem = (i: number, patch: Partial<CardItem>) => (x: Block) => upd(x, 'cards', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, ...patch } : y)) }));
  return (
    <div className={`bk-cards v-${b.variant}`} style={{ ['--cols' as string]: cols }}>
      {b.items.map((it, i) => (
        <div key={i} className={`bk-card ${vis(ctx, i)} ${i % 2 ? 'alt' : ''}`} data-step={step(ctx, i)} data-x="box">
          {b.variant === 'numbered' ? (
            <div className="bk-card-num" data-x="text">
              {String(i + 1).padStart(2, '0')}
            </div>
          ) : b.variant !== 'compare' && b.variant !== 'minimal' ? (
            <button className="bk-card-ic" data-x="box" disabled={!ctx.edit} onClick={(e) => { e.stopPropagation(); ctx.edit?.pickIcon(b.id, i); }} title={ctx.edit ? 'Changer l’icône' : undefined}>
              <Icon name={it.icon} />
            </button>
          ) : null}
          <T ctx={ctx} b={b} field={`t${i}`} plain className="bk-card-t" value={it.title} placeholder="Titre" set={(x, v) => setItem(i, { title: v })(x)} />
          <T ctx={ctx} b={b} field={`x${i}`} className="bk-card-x" value={it.text} placeholder="Texte" set={(x, v) => setItem(i, { text: v })(x)} />
        </div>
      ))}
    </div>
  );
}

function Diagram({ b, ctx }: { b: BlockOf<'diagram'>; ctx: BlockCtx }) {
  const { c } = ctx;
  const n = b.items.length;
  const label = (i: number, cls = 'bk-dg-l') => {
    const it = b.items[i];
    if (!it) return null;
    return (
      <>
        <T ctx={ctx} b={b} field={`l${i}`} plain className={cls} value={it.label} set={(x, v) => upd(x, 'diagram', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, label: v } : y)) }))} />
        {(it.text || ctx.edit) && (
          <T ctx={ctx} b={b} field={`x${i}`} plain className="bk-dg-x" placeholder="Détail" value={it.text ?? ''} set={(x, v) => upd(x, 'diagram', (h) => ({ ...h, items: h.items.map((y, j) => (j === i ? { ...y, text: v } : y)) }))} />
        )}
      </>
    );
  };
  const col = (i: number) => (i % 2 ? c.accent : c.primary);

  if (b.kind === 'process')
    return (
      <div className="bk-dg-process" style={{ ['--n' as string]: n }}>
        {b.items.map((_, i) => (
          <div key={i} className={`bk-dg-step ${vis(ctx, i)}`} data-step={step(ctx, i)} data-x="box" style={{ background: mix(col(i), c.bg, 0.82), borderColor: col(i) }}>
            <div className="bk-dg-n" data-x="box" style={{ background: col(i) }}>
              <span data-x="text">{i + 1}</span>
            </div>
            {label(i)}
            {i < n - 1 && <span className="bk-dg-arrow" style={{ color: col(i) }}><Icon name="ArrowRight" /></span>}
          </div>
        ))}
      </div>
    );

  if (b.kind === 'pyramid' || b.kind === 'funnel') {
    const pyramid = b.kind === 'pyramid';
    return (
      <div className="bk-dg-stack">
        <div className="bk-dg-shapes" data-x="raster">
          <svg viewBox={`0 0 600 ${n * 100}`} preserveAspectRatio="none">
            {b.items.map((_, i) => {
              const k0 = pyramid ? i / n : 1 - i / n;
              const k1 = pyramid ? (i + 1) / n : 1 - (i + 1) / n;
              const w0 = pyramid ? 60 + k0 * 540 : 120 + k0 * 480;
              const w1 = pyramid ? 60 + k1 * 540 : 120 + k1 * 480;
              const y0 = i * 100 + 4;
              const y1 = (i + 1) * 100 - 4;
              const pts = `${300 - w0 / 2},${y0} ${300 + w0 / 2},${y0} ${300 + w1 / 2},${y1} ${300 - w1 / 2},${y1}`;
              return <polygon key={i} points={pts} fill={mix(c.primary, c.accent, n > 1 ? i / (n - 1) : 0)} className={vis(ctx, i)} />;
            })}
          </svg>
        </div>
        <div className="bk-dg-rows">
          {b.items.map((_, i) => (
            <div key={i} className={`bk-dg-row ${vis(ctx, i)}`} data-step={step(ctx, i)}>
              {label(i, 'bk-dg-l on-color')}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (b.kind === 'cycle') {
    const R = 36;
    return (
      <div className={`bk-dg-cycle ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
        <div className="bk-dg-shapes" data-x="raster">
          <svg viewBox="0 0 100 100">
            <defs>
              <marker id={`ah-${b.id}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={c.muted} />
              </marker>
            </defs>
            {b.items.map((_, i) => {
              const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + 0.38;
              const a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - 0.38;
              return <path key={i} d={`M ${50 + R * Math.cos(a0)} ${50 + R * Math.sin(a0)} A ${R} ${R} 0 0 1 ${50 + R * Math.cos(a1)} ${50 + R * Math.sin(a1)}`} fill="none" stroke={c.muted} strokeWidth="0.8" markerEnd={`url(#ah-${b.id})`} />;
            })}
          </svg>
        </div>
        {b.items.map((_, i) => {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          return (
            <div key={i} className="bk-dg-node" data-x="box" style={{ left: `${50 + R * Math.cos(a)}%`, top: `${50 + R * Math.sin(a)}%`, background: col(i) }}>
              {label(i, 'bk-dg-l on-color')}
            </div>
          );
        })}
      </div>
    );
  }

  if (b.kind === 'matrix') {
    return (
      <div className={`bk-dg-matrix ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
        {b.items.slice(0, 4).map((_, i) => (
          <div key={i} className="bk-dg-cell" data-x="box" style={{ background: mix(col(i), c.bg, i === 1 ? 0.6 : 0.85) }}>
            {label(i)}
          </div>
        ))}
      </div>
    );
  }

  // venn
  const k = Math.min(3, n);
  const pos = k === 2 ? [[38, 50], [62, 50]] : [[38, 40], [62, 40], [50, 64]];
  return (
    <div className={`bk-dg-venn ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
      <div className="bk-dg-shapes" data-x="raster">
        <svg viewBox="0 0 100 100">
          {pos.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={k === 2 ? 26 : 23} fill={[c.primary, c.accent, mix(c.primary, c.accent, 0.5)][i]} opacity={0.35} />
          ))}
        </svg>
      </div>
      {pos.map(([x, y], i) => (
        <div key={i} className="bk-dg-vl" style={{ left: `${x! + (x! < 50 ? -9 : x! > 50 ? 9 : 0)}%`, top: `${y! + (k === 3 && i === 2 ? 9 : -2)}%` }}>
          {label(i)}
        </div>
      ))}
    </div>
  );
}

function QuizView({ b, ctx }: { b: BlockOf<'quiz'> | BlockOf<'poll'>; ctx: BlockCtx }) {
  const q = b.type === 'quiz' ? b.quiz : b.poll;
  const answer = b.type === 'quiz' ? b.quiz.answer : undefined;
  const live = ctx.live;
  const max = Math.max(1, ...(live?.counts ?? [0]));
  const setQ = (fn: (q: { question: string; options: string[] }) => { question: string; options: string[] }) => (x: Block): Block =>
    x.type === 'quiz' ? { ...x, quiz: { ...x.quiz, ...fn(x.quiz) } } : x.type === 'poll' ? { ...x, poll: { ...x.poll, ...fn(x.poll) } } : x;
  return (
    <div className={`bk-quiz ${vis(ctx, 0)}`} data-step={step(ctx, 0)}>
      <div className="bk-quiz-main">
        <div className="bk-kicker">{b.type === 'quiz' ? 'Quiz' : 'Sondage'}</div>
        <T ctx={ctx} b={b} field="q" plain tag="h2" className="bk-h bk-quiz-q" value={q.question} set={(x, v) => setQ((qq) => ({ ...qq, question: v }))(x)} />
        <div className="bk-quiz-opts">
          {q.options.map((o, i) => {
            const n = live?.counts[i] ?? 0;
            const right = live?.reveal && answer === i;
            const wrong = live?.reveal && answer !== undefined && answer !== i;
            return (
              <div key={i} className={`bk-opt ${right ? 'right' : ''} ${wrong ? 'dim' : ''}`} data-x="box">
                <span className="bk-opt-k" data-x="box">
                  <span data-x="text">{String.fromCharCode(65 + i)}</span>
                </span>
                <T ctx={ctx} b={b} field={`o${i}`} plain tag="span" className="bk-opt-t" value={o} set={(x, v) => setQ((qq) => ({ ...qq, options: qq.options.map((y, j) => (j === i ? v : y)) }))(x)} />
                {live?.qr && <span className="bk-opt-bar" style={{ width: `${(n / max) * 100}%` }} />}
                {live?.qr && <span className="bk-opt-n">{fmtNum(n)}</span>}
              </div>
            );
          })}
        </div>
        {live?.reveal && b.type === 'quiz' && b.quiz.explanation && <p className="bk-quiz-exp">{b.quiz.explanation}</p>}
      </div>
      {live?.qr && (
        <div className="bk-qr">
          <img src={live.qr} alt="QR code pour répondre" data-url={live.joinUrl} />
          {live.joinUrl && <div className="bk-qr-url">{live.joinUrl.replace(/^https?:\/\//, '')}</div>}
          <div>Scanne pour répondre</div>
          <strong>
            {live.total} réponse{live.total > 1 ? 's' : ''}
          </strong>
        </div>
      )}
    </div>
  );
}

/** Mention du photographe (obligatoire pour Unsplash). */
export function CreditTag({ c }: { c: Credit }) {
  return (
    <a className="fv-credit" data-x="text" href={c.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      Photo : {c.name}, {c.source}
    </a>
  );
}
