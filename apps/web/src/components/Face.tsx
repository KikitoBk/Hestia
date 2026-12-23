import type { Person } from '@hestia/model';
import { useFileUrl } from '../data/files';
import { useStore } from '../state/store';

/** Someone's portrait, or their initials until there is one. */
export function Face({ person, size, large = false }: { person: Person; size: number; large?: boolean }) {
  const portrait = useStore((s) => (person.portrait ? s.recs.get(person.portrait) : undefined));
  const item = portrait?.kind === 'item' ? portrait : undefined;
  const url = useFileUrl(item && (large ? item.blob : (item.thumb ?? item.blob)));
  const initials = [person.given, person.surname].map((s) => [...s.trim()][0] ?? '').join('').toUpperCase();
  return (
    <span className={`face face-${person.sex || 'x'} grid shrink-0 place-items-center overflow-hidden`} style={{ width: size, height: size, borderRadius: size * 0.3 }}>
      {url ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" style={{ objectPosition: '50% 25%' }} /> : <span className="font-display font-semibold" style={{ fontSize: size * 0.36 }}>{initials || '?'}</span>}
    </span>
  );
}
