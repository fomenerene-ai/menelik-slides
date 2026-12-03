import { useState } from 'react';
import { BLOCK_LABELS, frameLabel, uid, type Block, type Deck, type Elem, type Frame, type ShapeKind } from '../../core/model';
import { mapBlock, mapElems, mapFrame, patchElems, reorderElems, removeFrame, duplicateFrame, withImage, withMedia } from '../../core/ops';
import { useStore } from '../../core/store';
import { getTheme, THEME_IDS, type Theme } from '../../core/themes';
import { Icon } from '../../ui/blocks';
import { ScaledFrame, frameColors } from '../../ui/FrameView';
import { BlockProps } from './BlockProps';
import { QUICK_ACTIONS, rewriteFrame } from '../../ai/generate';
import { ColorPick, Field, IconBtn, Seg, Slider, Toggle } from './fields';
import { BLOCK_ICONS, IconPicker, ImageDialog } from './pickers';

type Tab = 'frame' | 'sel' | 'theme' | 'ai';

export function Inspector({ deck, frame, theme }: { deck: Deck; frame: Frame | undefined; theme: Theme }) {
  const sel = useStore((s) => s.sel);
  const hasSel = sel.kind === 'block' || sel.kind === 'elems';
  const [tab, setTab] = useState<Tab>('frame');
  const shown: Tab = hasSel && tab === 'frame' ? 'sel' : !hasSel && tab === 'sel' ? 'frame' : tab;
  return (
    <aside className="insp">
      <div className="tabs">
        <button className={shown === 'frame' ? 'on' : ''} onClick={() => setTab('frame')}>
          Frame
        </button>
        <button className={shown === 'sel' ? 'on' : ''} disabled={!hasSel} onClick={() => setTab('sel')}>
          {sel.kind === 'block' ? 'Bloc' : sel.kind === 'elems' ? 'Élément' : 'Sélection'}
        </button>
        <button className={shown === 'theme' ? 'on' : ''} onClick={() => setTab('theme')}>
          Thème
        </button>
        <button className={shown === 'ai' ? 'on' : ''} onClick={() => setTab('ai')} title="Retoucher la frame avec l’IA">
          <Icon name="Sparkles" size={15} /> IA
        </button>
      </div>
      <div className="insp-body">
        {shown === 'frame' && frame && <FrameProps deck={deck} f={frame} theme={theme} />}
        {shown === 'frame' && !frame && <p className="muted">Sélectionne une frame.</p>}
        {shown === 'sel' && sel.kind === 'block' && <BlockPanel deck={deck} frameId={sel.frameId} blockId={sel.blockId} />}
        {shown === 'sel' && sel.kind === 'elems' && <ElemPanel deck={deck} frameId={sel.frameId} ids={sel.ids} theme={theme} />}
        {shown === 'theme' && <ThemePanel deck={deck} />}
        {shown === 'ai' && frame && <AiPanel deck={deck} f={frame} />}
      </div>
    </aside>
  );
}

function FrameProps({ deck, f, theme }: { deck: Deck; f: Frame; theme: Theme }) {
  const { update, setFrame } = useStore.getState();
  const [img, setImg] = useState(false);
  const set = (patch: Partial<Frame>, key?: string) => update((d) => mapFrame(d, f.id, (x) => ({ ...x, ...patch })), key ? { coalesce: key } : undefined);
  const inPath = deck.path.includes(f.id);
  return (
    <>
      <div className="insp-title">
        <b>{frameLabel(f)}</b>
        <span className="muted small">{inPath ? `Étape ${deck.path.indexOf(f.id) + 1} du parcours` : 'Hors parcours'}</span>
      </div>
      <Field label="Forme">
        <Seg
          value={f.shape}
          options={[
            { v: 'rect', label: 'Écran', icon: 'RectangleHorizontal' },
            { v: 'circle', label: 'Rond', icon: 'Circle' },
            { v: 'invisible', label: 'Invisible', icon: 'Scan' },
          ]}
          onChange={(shape) => set({ shape })}
        />
      </Field>
      {f.shape === 'invisible' && <p className="muted small">Une frame invisible sert d’étape de caméra : en présentation, elle montre tout ce qu’elle recouvre sur la toile.</p>}
      <Field label="Mise en page">
        <Seg
          value={f.layout}
          options={[
            { v: 'stack', label: 'Colonne', icon: 'AlignLeft' },
            { v: 'center', label: 'Centré', icon: 'AlignCenter' },
            { v: 'split', label: 'Image à côté', icon: 'Columns2' },
            { v: 'cover', label: 'Image de fond', icon: 'Image' },
          ]}
          onChange={(layout) => set({ layout })}
        />
      </Field>
      {(f.layout === 'split' || f.layout === 'cover') && (
        <>
          <div className="row">
            <button className="btn sm grow" onClick={() => setImg(true)}>
              <Icon name="ImagePlus" size={16} /> {f.media ? 'Changer l’image' : 'Choisir une image'}
            </button>
            {f.media && <IconBtn icon="Trash2" label="Retirer l’image" onClick={() => update((d) => mapFrame(d, f.id, ({ media: _m, ...x }) => x))} />}
          </div>
          {f.layout === 'split' && (
            <Field label="Côté de l’image">
              <Seg value={f.side} options={[{ v: 'left', label: 'Gauche' }, { v: 'right', label: 'Droite' }]} onChange={(side) => set({ side })} />
            </Field>
          )}
          {f.layout === 'cover' && <Slider label="Assombrir l’image" value={f.overlay} min={0} max={0.9} step={0.05} onChange={(overlay) => set({ overlay }, `ov:${f.id}`)} />}
        </>
      )}
      <Field label="Ambiance">
        <Seg
          value={f.tone}
          options={[
            { v: 'default', label: 'Standard' },
            { v: 'soft', label: 'Douce' },
            { v: 'hero', label: 'Intense' },
          ]}
          onChange={(tone) => set({ tone })}
        />
      </Field>
      {f.layout !== 'center' && f.shape !== 'circle' && (
        <Field label="Alignement vertical">
          <Seg value={f.valign} options={[{ v: 'top', label: 'Haut' }, { v: 'center', label: 'Centre' }]} onChange={(valign) => set({ valign })} />
        </Field>
      )}
      <Toggle label="Décor du thème" value={f.decor} onChange={(decor) => set({ decor })} />
      <Toggle label="Dévoiler les éléments un par un" value={f.build} onChange={(build) => set({ build })} />
      <Field label="Transition d’arrivée">
        <Seg
          value={f.transition}
          options={[
            { v: 'auto', label: 'Zoom' },
            { v: 'fade', label: 'Fondu' },
            { v: 'slide', label: 'Glisser' },
            { v: 'none', label: 'Aucune' },
          ]}
          onChange={(transition) => set({ transition })}
        />
      </Field>
      <Field label="Notes de l’orateur">
        <textarea className="input" rows={4} value={f.notes} placeholder="Ce que tu veux dire sur cette frame…" onChange={(e) => set({ notes: e.target.value }, `notes:${f.id}`)} />
      </Field>
      <div className="row">
        <button
          className="btn sm"
          onClick={() =>
            update((d) => {
              const r = duplicateFrame(d, f.id);
              queueMicrotask(() => setFrame(r.newId));
              return r.deck;
            })
          }
        >
          <Icon name="Copy" size={16} /> Dupliquer
        </button>
        {inPath ? (
          <button className="btn sm" onClick={() => update((d) => ({ ...d, path: d.path.filter((p) => p !== f.id) }))}>
            <Icon name="EyeOff" size={16} /> Retirer du parcours
          </button>
        ) : (
          <button className="btn sm" onClick={() => update((d) => ({ ...d, path: [...d.path, f.id] }))}>
            <Icon name="Route" size={16} /> Ajouter au parcours
          </button>
        )}
        <button className="btn sm danger" disabled={deck.frames.length <= 1} onClick={() => update((d) => removeFrame(d, f.id))}>
          <Icon name="Trash2" size={16} /> Supprimer
        </button>
      </div>
      {img && (
        <ImageDialog
          idea={f.mediaIdea ?? ''}
          ratio={f.layout === 'split' ? 'portrait' : 'landscape'}
          onClose={() => setImg(false)}
          onPick={(p) => {
            update((d) => mapFrame(d, f.id, (x) => withMedia(x, p)));
            setImg(false);
          }}
        />
      )}
      <ColorsHint theme={theme} f={f} />
    </>
  );
}

function ColorsHint({ theme, f }: { theme: Theme; f: Frame }) {
  const c = frameColors(theme, f);
  return (
    <div className="palette" aria-label="Couleurs de la frame">
      {[c.bg, c.surface, c.text, c.primary, c.accent].map((x, i) => (
        <span key={i} style={{ background: x }} />
      ))}
    </div>
  );
}

function BlockPanel({ deck, frameId, blockId }: { deck: Deck; frameId: string; blockId: string }) {
  const { update } = useStore.getState();
  const [img, setImg] = useState(false);
  const f = deck.frames.find((x) => x.id === frameId);
  const b = f?.blocks.find((x) => x.id === blockId);
  if (!f || !b) return null;
  const set = (fn: (b: Block) => Block, key?: string) => update((d) => mapBlock(d, frameId, blockId, fn), key ? { coalesce: key } : undefined);
  return (
    <>
      <div className="insp-title">
        <b>
          <Icon name={BLOCK_ICONS[b.type]} size={16} /> {BLOCK_LABELS[b.type]}
        </b>
      </div>
      <BlockProps b={b} set={set} deck={deck} onPickImage={() => setImg(true)} />
      {img && (
        <ImageDialog
          idea={b.type === 'image' && b.caption && b.caption === b.alt ? b.caption : ''}
          onClose={() => setImg(false)}
          onPick={(p) => {
            set((x) => withImage(x, p));
            setImg(false);
          }}
        />
      )}
    </>
  );
}

const SHAPE_OPTS: { v: ShapeKind; label: string }[] = [
  { v: 'rect', label: 'Rectangle' },
  { v: 'round', label: 'Arrondi' },
  { v: 'ellipse', label: 'Ellipse' },
  { v: 'triangle', label: 'Triangle' },
  { v: 'diamond', label: 'Losange' },
  { v: 'hexagon', label: 'Hexagone' },
  { v: 'star', label: 'Étoile' },
  { v: 'arrow', label: 'Flèche' },
  { v: 'blob', label: 'Forme libre' },
];

function ElemPanel({ deck, frameId, ids, theme }: { deck: Deck; frameId: string | null; ids: string[]; theme: Theme }) {
  const { update, select } = useStore.getState();
  const [dlg, setDlg] = useState<'icon' | 'image' | null>(null);
  const f = frameId ? deck.frames.find((x) => x.id === frameId) : undefined;
  const els = (frameId ? f?.elements : deck.canvas.elements) ?? [];
  const e = els.find((x) => x.id === ids[0]);
  if (!e) return null;
  const c = f ? frameColors(theme, f) : theme.colors;
  const set = (patch: Partial<Elem>, key?: string) => update((d) => patchElems(d, frameId, ids, () => patch), key ? { coalesce: `${key}:${ids.join()}` } : undefined);
  const order = (dir: number) => update((d) => reorderElems(d, frameId, ids, dir));
  return (
    <>
      <div className="insp-title">
        <b>{ids.length > 1 ? `${ids.length} éléments` : { text: 'Texte libre', shape: 'Forme', image: 'Image', icon: 'Icône', line: 'Flèche' }[e.kind]}</b>
      </div>
      {e.kind === 'text' && (
        <>
          <Field label="Police">
            <Seg
              value={e.font ?? 'heading'}
              options={[
                { v: 'heading', label: 'Titre' },
                { v: 'body', label: 'Texte' },
                { v: 'hand', label: 'Manuscrite' },
              ]}
              onChange={(font) => set({ font })}
            />
          </Field>
          <Slider label="Taille" value={e.fontSize ?? 32} min={12} max={200} onChange={(fontSize) => set({ fontSize }, 'fs')} unit=" px" />
          <div className="row">
            <Toggle label="Gras" value={!!e.bold} onChange={(bold) => set({ bold })} />
          </div>
          <Field label="Alignement">
            <Seg
              value={e.align ?? 'left'}
              options={[
                { v: 'left', label: 'Gauche', icon: 'AlignLeft' },
                { v: 'center', label: 'Centre', icon: 'AlignCenter' },
                { v: 'right', label: 'Droite', icon: 'AlignRight' },
              ]}
              onChange={(align) => set({ align })}
            />
          </Field>
          <ColorPick label="Couleur" value={e.color} colors={c} onChange={(color) => set({ color })} />
          <p className="muted small">Double-clic sur le texte pour le modifier.</p>
        </>
      )}
      {e.kind === 'shape' && (
        <>
          <Field label="Forme">
            <select className="input" value={e.shape ?? 'rect'} onChange={(ev) => set({ shape: ev.target.value as ShapeKind })}>
              {SHAPE_OPTS.map((s) => (
                <option key={s.v} value={s.v}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <ColorPick label="Remplissage" value={e.fill} colors={c} allowNone onChange={(fill) => set({ fill })} />
          <ColorPick label="Contour" value={e.stroke ?? 'none'} colors={c} allowNone onChange={(stroke) => set({ stroke })} />
          {e.stroke && e.stroke !== 'none' && <Slider label="Épaisseur du contour" value={e.strokeW ?? 4} min={1} max={30} onChange={(strokeW) => set({ strokeW }, 'sw')} />}
          {e.shape === 'round' && <Slider label="Arrondi" value={e.radius ?? 24} min={0} max={200} onChange={(radius) => set({ radius }, 'rad')} />}
        </>
      )}
      {e.kind === 'icon' && (
        <>
          <button className="btn sm wide" onClick={() => setDlg('icon')}>
            <Icon name={e.icon} size={18} /> Changer l’icône
          </button>
          <ColorPick label="Couleur" value={e.color} colors={c} onChange={(color) => set({ color })} />
        </>
      )}
      {e.kind === 'image' && (
        <>
          <button className="btn sm wide" onClick={() => setDlg('image')}>
            <Icon name="ImagePlus" size={18} /> Changer l’image
          </button>
          <Slider label="Arrondi" value={e.radius ?? 0} min={0} max={300} onChange={(radius) => set({ radius }, 'rad')} />
        </>
      )}
      {e.kind === 'line' && (
        <>
          <ColorPick label="Couleur" value={e.stroke} colors={c} onChange={(stroke) => set({ stroke })} />
          <Slider label="Épaisseur" value={e.strokeW ?? 6} min={1} max={30} onChange={(strokeW) => set({ strokeW }, 'sw')} />
          <Toggle label="Pointe au début" value={!!e.arrowStart} onChange={(arrowStart) => set({ arrowStart })} />
          <Toggle label="Pointe à la fin" value={!!e.arrowEnd} onChange={(arrowEnd) => set({ arrowEnd })} />
          <Toggle label="Pointillés" value={!!e.dash} onChange={(dash) => set({ dash })} />
        </>
      )}
      <Slider label="Opacité" value={e.opacity ?? 1} min={0.1} max={1} step={0.05} onChange={(opacity) => set({ opacity }, 'op')} />
      <Slider label="Rotation" value={e.rot} min={-180} max={180} onChange={(rot) => set({ rot }, 'rot')} unit="°" />
      <Field label="Lien en présentation">
        <select className="input" value={e.link ?? ''} onChange={(ev) => set(ev.target.value ? { link: ev.target.value } : { link: undefined })}>
          <option value="">Aucun</option>
          {deck.frames.map((x) => (
            <option key={x.id} value={x.id}>
              Aller à : {frameLabel(x)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Ordre">
        <div className="row">
          <IconBtn icon="BringToFront" label="Premier plan" onClick={() => order(Infinity)} />
          <IconBtn icon="ArrowUp" label="Avancer" onClick={() => order(1)} />
          <IconBtn icon="ArrowDown" label="Reculer" onClick={() => order(-1)} />
          <IconBtn icon="SendToBack" label="Arrière-plan" onClick={() => order(-Infinity)} />
        </div>
      </Field>
      <div className="row">
        <button
          className="btn sm"
          onClick={() => {
            const copies = els.filter((x) => ids.includes(x.id)).map((x) => ({ ...structuredClone(x), id: uid(), x: x.x + 30, y: x.y + 30 }));
            update((d) => mapElems(d, frameId, (list) => [...list, ...copies]));
            select({ kind: 'elems', frameId, ids: copies.map((x) => x.id) });
          }}
        >
          <Icon name="Copy" size={16} /> Dupliquer
        </button>
        <button className="btn sm danger" onClick={() => update((d) => mapElems(d, frameId, (list) => list.filter((x) => !ids.includes(x.id))))}>
          <Icon name="Trash2" size={16} /> Supprimer
        </button>
      </div>
      {dlg === 'icon' && (
        <IconPicker
          onClose={() => setDlg(null)}
          onPick={(icon) => {
            set({ icon });
            setDlg(null);
          }}
        />
      )}
      {dlg === 'image' && (
        <ImageDialog
          onClose={() => setDlg(null)}
          onPick={(p) => {
            set({ src: p.src });
            setDlg(null);
          }}
        />
      )}
    </>
  );
}

const THEME_PREVIEW_W = 128;

function ThemePanel({ deck }: { deck: Deck }) {
  const brand = useStore((s) => s.settings.brand);
  const { update, go } = useStore.getState();
  const sample = deck.frames.find((f) => f.id === deck.path[0]) ?? deck.frames[0];
  const sample2 = deck.frames.find((f) => f.id === deck.path[1]) ?? sample;
  return (
    <>
      <div className="theme-grid">
        {THEME_IDS.map((id) => {
          const th = getTheme(id, brand);
          return (
            <button key={id} className={`theme-card ${deck.themeId === id ? 'on' : ''}`} onClick={() => update((d) => ({ ...d, themeId: id }))} title={th.description}>
              <div className="theme-prev" style={{ background: th.canvas.bg }}>
                {sample && <ScaledFrame width={THEME_PREVIEW_W} frame={sample} theme={th} thumb />}
                {sample2 && sample2 !== sample && <ScaledFrame width={THEME_PREVIEW_W} frame={sample2} theme={th} thumb />}
              </div>
              <span>{th.name}</span>
            </button>
          );
        })}
      </div>
      <button className="btn sm wide" onClick={() => go({ name: 'settings' })}>
        <Icon name="Palette" size={16} /> Régler « Ma charte » (couleurs, polices, logo)
      </button>
      <Field label="Pied de page">
        <input className="input" value={deck.footer ?? ''} placeholder="Nom, événement, date…" onChange={(e) => update((d) => ({ ...d, footer: e.target.value }), { coalesce: 'footer' })} />
      </Field>
    </>
  );
}

function AiPanel({ deck, f }: { deck: Deck; f: Frame }) {
  const settings = useStore((s) => s.settings);
  const { update, go } = useStore.getState();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const run = async (instruction: string) => {
    if (!instruction.trim()) return;
    setBusy(true);
    setErr('');
    try {
      const next = await rewriteFrame(settings, deck.title, f, instruction);
      update((d) => ({ ...d, frames: d.frames.map((x) => (x.id === f.id ? { ...next, x: x.x, y: x.y, w: x.w, rot: x.rot } : x)) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Échec.');
    } finally {
      setBusy(false);
    }
  };
  if (!settings.apiKey)
    return (
      <p className="note">
        Ajoute ta clé API Anthropic dans{' '}
        <a href="#" onClick={(e) => (e.preventDefault(), go({ name: 'settings' }))}>
          les Réglages
        </a>{' '}
        pour retoucher les frames avec l’IA.
      </p>
    );
  return (
    <>
      <p className="muted small">L’IA réécrit la frame affichée. Annule avec Ctrl+Z si le résultat ne te plaît pas.</p>
      <div className="chips">
        {QUICK_ACTIONS.map((a) => (
          <button key={a.label} className="chip" disabled={busy} onClick={() => void run(a.text)}>
            {a.label}
          </button>
        ))}
      </div>
      <Field label="Ta consigne">
        <textarea className="input" rows={3} value={text} placeholder="Ex. : ajoute un exemple chiffré, transforme en frise…" onChange={(e) => setText(e.target.value)} />
      </Field>
      <button className="btn primary wide" disabled={busy || !text.trim()} onClick={() => void run(text)}>
        <Icon name="Sparkles" size={18} /> {busy ? 'L’IA travaille…' : 'Appliquer'}
      </button>
      {err && <p className="err">{err}</p>}
    </>
  );
}
