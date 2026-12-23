import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A drop-down list by its button. Drawn on the page itself, above the panels,
 * and kept inside the window: under the button, or over it when there is more
 * room. Arrows move, Escape gives the keyboard back to the button.
 */
export function Menu({ label, align = 'left', buttonClass, button, width, children }: { label: string; align?: 'left' | 'right' | 'center'; buttonClass: string; button: ReactNode; width: number; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open) return setPlace(null);
    const put = () => {
      const r = trigger.current!.getBoundingClientRect();
      const w = Math.min(width, window.innerWidth - 24);
      const wanted = align === 'right' ? r.right - w : align === 'center' ? (r.left + r.right - w) / 2 : r.left;
      const left = Math.max(12, Math.min(wanted, window.innerWidth - w - 12));
      const below = window.innerHeight - r.bottom;
      setPlace(below > 320 || below > r.top ? { left, width: w, top: r.bottom + 8, maxHeight: below - 20 } : { left, width: w, bottom: window.innerHeight - r.top + 8, maxHeight: r.top - 20 });
    };
    put();
    window.addEventListener('resize', put);
    return () => window.removeEventListener('resize', put);
  }, [open, align, width]);

  const placed = place !== null;
  const items = () => [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
  useEffect(() => {
    if (!placed) return;
    items()[0]?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    // First, and alone: what is behind has its own Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    // The board moves under it: the menu would point at nothing.
    const onWheel = (e: WheelEvent) => !panel.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onWheel, true);
    };
  }, [placed]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Tab') return setOpen(false);
    if (/INPUT|SELECT/.test((e.target as HTMLElement).tagName)) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        className={buttonClass}
      >
        {button}
      </button>
      {open &&
        place &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            className="glass-strong animate-pop fixed z-[70] overflow-y-auto overscroll-contain rounded-[20px] p-2"
            style={place}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

export function MenuGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="pb-1.5">
      <p className="px-2.5 pt-1.5 pb-1 text-[12.5px] font-semibold text-ink-faint">{title}</p>
      {children}
    </div>
  );
}

export function MenuItem({ icon, checked, danger, disabled, onClick, children }: { icon: ReactNode; checked?: boolean; danger?: boolean; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left outline-none transition-colors hover:bg-ink/[0.07] focus-visible:bg-ink/[0.1] disabled:opacity-40 ${danger ? 'text-danger' : ''}`}
    >
      <span className={`grid w-[18px] shrink-0 place-items-center ${danger ? '' : checked ? 'text-amber' : 'text-ink-muted'}`}>{icon}</span>
      <span className="min-w-0 flex-1 truncate font-medium">{children}</span>
    </button>
  );
}
