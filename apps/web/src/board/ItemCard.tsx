import { papers, removeItem as dropItem, type Item, type Rect } from '@hestia/model';
import { NodeResizeControl, type Node, type NodeProps } from '@xyflow/react';
import { ExternalLink, File, FileText, Link2, Trash2 } from 'lucide-react';
import { memo } from 'react';
import { FolderFace } from '../components/FolderFace';
import { Prose } from '../components/Fields';
import { downloadItem, hostOf, sizeText, useFileUrl, webUrl } from '../data/files';
import { commit, openPage, patch, patchUi, say, useStore } from '../state/store';

export type ItemNode = Node<{ item: Item; locked: boolean; target: boolean; onResized(id: string, box: Rect): void }, 'item'>;

export const removeItem = (item: Item) => {
  const held = papers(useStore.getState().kin, item.id);
  commit((d) => dropItem(d, item.id));
  say(item.type === 'note' ? 'Note supprimée.' : item.type === 'folder' ? `Dossier supprimé${held ? ' avec ce qu’il contenait' : ''}.` : 'Document supprimé.', { undo: true });
};
/** Shows a picture or a PDF here, a link in its own tab; any other file is saved, never run. */
export function openItem(item: Item) {
  if (item.type === 'folder') openPage(item.id);
  else if (item.type === 'image' || item.type === 'pdf') patchUi({ viewing: item.id });
  else if (item.type === 'file') void downloadItem(item);
  else if (item.type === 'link') {
    const url = webUrl(item.url);
    if (url) Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer' }).click();
  }
}

/** Something put straight on the board, that belongs to nobody. */
export const ItemCard = memo(function ItemCard({ id, data, dragging }: NodeProps<ItemNode>) {
  const { item, locked, target, onResized } = data;
  const writing = useStore((s) => s.writing === id);
  return (
    <div className={`group/item relative h-full w-full ${dragging ? 'opacity-90' : ''}`} data-item={item.type}>
      {item.type === 'note' ? (
        <div className="note flex h-full w-full flex-col overflow-hidden rounded-2xl p-2">
          <div
            className={`min-h-0 flex-1 overflow-y-auto ${writing ? 'nodrag nopan nowheel cursor-text' : ''}`}
            onDoubleClick={() => !locked && patchUi({ writing: id })}
            onBlur={() => writing && patchUi({ writing: null })}
          >
            {writing ? (
              <>
                <Prose label="Titre de la note" value={item.title} onSave={(title) => patch<Item>(id, { title }, `title.${id}`)} placeholder="Titre" className="font-display !px-1.5 !py-0.5 text-[15.5px] font-semibold" />
                <Prose label="Texte de la note" autoFocus value={item.text} onSave={(text) => patch<Item>(id, { text }, `text.${id}`)} placeholder="Écrire…" className="!px-1.5 !py-0.5" />
              </>
            ) : (
              <div className="px-2 py-1 whitespace-pre-wrap">
                {item.title && <p className="font-display text-[15.5px] font-semibold">{item.title}</p>}
                <p className="leading-relaxed">{item.text || (!item.title && <span className="opacity-60">Note vide. Double-clic pour écrire.</span>)}</p>
              </div>
            )}
          </div>
        </div>
      ) : item.type === 'folder' ? (
        <button type="button" aria-label={`Ouvrir le dossier ${item.title}`} onClick={() => openItem(item)} className="block h-full w-full">
          <FolderFace folder={item} lit={target} />
        </button>
      ) : item.type === 'image' ? (
        <Picture item={item} />
      ) : (
        <button type="button" onClick={() => openItem(item)} className="glass-lite flex h-full w-full items-center gap-3 rounded-2xl px-3.5 text-left">
          <ItemIcon item={item} />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="line-clamp-2 font-medium">{item.title || (item.type === 'link' ? hostOf(item.url) : 'Document')}</span>
            <span className="mt-0.5 block truncate text-[12px] text-ink-faint">{item.type === 'link' ? hostOf(item.url) : sizeText(item.size)}</span>
          </span>
          {item.type === 'link' && <ExternalLink size={14} className="shrink-0 text-ink-faint" />}
        </button>
      )}
      {!locked && !writing && (
        <button
          type="button"
          aria-label="Supprimer"
          title="Supprimer"
          onClick={(e) => {
            e.stopPropagation();
            removeItem(item);
          }}
          className="glass-strong nodrag absolute -top-3 -right-3 grid size-7 place-items-center rounded-full text-ink-muted opacity-0 transition-opacity group-hover/item:opacity-100 hover:text-danger focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Trash2 size={13} />
        </button>
      )}
      {!locked && (item.type === 'note' || item.type === 'image') && (
        <NodeResizeControl
          position="bottom-right"
          minWidth={90}
          minHeight={60}
          keepAspectRatio={item.type === 'image'}
          onResizeEnd={(_, p) => onResized(id, { x: p.x, y: p.y, w: p.width, h: p.height })}
          style={{ background: 'transparent', border: 'none' }}
        >
          <span className="absolute -right-0.5 -bottom-0.5 size-4 rounded-br-2xl border-r-2 border-b-2 border-amber opacity-0 group-hover/item:opacity-80 [@media(hover:none)]:opacity-60" />
        </NodeResizeControl>
      )}
    </div>
  );
});

function Picture({ item }: { item: Item }) {
  const small = useFileUrl(item.thumb ?? item.blob);
  // Enlarged past the small copy: the original is worth loading.
  const full = useFileUrl((item.spot?.w ?? 0) > 420 ? item.blob : null);
  const url = full ?? small;
  return (
    <button type="button" aria-label={item.title || 'Voir l’image'} onClick={() => openItem(item)} className="block h-full w-full overflow-hidden rounded-2xl border border-line-strong bg-field shadow-[0_14px_28px_-16px_rgb(0_0_0/0.9)]">
      {url && <img src={url} alt={item.title} draggable={false} className="h-full w-full object-cover" />}
    </button>
  );
}

export function ItemIcon({ item }: { item: Item }) {
  const Icon = item.type === 'pdf' ? FileText : item.type === 'link' ? Link2 : File;
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-soft text-amber">
      <Icon size={19} />
    </span>
  );
}
