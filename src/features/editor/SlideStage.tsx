import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BLOCK_LABELS, LIST_TYPES, convertBlock, defaultBlock, frameBox, newElem, type Block, type BlockType, type Elem, type Frame, type ShapeKind } from '../../core/model';
import { insertBlock, mapBlock, mapElems, mapFrame, moveBlock, removeBlock, duplicateBlock, patchElems, withImage, withMedia } from '../../core/ops';
import { useStore } from '../../core/store';
import type { Theme } from '../../core/themes';
import { FrameView, frameColors, useFitScale } from '../../ui/FrameView';
import { Icon, type EditApi } from '../../ui/blocks';
import { ElemLayer } from './ElemLayer';
import { IconBtn } from './fields';
import { BLOCK_ICONS, IconPicker, ImageDialog, InsertMenu } from './pickers';

type Dialog =
  | { kind: 'insert'; afterId?: string | undefined }
  | { kind: 'icon'; blockId: string; index: number }
  | { kind: 'icon-elem' }
  | { kind: 'image'; blockId: string }
  | { kind: 'media' }
  | { kind: 'image-elem' }
  | null;

const SHAPES: { v: ShapeKind; label: string; icon: string }[] = [
  { v: 'round', label: 'Rectangle arrondi', icon: 'Square' },
  { v: 'ellipse', label: 'Ellipse', icon: 'Circle' },
  { v: 'triangle', label: 'Triangle', icon: 'Triangle' },
  { v: 'diamond', label: 'Losange', icon: 'Diamond' },
  { v: 'hexagon', label: 'Hexagone', icon: 'Hexagon' },
  { v: 'star', label: 'Étoile', icon: 'Star' },
  { v: 'arrow', label: 'Flèche', icon: 'MoveRight' },
  { v: 'blob', label: 'Forme libre', icon: 'Cloud' },
];

export function SlideStage({ frame: f, theme, footer, page, logo }: { frame: Frame; theme: Theme; footer?: string | undefined; page?: number | undefined; logo?: string | undefined }) {
  const sel = useStore((s) => s.sel);
  const { update, select } = useStore.getState();
  const box = frameBox(f);
  const { ref, k } = useFitScale(box.w, box.h, 36);
  const innerRef = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [shapeMenu, setShapeMenu] = useState(false);
  const [focusId, setFocusId] = useState<string>();
  const c = useMemo(() => frameColors(theme, f), [theme, f]);

  const selBlock = sel.kind === 'block' && sel.frameId === f.id ? sel.blockId : undefined;
  const selElems = sel.kind === 'elems' && sel.frameId === f.id ? sel.ids : [];

  const edit: EditApi = {
    setBlock: (id, fn, key) => update((d) => mapBlock(d, f.id, id, fn), key ? { coalesce: key } : undefined),
    selectBlock: (id) => {
      const s = useStore.getState().sel;
      if (!(s.kind === 'block' && s.blockId === id)) select({ kind: 'block', frameId: f.id, blockId: id });
    },
    pickIcon: (blockId, index) => setDialog({ kind: 'icon', blockId, index }),
    pickImage: (blockId) => setDialog({ kind: 'image', blockId }),
    pickMedia: () => setDialog({ kind: 'media' }),
    selectedBlock: selBlock,
    focusId,
  };

  const toLocal = (x: number, y: number) => {
    const r = innerRef.current?.getBoundingClientRect();
    return r ? { x: (x - r.left) / k, y: (y - r.top) / k } : { x: 0, y: 0 };
  };

  const insert = (t: BlockType, afterId?: string) => {
    const b = defaultBlock(t);
    update((d) => insertBlock(d, f.id, b, afterId));
    select({ kind: 'block', frameId: f.id, blockId: b.id });
    if (t === 'heading' || t === 'text') setFocusId(`${b.id}:text`);
    if (t === 'image') setDialog({ kind: 'image', blockId: b.id });
    else setDialog(null);
  };

  const addElem = (e: Elem) => {
    update((d) => mapElems(d, f.id, (els) => [...els, e]));
    select({ kind: 'elems', frameId: f.id, ids: [e.id] });
  };

  // Barre d'outils flottante au-dessus du bloc sélectionné.
  const [tb, setTb] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = selBlock ? innerRef.current?.querySelector(`[data-block="${selBlock}"]`) : null;
    const host = ref.current?.getBoundingClientRect();
    const r = el?.getBoundingClientRect();
    const next = r && host ? { x: Math.round(r.left - host.left + r.width / 2), y: Math.round(Math.max(8, r.top - host.top - 48)) } : null;
    setTb((cur) => (cur?.x === next?.x && cur?.y === next?.y ? cur : next));
  });

  const block = f.blocks.find((b) => b.id === selBlock);
  const idx = block ? f.blocks.indexOf(block) : -1;

  return (
    <div className="stage" ref={ref} onPointerDown={() => select({ kind: 'none' })}>
      <div className="stage-frame" style={{ width: box.w * k, height: box.h * k }}>
        <div ref={innerRef} style={{ width: box.w, height: box.h, transform: `scale(${k})`, transformOrigin: '0 0' }}>
          <FrameView
            frame={f}
            theme={theme}
            footer={footer}
            page={page}
            logo={logo}
            edit={edit}
            showInvisible
            elemLayer={
              <ElemLayer
                elems={f.elements}
                c={c}
                theme={theme}
                w={box.w}
                h={box.h}
                k={k}
                toLocal={toLocal}
                selected={selElems}
                onSelect={(ids) => select(ids.length ? { kind: 'elems', frameId: f.id, ids } : { kind: 'none' })}
                onPatch={(patches, key) => update((d) => patchElems(d, f.id, Object.keys(patches), (e) => patches[e.id] ?? {}), { coalesce: key })}
                onText={(id, html) => update((d) => patchElems(d, f.id, [id], () => ({ text: html })), { coalesce: `etext:${id}` })}
              />
            }
          />
        </div>
      </div>

      {block && tb && (
        <div className="block-tb" style={{ left: tb.x, top: tb.y }} onPointerDown={(e) => e.stopPropagation()}>
          <span className="tb-label">
            <Icon name={BLOCK_ICONS[block.type]} size={15} /> {BLOCK_LABELS[block.type]}
          </span>
          <IconBtn icon="ArrowUp" label="Monter" disabled={idx <= 0} onClick={() => update((d) => moveBlock(d, f.id, block.id, -1))} />
          <IconBtn icon="ArrowDown" label="Descendre" disabled={idx >= f.blocks.length - 1} onClick={() => update((d) => moveBlock(d, f.id, block.id, 1))} />
          {(LIST_TYPES as readonly string[]).includes(block.type) && (
            <select className="tb-select" value="" aria-label="Transformer en" onChange={(e) => e.target.value && update((d) => mapBlock(d, f.id, block.id, (b) => convertBlock(b, e.target.value as (typeof LIST_TYPES)[number])))}>
              <option value="">Transformer…</option>
              {LIST_TYPES.filter((t) => t !== block.type).map((t) => (
                <option key={t} value={t}>
                  {BLOCK_LABELS[t]}
                </option>
              ))}
            </select>
          )}
          <IconBtn icon="Copy" label="Dupliquer" onClick={() => update((d) => duplicateBlock(d, f.id, block.id))} />
          <IconBtn icon="Plus" label="Insérer un bloc après" onClick={() => setDialog({ kind: 'insert', afterId: block.id })} />
          <IconBtn icon="Trash2" label="Supprimer" danger onClick={() => update((d) => removeBlock(d, f.id, block.id))} />
        </div>
      )}

      <div className="stage-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button className="tool main" onClick={() => setDialog({ kind: 'insert', afterId: selBlock ?? f.blocks[f.blocks.length - 1]?.id })}>
          <Icon name="Plus" size={18} /> Bloc
        </button>
        <span className="sep" />
        <button className="tool" title="Texte libre" onClick={() => addElem(newElem('text'))}>
          <Icon name="Type" size={18} />
          <span>Texte</span>
        </button>
        <div className="tool-wrap">
          <button className="tool" title="Forme" onClick={() => setShapeMenu((v) => !v)}>
            <Icon name="Shapes" size={18} />
            <span>Forme</span>
          </button>
          {shapeMenu && (
            <div className="pop up">
              {SHAPES.map((s) => (
                <button
                  key={s.v}
                  className="ib"
                  title={s.label}
                  aria-label={s.label}
                  onClick={() => {
                    setShapeMenu(false);
                    addElem(newElem('shape', { shape: s.v, ...(s.v === 'arrow' ? { h: 140 } : {}) }));
                  }}
                >
                  <Icon name={s.icon} size={18} />
                </button>
              ))}
            </div>
          )}
        </div>
        <button className="tool" title="Icône" onClick={() => setDialog({ kind: 'icon-elem' })}>
          <Icon name="Smile" size={18} />
          <span>Icône</span>
        </button>
        <button className="tool" title="Image" onClick={() => setDialog({ kind: 'image-elem' })}>
          <Icon name="Image" size={18} />
          <span>Image</span>
        </button>
        <button className="tool" title="Ligne ou flèche" onClick={() => addElem(newElem('line'))}>
          <Icon name="MoveRight" size={18} />
          <span>Flèche</span>
        </button>
        <button className="tool" title="Note manuscrite" onClick={() => addElem(newElem('text', { font: 'hand', bold: false, fontSize: 48, color: 'accent', text: 'Note !', rot: -4 }))}>
          <Icon name="PenLine" size={18} />
          <span>Note</span>
        </button>
      </div>

      {dialog?.kind === 'insert' && <InsertMenu onClose={() => setDialog(null)} onPick={(t) => insert(t, dialog.afterId)} />}
      {dialog?.kind === 'icon' && (
        <IconPicker
          onClose={() => setDialog(null)}
          onPick={(name) => {
            update((d) => mapBlock(d, f.id, dialog.blockId, (b) => (b.type === 'cards' ? { ...b, items: b.items.map((it, i) => (i === dialog.index ? { ...it, icon: name } : it)) } : b)));
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'icon-elem' && (
        <IconPicker
          onClose={() => setDialog(null)}
          onPick={(name) => {
            addElem(newElem('icon', { icon: name }));
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'image' && (
        <ImageDialog
          idea={ideaOf(f, dialog.blockId)}
          onClose={() => setDialog(null)}
          onPick={(p) => {
            update((d) => mapBlock(d, f.id, dialog.blockId, (b): Block => withImage(b, p)));
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'media' && (
        <ImageDialog
          idea={f.mediaIdea ?? ''}
          ratio={f.layout === 'split' ? 'portrait' : 'landscape'}
          onClose={() => setDialog(null)}
          onPick={(p) => {
            update((d) => mapFrame(d, f.id, (x) => withMedia(x, p)));
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'image-elem' && (
        <ImageDialog
          onClose={() => setDialog(null)}
          onPick={({ src }) => {
            const img = new Image();
            img.onload = () => {
              const w = 460;
              const h = Math.round((w * img.naturalHeight) / Math.max(1, img.naturalWidth));
              addElem(newElem('image', { src, w, h: Math.min(600, h) }));
            };
            img.onerror = () => addElem(newElem('image', { src }));
            img.src = src;
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}

function ideaOf(f: Frame, blockId: string): string {
  const b = f.blocks.find((x) => x.id === blockId);
  return b?.type === 'image' && b.caption && b.caption === b.alt ? b.caption : '';
}
