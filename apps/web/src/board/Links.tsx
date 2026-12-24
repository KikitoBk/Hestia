import { papers, routes, type Id, type Kin, type Layout } from '@hestia/model';
import { Paperclip } from 'lucide-react';
import { memo, useMemo } from 'react';
import { shortWhen } from '@hestia/model';
import { linkTitle, unionLine, unionTitle } from '../components/text';
import { openPage } from '../state/store';

/** The lines of one family. Drawn again only when someone in it moves: moving a card in a large tree touches two or three of them. */
const Family = memo(
  function Family({ id, kin, layout, lit }: { id: Id; kin: Kin; layout: Layout; lit: ReadonlySet<Id> | null }) {
    const lines = useMemo(() => routes(kin, layout, id), [kin, layout, id]);
    return lines.map((l, i) => {
      const union = kin.union(l.union);
      const link = l.kind === 'child' ? kin.childrenOf(l.union).find((c) => c.id === l.id) : undefined;
      const on = lit !== null && (l.kind === 'child' ? lit.has(l.id) : lit.has(l.union));
      const cls = `line${l.kind === 'partners' ? ' partners' : ''}${l.kind === 'partners' && union?.end ? ' apart' : ''}${link && link.nature !== 'birth' ? ' second' : ''}${on ? ' kin' : ''}`;
      return (
        <g key={`${l.id}.${i}`}>
          <path className="hit" d={l.d} onClick={() => openPage(l.id)}>
            <title>{link ? linkTitle(kin, link) : union ? unionTitle(kin, union) : ''}</title>
          </path>
          <path className={cls} d={l.d} />
        </g>
      );
    });
  },
  (a, b) => {
    if (a.id !== b.id || a.kin !== b.kin || a.lit !== b.lit || a.layout.unions.get(a.id) !== b.layout.unions.get(b.id)) return false;
    const people = [...(a.kin.union(a.id)?.partners ?? []), ...a.kin.childrenOf(a.id).map((l) => l.child)];
    return people.every((p) => a.layout.people.get(p) === b.layout.people.get(p));
  },
);

/** The lines of the tree, under the cards. Each one opens the page of the link it draws. */
export const Links = memo(function Links({ kin, layout, lit }: { kin: Kin; layout: Layout; /** Families of the person under the pointer. */ lit: ReadonlySet<Id> | null }) {
  return (
    <>
      <svg className="links" width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', zIndex: -1 }} aria-hidden>
        {[...layout.unions.keys()].map((id) => (
          <Family key={id} id={id} kin={kin} layout={layout} lit={lit} />
        ))}
      </svg>
      {[...layout.unions].map(([id, at]) => {
        const union = kin.union(id);
        if (!union) return null;
        const held = papers(kin, id);
        const year = shortWhen(union.start.date);
        const beside = at.under === null && union.partners.length === 2;
        return (
          <button
            key={id}
            type="button"
            title={`${unionTitle(kin, union)}\n${unionLine(union)}`}
            aria-label={`Lien : ${unionTitle(kin, union)}`}
            onClick={() => openPage(id)}
            className="nopan nodrag group absolute flex flex-col items-center"
            style={{ left: at.x, top: at.y, transform: 'translate(-50%, -13px)', pointerEvents: 'all', padding: 5 }}
          >
            <span className={`grid size-4 place-items-center rounded-full border-2 transition-transform group-hover:scale-125 ${union.end ? 'border-[#c08a4a] bg-[#1d140c]' : 'border-[#1d140c] bg-[#ffd590]'}`}>
              {union.type !== 'marriage' && !union.end && <span className="size-1.5 rounded-full bg-[#1d140c]" />}
            </span>
            {(year || held > 0) && beside && (
              <span className="mt-0.5 flex items-center gap-0.5 rounded-md bg-[#160e08]/80 px-1 text-[12.5px] leading-[16px] text-ink-muted">
                {year}
                {held > 0 && <Paperclip size={10} />}
              </span>
            )}
          </button>
        );
      })}
    </>
  );
});
