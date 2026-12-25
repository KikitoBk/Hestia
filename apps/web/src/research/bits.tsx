import { leavesOf } from '@hestia/model';
import { BookOpen } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '../state/store';
import { deskUi, openSite, registerName, showTab, turnTo, useDesk, type Tab } from './desk';

/** The page shown; typing another number goes there. */
export function PageBox({ tab }: { tab: Tab }) {
  const [text, setText] = useState<string | null>(null);
  const go = () => {
    const page = Number(text);
    setText(null);
    if (Number.isInteger(page) && page > 0 && page !== tab.page) void turnTo(tab, page);
  };
  return (
    <span className="flex shrink-0 items-center gap-1 px-1 text-[13.5px] whitespace-nowrap text-ink-muted">
      <input aria-label="Page" inputMode="numeric" value={text ?? tab.page ?? ''} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={() => text !== null && go()} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())} className="field field-box !h-8 !w-[52px] !rounded-lg !px-1.5 !py-0 text-center font-semibold text-ink" />
      {tab.pages !== null && <span>/ {tab.pages}</span>}
    </span>
  );
}

export const row = 'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-ink/[0.07]';
/** A register under way, and how far one is in it. */
export function RegisterRow({ id }: { id: string }) {
  const recs = useStore((s) => s.recs);
  const r = recs.get(id);
  if (r?.kind !== 'register') return null;
  const leaves = leavesOf(recs, id);
  const last = leaves.at(-1)?.page ?? null;
  const again = leaves.filter((l) => l.state === 'again').length;
  const open = () => {
    const tab = useDesk.getState().tabs.find((t) => t.register === id);
    if (tab) showTab(tab.id);
    else openSite(leaves.at(-1)?.url || r.url, { register: id, page: last });
    deskUi({ panel: 'register' });
  };
  return (
    <button type="button" onClick={open} className={row}>
      <BookOpen size={17} className="shrink-0 text-amber" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{registerName(r)}</span>
        <span className="block truncate text-[13px] text-ink-faint">
          {leaves.length === 0 ? 'Pas commencé' : `${leaves.length} page${leaves.length > 1 ? 's' : ''} vue${leaves.length > 1 ? 's' : ''}${r.pages ? ` sur ${r.pages}` : ''}`}
          {again > 0 && `, ${again} à revoir`}
        </span>
      </span>
      {r.pages !== null && (
        <span aria-hidden className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-ink/[0.1] max-sm:hidden">
          <span className="block h-full rounded-full bg-amber" style={{ width: `${Math.min(100, (leaves.length / r.pages) * 100)}%` }} />
        </span>
      )}
    </button>
  );
}
