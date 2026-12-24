import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** A window over the app: one title, one way out, Escape and a click beside. Out of whatever opened it: a bar lets clicks through and sits under others. */
export function Dialog({ title, onClose, busy = false, width = 520, children }: { title: string; onClose(): void; busy?: boolean; width?: number; children: ReactNode }) {
  useEffect(() => {
    if (busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the window on top closes.
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);
  return createPortal(
    <div className="scrim fixed inset-0 z-50 grid place-items-start justify-center overflow-y-auto px-3 py-[8vh]" style={{ gridTemplateColumns: `minmax(0, ${width}px)` }} onMouseDown={() => !busy && onClose()}>
      <section role="dialog" aria-modal aria-label={title} onMouseDown={(e) => e.stopPropagation()} className="glass-strong animate-pop w-full rounded-[22px] p-6 max-sm:p-5">
        <header className="mb-4 flex items-start justify-between gap-4">
          <h2 className="font-display min-w-0 text-[25px] leading-tight font-bold">{title}</h2>
          {!busy && (
            <button type="button" onClick={onClose} aria-label="Fermer" className="-mt-0.5 -mr-1.5 rounded-full p-2 text-ink-muted hover:bg-ink/[0.07]">
              <X size={18} />
            </button>
          )}
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export const mainButton = 'btn-amber inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 font-semibold disabled:opacity-50';
export const quietButton = 'inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink';

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange(v: T): void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl border border-line bg-field p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`h-8 min-w-0 flex-1 truncate rounded-lg px-2.5 font-medium transition-colors ${v === value ? 'ui-active' : 'text-ink-muted hover:text-ink'}`}>
          {text}
        </button>
      ))}
    </div>
  );
}
