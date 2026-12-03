import { useLayoutEffect, useMemo, useRef, useState, useEffect, type CSSProperties, type ReactNode, type PointerEvent as RPointerEvent } from 'react';
import type { Elem, Frame, ShapeKind } from '../core/model';
import { frameBox } from '../core/model';
import type { Theme, ThemeColors } from '../core/themes';
import { readableOn, resolveColor, toneColors } from '../core/themes';
import { buildPlan } from '../core/build';
import { decorSvg, seedFrom } from './decor';
import { BlockView, CreditTag, Icon, type BlockCtx, type EditApi, type LiveView } from './blocks';
import { Editable } from './Editable';

export const BASE_FONT = 26;
/** Agrandissement maximal d'un contenu peu dense. */
const MAX_FIT = 1.3;

export interface FrameViewProps {
  frame: Frame;
  theme: Theme;
  footer?: string | undefined;
  page?: number | undefined;
  logo?: string | undefined;
  /** Nombre d'unités dévoilées (undefined : tout). */
  step?: number | undefined;
  thumb?: boolean;
  edit?: EditApi | null;
  live?: LiveView | undefined;
  onLink?: ((id: string) => void) | undefined;
  /** Calque d'éléments libres remplacé par l'éditeur (poignées). */
  elemLayer?: ReactNode;
  /** Bordure pointillée des frames invisibles (éditeur, toile). */
  showInvisible?: boolean;
}

export function fontStack(name: string): string {
  const serif = /Fraunces|Playfair|Serif|Baskerville|Georgia/.test(name);
  return `"${name}", ${serif ? 'Georgia, serif' : 'system-ui, sans-serif'}`;
}

/** Variables CSS d'une frame. */
export function frameVars(theme: Theme, c: ThemeColors): CSSProperties {
  return {
    ['--bg' as string]: c.bg,
    ['--surface' as string]: c.surface,
    ['--text' as string]: c.text,
    ['--muted' as string]: c.muted,
    ['--primary' as string]: c.primary,
    ['--accent' as string]: c.accent,
    ['--line' as string]: c.line,
    ['--on-primary' as string]: readableOn(c.primary),
    ['--on-accent' as string]: readableOn(c.accent),
    ['--radius' as string]: `${theme.radius}px`,
    ['--hfont' as string]: fontStack(theme.fonts.heading),
    ['--bfont' as string]: fontStack(theme.fonts.body),
    ['--hweight' as string]: theme.headingWeight,
    ['--hcase' as string]: theme.headingCase === 'upper' ? 'uppercase' : 'none',
    ['--htrack' as string]: `${theme.headingTracking}em`,
  };
}

/** Couleurs effectives d'une frame (ton + image de couverture). */
export function frameColors(theme: Theme, f: Frame): ThemeColors {
  const c = toneColors(theme, f.tone);
  if (f.layout === 'cover' && f.media) return { ...c, text: '#FFFFFF', muted: 'rgba(255,255,255,.82)', surface: 'rgba(255,255,255,.12)', line: 'rgba(255,255,255,.25)', primary: c.primary, accent: c.accent };
  return c;
}

/**
 * Rendu d'une frame à sa taille virtuelle (1280 x 720, ou 720 x 720 pour un rond).
 * Le contenu (blocs) s'ajuste automatiquement pour tenir dans le cadre.
 */
export function FrameView(p: FrameViewProps) {
  const { frame: f, theme } = p;
  const box = frameBox(f);
  const c = useMemo(() => frameColors(theme, f), [theme, f]);
  const plan = useMemo(() => buildPlan(f), [f]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const [fontsReady, setFontsReady] = useState(0);

  useEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => alive && setFontsReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, []);

  // Ajustement automatique : réduit la taille de base jusqu'à ce que le contenu tienne.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const flow = flowRef.current;
    if (!body || !flow) return;
    const fits = (k: number) => {
      body.style.fontSize = `${BASE_FONT * k}px`;
      return flow.scrollHeight <= body.clientHeight + 1 && flow.scrollWidth <= body.clientWidth + 2;
    };
    if (fits(MAX_FIT)) return;
    let lo = 0.45;
    let hi = MAX_FIT;
    for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    fits(lo);
  });

  const decor = useMemo(() => {
    if (!f.decor || f.shape === 'invisible' || (f.layout === 'cover' && f.media)) return '';
    const kind = f.tone === 'hero' ? theme.decorHero : theme.decor;
    return decorSvg(kind, c, box.w, box.h, seedFrom(f.id), f.tone === 'hero');
  }, [f.decor, f.shape, f.layout, f.media, f.tone, f.id, theme, c, box.w, box.h]);

  // Sans dévoilement progressif, tout est visible quelle que soit l’étape demandée.
  const step = f.build ? p.step : undefined;
  const shown = (u: number) => step === undefined || u < step;
  const ctxBase = { theme, c, edit: p.edit ?? null, shown, thumb: !!p.thumb, live: p.live, onLink: p.onLink };

  const media = f.layout === 'split' || f.layout === 'cover';
  const showChrome = f.shape === 'rect' && f.tone !== 'hero' && f.layout !== 'cover';
  const cls = [
    'fv',
    `shape-${f.shape}`,
    `lay-${f.layout}`,
    `side-${f.side}`,
    `va-${f.valign}`,
    `tone-${f.tone}`,
    `card-${theme.card}`,
    theme.dark ? 'dark' : 'light',
    p.thumb ? 'thumb' : '',
    p.edit ? 'editing' : '',
    p.showInvisible ? 'show-inv' : '',
  ].join(' ');

  return (
    <div className={cls} style={{ ...frameVars(theme, c), width: box.w, height: box.h }} data-frame={f.id}>
      {f.shape !== 'invisible' && <div className="fv-bg" data-x="bg" />}
      {decor && <div className="fv-decor" data-x="raster" aria-hidden dangerouslySetInnerHTML={{ __html: decor }} />}
      {media && (
        <div className="fv-media">
          {f.media ? (
            <img src={f.media} alt="" data-x="image" data-fit="cover" draggable={false} />
          ) : (
            <div className="fv-media-ph" data-x="box" onClick={p.edit ? (e) => (e.stopPropagation(), p.edit?.pickMedia()) : undefined}>
              {p.edit ? (
                <>
                  <Icon name="ImagePlus" size={48} />
                  <span>Ajouter une image</span>
                  {f.mediaIdea && <small className="ph-idea">{f.mediaIdea}</small>}
                </>
              ) : f.layout === 'split' ? (
                <Icon name="Sparkles" size={64} />
              ) : null}
            </div>
          )}
          {f.layout === 'cover' && f.media && <div className="fv-overlay" data-x="box" style={{ opacity: f.overlay }} />}
          {f.media && f.mediaCredit && <CreditTag c={f.mediaCredit} />}
        </div>
      )}
      <div className="fv-body" ref={bodyRef} data-fit={fontsReady}>
        <div className="fv-flow" ref={flowRef}>
          {f.blocks.map((b) => {
            const sel = p.edit?.selectedBlock === b.id;
            const ctx: BlockCtx = { ...ctxBase, start: plan.start.get(b.id) ?? 0 };
            return (
              <div
                key={b.id}
                className={`fv-block t-${b.type} ${sel ? 'sel' : ''}`}
                data-block={b.id}
                onPointerDown={p.edit ? (e) => (e.stopPropagation(), p.edit?.selectBlock(b.id)) : undefined}
              >
                <BlockView b={b} ctx={ctx} />
              </div>
            );
          })}
        </div>
      </div>
      {showChrome && (p.footer || p.page !== undefined) && (
        <div className="fv-foot">
          <span data-x="text">{p.footer}</span>
          {p.page !== undefined && <span data-x="text">{p.page}</span>}
        </div>
      )}
      {p.logo && f.shape === 'rect' && <img className="fv-logo" src={p.logo} alt="" data-x="image" data-fit="contain" />}
      <div className="fv-elems">{p.elemLayer ?? f.elements.map((e) => <ElemView key={e.id} e={e} c={c} theme={theme} onLink={p.onLink} />)}</div>
    </div>
  );
}

// ---------------- Éléments libres ----------------

export function shapePath(kind: ShapeKind, w: number, h: number, radius = 24): string {
  const r = Math.min(radius, w / 2, h / 2);
  switch (kind) {
    case 'rect':
      return `M0 0H${w}V${h}H0Z`;
    case 'round':
      return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    case 'ellipse':
      return `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 0 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 0 0 ${h / 2}Z`;
    case 'triangle':
      return `M${w / 2} 0L${w} ${h}H0Z`;
    case 'diamond':
      return `M${w / 2} 0L${w} ${h / 2}L${w / 2} ${h}L0 ${h / 2}Z`;
    case 'hexagon':
      return `M${w * 0.25} 0H${w * 0.75}L${w} ${h / 2}L${w * 0.75} ${h}H${w * 0.25}L0 ${h / 2}Z`;
    case 'arrow':
      return `M0 ${h * 0.3}H${w * 0.62}V0L${w} ${h / 2}L${w * 0.62} ${h}V${h * 0.7}H0Z`;
    case 'star': {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const k = i % 2 ? 0.42 : 1;
        pts.push(`${(w / 2 + (Math.cos(a) * w * k) / 2).toFixed(1)} ${(h / 2 + (Math.sin(a) * h * k) / 2).toFixed(1)}`);
      }
      return `M${pts.join('L')}Z`;
    }
    case 'blob': {
      const p = [
        [0.5, 0.02], [0.9, 0.18], [0.98, 0.58], [0.72, 0.96], [0.28, 0.92], [0.03, 0.62], [0.12, 0.2],
      ].map(([x, y]) => [x! * w, y! * h] as const);
      const n = p.length;
      let d = `M${p[0]![0]} ${p[0]![1]}`;
      for (let i = 0; i < n; i++) {
        const p0 = p[(i - 1 + n) % n]!;
        const p1 = p[i]!;
        const p2 = p[(i + 1) % n]!;
        const p3 = p[(i + 2) % n]!;
        d += `C${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
      }
      return d + 'Z';
    }
  }
}

export function elemFont(e: Elem, theme: Theme): string {
  if (e.font === 'hand') return fontStack('Caveat Variable');
  return fontStack(e.font === 'body' ? theme.fonts.body : theme.fonts.heading);
}

interface ElemViewProps {
  e: Elem;
  c: ThemeColors;
  theme: Theme;
  onLink?: ((id: string) => void) | undefined;
  /** Édition du texte en place. */
  onText?: ((html: string) => void) | undefined;
  onPointerDown?: ((ev: RPointerEvent<HTMLDivElement>) => void) | undefined;
  onDoubleClick?: (() => void) | undefined;
  className?: string;
}

export function ElemView({ e, c, theme, onLink, onText, onPointerDown, onDoubleClick, className }: ElemViewProps) {
  const style: CSSProperties = {
    left: e.x,
    top: e.y,
    width: e.w,
    height: e.h,
    transform: e.rot ? `rotate(${e.rot}deg)` : undefined,
    opacity: e.opacity ?? 1,
    cursor: e.link && onLink ? 'pointer' : undefined,
  };
  const click = e.link && onLink ? (ev: React.MouseEvent) => (ev.stopPropagation(), onLink(e.link!)) : undefined;
  let inner: ReactNode = null;
  switch (e.kind) {
    case 'text':
      inner = (
        <Editable
          className="el-text"
          value={e.text ?? ''}
          onChange={onText}
          style={{ fontSize: e.fontSize ?? 32, fontFamily: elemFont(e, theme), fontWeight: e.bold ? 750 : 400, textAlign: e.align ?? 'left', color: resolveColor(e.color, c, c.text), lineHeight: e.font === 'hand' ? 1.05 : 1.2 }}
          autoFocus={!!onText}
        />
      );
      break;
    case 'shape':
      inner = (
        <svg width="100%" height="100%" viewBox={`0 0 ${Math.max(1, e.w)} ${Math.max(1, e.h)}`} preserveAspectRatio="none" overflow="visible">
          <path d={shapePath(e.shape ?? 'rect', e.w, e.h, e.radius)} fill={resolveColor(e.fill, c, c.primary)} stroke={resolveColor(e.stroke, c, 'none')} strokeWidth={e.stroke && e.stroke !== 'none' ? (e.strokeW ?? 4) : 0} />
        </svg>
      );
      break;
    case 'image':
      inner = e.src ? (
        <img src={e.src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: e.radius ?? 0, display: 'block' }} />
      ) : (
        <div className="el-ph" style={{ borderRadius: e.radius ?? 0 }}>
          <Icon name="Image" size={40} />
        </div>
      );
      break;
    case 'icon':
      inner = <Icon name={e.icon} size="100%" color={resolveColor(e.color, c, c.primary)} stroke={1.8} />;
      break;
    case 'line': {
      const col = resolveColor(e.stroke, c, c.primary);
      const sw = e.strokeW ?? 6;
      const id = `ar-${e.id}`;
      inner = (
        <svg width="100%" height="100%" viewBox={`0 0 ${Math.max(1, e.w)} ${Math.max(1, e.h)}`} preserveAspectRatio="none" overflow="visible">
          <defs>
            <marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M0 0L10 5L0 10z" fill={col} />
            </marker>
          </defs>
          <line x1={sw} y1={e.h / 2} x2={e.w - sw} y2={e.h / 2} stroke={col} strokeWidth={sw} strokeLinecap="round" strokeDasharray={e.dash ? `${sw * 2.2} ${sw * 1.8}` : undefined} markerEnd={e.arrowEnd ? `url(#${id})` : undefined} markerStart={e.arrowStart ? `url(#${id})` : undefined} />
        </svg>
      );
      break;
    }
  }
  return (
    <div className={`el el-${e.kind} ${className ?? ''}`} style={style} data-elem={e.id} data-link={e.link} onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} onClick={click}>
      {inner}
    </div>
  );
}

// ---------------- Mise à l'échelle ----------------

/** Frame réduite à une largeur donnée (vignettes, aperçus). */
export function ScaledFrame({ width, ...p }: FrameViewProps & { width: number }) {
  const box = frameBox(p.frame);
  const k = width / box.w;
  return (
    <div className={`scaled ${p.frame.shape === 'circle' ? 'round' : ''}`} style={{ width, height: box.h * k }}>
      <div style={{ width: box.w, height: box.h, transform: `scale(${k})`, transformOrigin: '0 0' }}>
        <FrameView {...p} />
      </div>
    </div>
  );
}

/** Échelle pour faire tenir w x h dans l'élément observé. */
export function useFitScale(w: number, h: number, pad = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.5);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => setK(Math.max(0.05, Math.min((el.clientWidth - pad * 2) / w, (el.clientHeight - pad * 2) / h)));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h, pad]);
  return { ref, k };
}

