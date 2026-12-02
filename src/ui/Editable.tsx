import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { sanitize } from '../core/rich';

interface Props {
  value: string;
  onChange?: ((html: string) => void) | undefined;
  /** Texte simple (pas de gras/italique, pas de retour à la ligne). */
  plain?: boolean;
  className?: string;
  style?: CSSProperties;
  placeholder?: string;
  tag?: 'div' | 'span' | 'h1' | 'h2' | 'h3' | 'p';
  onEnter?: (() => void) | undefined;
  onBackspaceEmpty?: (() => void) | undefined;
  onFocus?: (() => void) | undefined;
  dataX?: string;
  autoFocus?: boolean;
}

function toPlain(html: string): string {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.textContent ?? '';
}

/**
 * Texte éditable en place (contentEditable). Sans onChange, rendu statique.
 * Le HTML est nettoyé (b, i, u, mark, br) à chaque frappe.
 */
export function Editable({ value, onChange, plain, className, style, placeholder, tag = 'div', onEnter, onBackspaceEmpty, onFocus, dataX = 'text', autoFocus }: Props) {
  const ref = useRef<HTMLElement>(null);
  const editing = !!onChange;

  useEffect(() => {
    const el = ref.current;
    if (!el || !editing) return;
    // Ne réécrit le contenu que s'il diffère et que l'utilisateur n'est pas en train de taper.
    const current = plain ? el.textContent ?? '' : sanitize(el.innerHTML);
    if (current !== value && document.activeElement !== el) el.innerHTML = plain ? escapeHtml(value) : value;
  }, [value, editing, plain]);

  useEffect(() => {
    if (autoFocus && ref.current) {
      ref.current.focus();
      const sel = window.getSelection();
      sel?.selectAllChildren(ref.current);
      sel?.collapseToEnd();
    }
  }, [autoFocus]);

  const Tag = tag;
  if (!editing) {
    return plain ? (
      <Tag className={className} style={style} data-x={dataX}>
        {value}
      </Tag>
    ) : (
      <Tag className={className} style={style} data-x={dataX} dangerouslySetInnerHTML={{ __html: value }} />
    );
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && (plain || onEnter)) {
      e.preventDefault();
      onEnter?.();
      if (!onEnter) (e.target as HTMLElement).blur();
    }
    if (e.key === 'Backspace' && onBackspaceEmpty && !(e.target as HTMLElement).textContent) {
      e.preventDefault();
      onBackspaceEmpty();
    }
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
    if (!plain && (e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      document.execCommand(e.key.toLowerCase() === 'b' ? 'bold' : e.key.toLowerCase() === 'i' ? 'italic' : 'underline');
      onChange(sanitize((e.target as HTMLElement).innerHTML));
    }
  };

  return (
    <Tag
      ref={ref as never}
      className={`${className ?? ''} editable`}
      style={style}
      data-x={dataX}
      data-placeholder={placeholder}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, plain ? text.replace(/\s*\n\s*/g, ' ') : text);
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        onChange(plain ? el.textContent ?? '' : sanitize(el.innerHTML));
      }}
      onBlur={(e) => {
        const el = e.currentTarget;
        const v = plain ? toPlain(el.innerHTML) : sanitize(el.innerHTML);
        if (v !== value) onChange(v);
      }}
    />
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
