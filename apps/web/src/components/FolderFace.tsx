import { contents, papers, type Item } from '@hestia/model';
import { hostOf, useFileUrl } from '../data/files';
import { useStore } from '../state/store';

/** A folder as an object: its first papers stick out behind the front flap. */
export function FolderFace({ folder, lit = false }: { folder: Item; lit?: boolean }) {
  const kin = useStore((s) => s.kin);
  const inside = contents(kin, folder.id).filter((i) => i.type !== 'folder');
  const n = papers(kin, folder.id);
  // Pictures first: they are what a folder is recognised by.
  const out = [...inside].sort((a, b) => Number(b.type === 'image') - Number(a.type === 'image')).slice(0, 3);
  return (
    <span className={`folder ${lit ? 'is-target' : ''}`} data-folder>
      <span className="folder-back" />
      {out.map((i, k) => (
        <Sheet key={i.id} item={i} at={k} of={out.length} />
      ))}
      <span className="folder-front">
        <span className="font-display line-clamp-2 text-[15.5px] leading-tight font-semibold">{folder.title || 'Dossier'}</span>
        <span className="mt-0.5 text-[12.5px] opacity-75">{n === 0 ? 'Vide' : `${n} élément${n > 1 ? 's' : ''}`}</span>
      </span>
    </span>
  );
}

const TILT = [[0], [-5, 5], [-7, 0, 7]];
function Sheet({ item, at, of }: { item: Item; at: number; of: number }) {
  const url = useFileUrl(item.type === 'image' ? (item.thumb ?? item.blob) : null);
  const text = [item.title || (item.type === 'link' ? hostOf(item.url) : ''), item.text].filter(Boolean).join('\n');
  return (
    <span className="folder-sheet" style={{ left: `${of === 1 ? 25 : of === 2 ? 11 + at * 31 : 7 + at * 21}%`, transform: `rotate(${TILT[of - 1]![at]}deg)` }}>
      {url ? <img src={url} alt="" draggable={false} /> : text}
    </span>
  );
}
