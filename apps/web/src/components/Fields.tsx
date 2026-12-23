import { formatStay, formatWhen, parseWhen, readStay } from '@hestia/model';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { dateHint } from './text';

/** Text that is written where it is read. Saved when left, or with Enter. */
export function TextField({ label, value, onSave, placeholder, className = '', readOnly, autoFocus, list, style }: { label: string; value: string; onSave(v: string): void; placeholder?: string; className?: string; readOnly?: boolean; autoFocus?: boolean; list?: string[]; style?: CSSProperties }) {
  const [text, setText] = useState(value);
  const id = useId();
  useEffect(() => setText(value), [value]);
  return (
    <>
      <input
        aria-label={label}
        value={text}
        readOnly={readOnly}
        autoFocus={autoFocus}
        placeholder={readOnly ? '' : placeholder}
        list={list ? id : undefined}
        autoComplete="off"
        spellCheck={false}
        style={style}
        className={`field ${className}`}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text.trim() !== value && onSave(text.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            // Gives up what was typed; the window behind stays.
            e.stopPropagation();
            e.nativeEvent.stopImmediatePropagation();
            setText(value);
          }
        }}
      />
      {list && (
        <datalist id={id}>
          {list.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** A date as people say it: "12/03/1892", "vers 1890", "entre 1890 et 1895"… */
export function DateField({ label, value, onSave, className = '', readOnly, stay = false, placeholder = 'Date : 12/03/1892, vers 1890…' }: { /** "du 3 au 12 mai" rather than "entre le 3 et le 12". */ stay?: boolean; label: string; value: string; onSave(v: string): void; className?: string; readOnly?: boolean; placeholder?: string }) {
  return (
    <div className="min-w-0 flex-1">
      <TextField label={label} value={(stay ? formatStay : formatWhen)(value)} onSave={(v) => onSave((stay ? readStay : parseWhen)(v))} placeholder={placeholder} className={className} readOnly={readOnly} />
      {dateHint(value) && <p className="px-2.5 text-[12px] text-warning">{dateHint(value)}</p>}
    </div>
  );
}

/** Grows with its text. Saved as it is written. */
export function Prose({ label, value, onSave, placeholder, className = '', readOnly, autoFocus }: { label: string; value: string; onSave(v: string): void; placeholder?: string; className?: string; readOnly?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);
  const flush = () => {
    clearTimeout(timer.current);
    typing.current = false;
    const l = latest.current;
    if (l.text !== l.value) l.onSave(l.text);
  };
  // Closing the window while writing keeps the last words.
  useEffect(() => () => flush(), []);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      value={text}
      readOnly={readOnly}
      autoFocus={autoFocus}
      rows={1}
      placeholder={readOnly ? '' : placeholder}
      className={`field resize-none leading-relaxed ${className}`}
      onChange={(e) => {
        typing.current = true;
        setText(e.target.value);
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, 600);
      }}
      onBlur={flush}
    />
  );
}
