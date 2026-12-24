import type { Person } from '@hestia/model';
import type { Node, NodeProps } from '@xyflow/react';
import { Paperclip, Plus } from 'lucide-react';
import { memo } from 'react';
import { Face } from '../components/Face';
import { Menu } from '../components/Menu';
import { AddItems, FocusItems } from '../components/Relatives';
import { yearsOf } from '../components/text';

export type PersonNode = Node<{ person: Person; papers: number; here: boolean; kin: boolean; target: boolean; locked: boolean; held: boolean }, 'person'>;

export const PersonCard = memo(
  function PersonCard({ data }: NodeProps<PersonNode>) {
    const { person: p, papers, here, kin, target, locked, held } = data;
    const years = yearsOf(p);
    return (
      <div data-person={p.id} className={`person glass-lite relative flex h-full w-full cursor-pointer items-center gap-3 rounded-2xl px-3 ${here ? 'is-here' : ''} ${kin ? 'is-kin' : ''} ${target ? 'is-target' : ''} ${held ? 'is-held' : ''}`}>
        <Face person={p} size={56} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-display truncate text-[17.5px] leading-[1.15] font-semibold">{p.given || (p.surname ? '…' : 'Sans nom')}</p>
          <p className="truncate text-[15px] leading-[1.2]">{p.surname}</p>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-muted">
            <span className="truncate">{years || p.job}</span>
            {papers > 0 && (
              <span className="flex shrink-0 items-center gap-0.5 text-amber" title={`${papers} document${papers > 1 ? 's' : ''}`}>
                <Paperclip size={12} />
                {papers}
              </span>
            )}
          </p>
        </div>
        {!locked && (
          <div className="absolute -right-2 -bottom-3">
            <Menu
              label={`Ajouter à partir de ${p.given || 'cette personne'}`}
              align="center"
              width={230}
              buttonClass="person-add btn-amber nopan nodrag grid size-7 place-items-center rounded-full"
              button={<Plus size={16} strokeWidth={2.6} />}
            >
              {(close) => (
                <>
                  <AddItems from={p.id} close={close} />
                  <FocusItems on={p.id} close={close} />
                </>
              )}
            </Menu>
          </div>
        )}
      </div>
    );
  },
  (a, b) => {
    const [x, y] = [a.data, b.data];
    return x.person === y.person && x.papers === y.papers && x.here === y.here && x.kin === y.kin && x.target === y.target && x.locked === y.locked && x.held === y.held;
  },
);
