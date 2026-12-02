import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Slide } from '../core/model';
import { mix, type Theme } from '../core/themes';
import { Chart } from './Chart';
import { embedUrl } from './media';
import './slide.css';

export const SLIDE_W = 1280;
export const SLIDE_H = 720;

export interface LiveView {
  counts: number[];
  total: number;
  reveal: boolean;
  qr?: string;
  joinUrl?: string;
}

interface Props {
  slide: Slide;
  theme: Theme;
  index: number;
  total: number;
  footer?: string | undefined;
  logo?: string | undefined;
  /** Nombre de puces visibles (build). Infinity = toutes. */
  step?: number;
  /** Mode miniature : pas d'iframe ni d'interactions. */
  thumb?: boolean;
  live?: LiveView | undefined;
  onLink?: (targetId: string) => void;
}

const HERO: Slide['layout'][] = ['title', 'section', 'closing'];

export function SlideView({ slide, theme, index, total, footer, logo, step = Infinity, thumb, live, onLink }: Props) {
  const c = theme.colors;
  const hero = HERO.includes(slide.layout);
  const style = {
    '--bg': hero ? c.heroBackground : c.background,
    '--fg': hero ? c.heroText : c.text,
    '--muted': hero ? mix(c.heroText, c.heroBackground, 0.3) : c.muted,
    '--primary': c.primary,
    '--accent': c.accent,
    '--surface': hero ? mix(c.heroBackground, c.heroText, 0.1) : c.surface,
    '--heading': `'${theme.headingFont}', Inter, system-ui, sans-serif`,
    '--body': `'${theme.bodyFont}', Inter, system-ui, sans-serif`,
    width: SLIDE_W,
    height: SLIDE_H,
  } as CSSProperties;

  const shown = (i: number) => (slide.build ? i < step : true);

  return (
    <div className={`sl sl-${slide.layout} ${hero ? 'sl-hero' : ''}`} style={style}>
      {!hero && <div className="sl-bar" />}
      <div className="sl-body">{renderBody(slide, theme, shown, !!thumb, live)}</div>
      {slide.links && slide.links.length > 0 && (
        <div className="sl-links">
          {slide.links.map((l, i) => (
            <button key={i} className="sl-link" disabled={thumb} onClick={(e) => { e.stopPropagation(); onLink?.(l.targetId); }}>
              {l.label} →
            </button>
          ))}
        </div>
      )}
      {logo && <img className="sl-logo" src={logo} alt="" />}
      {!hero && (
        <div className="sl-foot">
          <span>{footer}</span>
          <span>
            {index + 1} / {total}
          </span>
        </div>
      )}
    </div>
  );
}

function Bullets({ items, shown }: { items: string[]; shown: (i: number) => boolean }) {
  return (
    <ul className="sl-bullets">
      {items.map((b, i) => (
        <li key={i} className={shown(i) ? 'in' : 'out'}>
          {b}
        </li>
      ))}
    </ul>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h2 className="sl-title">{children}</h2>;
}

function renderBody(s: Slide, theme: Theme, shown: (i: number) => boolean, thumb: boolean, live?: LiveView) {
  const c = theme.colors;
  switch (s.layout) {
    case 'title':
      return (
        <div className="sl-center">
          <h1 className="sl-h1">{s.title}</h1>
          {s.subtitle && <p className="sl-sub">{s.subtitle}</p>}
          <div className="sl-rule" />
        </div>
      );
    case 'section':
      return (
        <div className="sl-center sl-left">
          <div className="sl-kicker">Partie</div>
          <h1 className="sl-h1">{s.title}</h1>
          {s.subtitle && <p className="sl-sub">{s.subtitle}</p>}
        </div>
      );
    case 'closing':
      return (
        <div className="sl-center">
          <h1 className="sl-h1">{s.title}</h1>
          {s.subtitle && <p className="sl-sub">{s.subtitle}</p>}
        </div>
      );
    case 'agenda':
      return (
        <>
          <Title>{s.title}</Title>
          <ol className="sl-agenda">
            {(s.bullets ?? []).map((b, i) => (
              <li key={i} className={shown(i) ? 'in' : 'out'}>
                <span className="sl-num">{String(i + 1).padStart(2, '0')}</span>
                {b}
              </li>
            ))}
          </ol>
        </>
      );
    case 'bullets':
      return (
        <div className={s.image ? 'sl-split' : ''}>
          <div>
            <Title>{s.title}</Title>
            {s.subtitle && <p className="sl-lead">{s.subtitle}</p>}
            <Bullets items={s.bullets ?? []} shown={shown} />
          </div>
          {s.image && <img className="sl-side-img" src={s.image} alt={s.imageCaption ?? ''} />}
        </div>
      );
    case 'twoColumns':
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-cols">
            {[s.left, s.right].map((col, ci) => (
              <div key={ci} className="sl-col">
                <h3>{col?.heading}</h3>
                <Bullets items={col?.bullets ?? []} shown={(i) => shown((ci === 1 ? (s.left?.bullets.length ?? 0) : 0) + i)} />
              </div>
            ))}
          </div>
        </>
      );
    case 'image':
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-image">
            {s.image ? (
              <img src={s.image} alt={s.imageCaption ?? ''} />
            ) : (
              <div className="sl-placeholder">🖼 {s.imageCaption || 'Ajoute une image'}</div>
            )}
          </div>
          {s.image && s.imageCaption && <p className="sl-caption">{s.imageCaption}</p>}
        </>
      );
    case 'quote':
      return (
        <div className="sl-center sl-quote">
          {s.title && <div className="sl-kicker">{s.title}</div>}
          <blockquote>« {s.quote?.text} »</blockquote>
          <cite>{s.quote?.author}</cite>
        </div>
      );
    case 'stats':
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-stats">
            {(s.stats ?? []).map((st, i) => (
              <div key={i} className={`sl-stat ${shown(i) ? 'in' : 'out'}`}>
                <div className="sl-stat-v">{st.value}</div>
                <div className="sl-stat-l">{st.label}</div>
              </div>
            ))}
          </div>
        </>
      );
    case 'chart':
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-chart">
            {s.chart && <Chart chart={s.chart} palette={theme.chart} text={c.text} muted={c.muted} grid={mix(c.background, c.text, 0.12)} />}
          </div>
        </>
      );
    case 'timeline':
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-timeline">
            {(s.timeline ?? []).map((t, i) => (
              <div key={i} className={`sl-step ${shown(i) ? 'in' : 'out'}`}>
                <div className="sl-dot" />
                <div className="sl-date">{t.date}</div>
                <div className="sl-step-l">{t.label}</div>
              </div>
            ))}
          </div>
        </>
      );
    case 'quiz':
    case 'poll': {
      const q = s.layout === 'quiz' ? s.quiz : s.poll;
      const answer = s.layout === 'quiz' ? s.quiz?.answer : undefined;
      const max = Math.max(1, ...(live?.counts ?? [0]));
      return (
        <div className="sl-quizwrap">
          <div className="sl-quizmain">
            <div className="sl-kicker">{s.layout === 'quiz' ? 'Quiz' : 'Sondage'}</div>
            <Title>{q?.question || s.title}</Title>
            <div className="sl-options">
              {(q?.options ?? []).map((o, i) => {
                const n = live?.counts[i] ?? 0;
                const right = live?.reveal && answer === i;
                const wrong = live?.reveal && answer !== undefined && answer !== i;
                return (
                  <div key={i} className={`sl-opt ${right ? 'right' : ''} ${wrong ? 'dim' : ''}`}>
                    <span className="sl-opt-k">{String.fromCharCode(65 + i)}</span>
                    <span className="sl-opt-t">{o}</span>
                    {live?.qr && <span className="sl-opt-bar" style={{ width: `${(n / max) * 100}%` }} />}
                    {live?.qr && <span className="sl-opt-n">{n}</span>}
                  </div>
                );
              })}
            </div>
            {live?.reveal && s.quiz?.explanation && <p className="sl-lead">{s.quiz.explanation}</p>}
          </div>
          {live?.qr && (
            <div className="sl-qr">
              <img src={live.qr} alt="QR code pour répondre" data-url={live.joinUrl} />
              {live.joinUrl && <div className="sl-qr-url">{live.joinUrl.replace(/^https?:\/\//, "")}</div>}
              <div>Scanne pour répondre</div>
              <strong>{live.total} réponse{live.total > 1 ? 's' : ''}</strong>
            </div>
          )}
        </div>
      );
    }
    case 'video': {
      const embed = s.video ? embedUrl(s.video) : null;
      return (
        <>
          <Title>{s.title}</Title>
          <div className="sl-video">
            {!s.video || thumb ? (
              <div className="sl-placeholder">▶ {s.subtitle || (s.video ? 'Vidéo' : 'Ajoute une URL de vidéo')}</div>
            ) : embed ? (
              <iframe src={embed} title={s.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
            ) : (
              <video src={s.video} controls />
            )}
          </div>
        </>
      );
    }
  }
}

/** Affiche une slide à l'échelle de son conteneur. */
export function ScaledSlide(props: Props & { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.2);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setScale(Math.min(r.width / SLIDE_W, r.height / SLIDE_H) || 0.1);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { className, ...rest } = props;
  return (
    <div ref={ref} className={`scaled ${className ?? ''}`}>
      <div className="scaled-inner" style={{ width: SLIDE_W * scale, height: SLIDE_H * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
          <SlideView {...rest} />
        </div>
      </div>
    </div>
  );
}
