import { blankItem, canMove, contents, moveItem, outermost, spotAt, type Id, type Item, type Kin, type Person } from '@hestia/model';
import { ClipboardPaste, CornerLeftUp, Ellipsis, ExternalLink, Folder, FolderPlus, GripVertical, Paperclip, Link2, PanelTopOpen, Pencil, StickyNote, Trash2, UserRound } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { addAnything, addFiles, addItems, newFolder, pasteNow, sizeOf } from '../board/add';
import { ItemIcon, openItem, removeItem } from '../board/ItemCard';
import { FolderFace } from '../components/FolderFace';
import { Prose, TextField } from '../components/Fields';
import { Menu, MenuGroup, MenuItem } from '../components/Menu';
import { canPaste, hostOf, pickFiles, sizeText, useFileUrl, webUrl } from '../data/files';
import { board, commit, openPage, patch, say, useStore } from '../state/store';
import { Section } from './Fiche';

/** Something of this page being dragged, as opposed to a file from the computer. */
const MOVING = 'application/x-hestia-item';
const drag = (item: Item, locked: boolean) => ({
  draggable: !locked,
  onDragStart: (e: DragEvent) => {
    // Its picture or text would otherwise arrive as a new item.
    e.dataTransfer.clearData();
    e.dataTransfer.setData(MOVING, item.id);
    e.dataTransfer.effectAllowed = 'move';
  },
});

/** Notes, pictures, links, files and folders of a page: someone's, a link's, or a folder's own. */
export function Docs({ target, locked }: { target: Id; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const items = kin.itemsOf(target);
  const [over, setOver] = useState(false);
  const [linking, setLinking] = useState(false);
  const [fresh, setFresh] = useState<Id | null>(null);
  const pictures = items.filter((i) => i.type === 'image');
  const notes = items.filter((i) => i.type === 'note');
  const folders = items.filter((i) => i.type === 'folder');
  const files = items.filter((i) => !['image', 'note', 'folder'].includes(i.type));
  const inFolder = kin.item(target) !== undefined;

  return (
    <div
      className={`min-w-0 rounded-[18px] transition-shadow ${over ? 'shadow-[0_0_0_2px_var(--color-amber)]' : ''}`}
      onDragOver={(e) => {
        if (locked || e.dataTransfer.types.includes(MOVING)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (locked) return;
        e.preventDefault();
        setOver(false);
        if (!e.dataTransfer.types.includes(MOVING)) void addAnything(e.dataTransfer, target);
      }}
    >
      <Section title={inFolder ? 'Dans ce dossier' : 'Notes et documents'}>
        {!locked && (
          <div className="flex flex-wrap gap-1.5">
            <AddButton
              icon={<StickyNote size={15} />}
              onClick={() => {
                const note = blankItem({ type: 'note' });
                addItems([note], target);
                setFresh(note.id);
              }}
            >
              Note
            </AddButton>
            <AddButton icon={<Paperclip size={15} />} onClick={() => void pickFiles().then((f) => addFiles(f, target))}>
              Image, PDF…
            </AddButton>
            <AddButton icon={<FolderPlus size={15} />} onClick={() => newFolder(target)}>
              Dossier
            </AddButton>
            <AddButton icon={<Link2 size={15} />} onClick={() => setLinking(!linking)}>
              Lien
            </AddButton>
            {canPaste && (
              <AddButton icon={<ClipboardPaste size={15} />} onClick={() => void pasteNow(target)}>
                Coller
              </AddButton>
            )}
          </div>
        )}
        {linking && (
          <LinkForm
            onAdd={(url, title) => {
              addItems([blankItem({ type: 'link', url, title })], target);
              setLinking(false);
            }}
          />
        )}
        {items.length === 0 && (locked ? <p className="text-ink-faint">Rien ici pour l’instant.</p> : <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-ink-muted">Collez une capture d’écran avec Ctrl+V, ou déposez ici des photos, des actes, des PDF.</p>)}

        {folders.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {folders.map((i) => (
              <FolderTile key={i.id} folder={i} locked={locked} />
            ))}
          </div>
        )}
        {pictures.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
            {pictures.map((i) => (
              <Picture key={i.id} item={i} locked={locked} />
            ))}
          </div>
        )}
        {notes.map((i) => (
          <div key={i.id} className="group/note relative rounded-2xl bg-surface-2 p-2">
            <TextField label="Titre de la note" value={i.title} onSave={(title) => patch<Item>(i.id, { title })} placeholder="Titre" readOnly={locked} className={`font-display !py-1 pr-18 text-[16px] font-semibold ${locked && !i.title ? 'hidden' : ''}`} />
            <Prose label="Texte de la note" value={i.text} autoFocus={fresh === i.id} onSave={(text) => patch<Item>(i.id, { text }, `text.${i.id}`)} placeholder="Écrire…" readOnly={locked} className="!py-1" />
            {!locked && (
              <span {...drag(i, locked)} title="Glisser dans un dossier" className="absolute top-2 right-11 grid size-8 cursor-grab place-items-center text-ink-faint opacity-0 transition-opacity group-hover/note:opacity-100 [@media(hover:none)]:hidden">
                <GripVertical size={16} />
              </span>
            )}
            {!locked && <ItemMenu item={i} />}
          </div>
        ))}
        {files.map((i) => (
          <FileRow key={i.id} item={i} locked={locked} />
        ))}
      </Section>
    </div>
  );
}

/** A link, a PDF or another file: its name is written in place, or from the pencil. */
function FileRow({ item: i, locked }: { item: Item; locked: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const link = i.type === 'link';
  return (
    <div className={`relative flex items-center gap-3 rounded-2xl bg-surface-2 p-2.5 ${locked ? '' : 'pr-20'}`}>
      <button type="button" aria-label={`Ouvrir ${i.title || (link ? hostOf(i.url) : 'le document')}`} onClick={() => openItem(i)} {...drag(i, locked)} className="shrink-0">
        <ItemIcon item={i} />
      </button>
      <div ref={row} className="min-w-0 flex-1">
        <TextField label={link ? 'Nom du lien' : 'Titre du document'} value={i.title || (locked && link ? hostOf(i.url) : '')} onSave={(title) => patch<Item>(i.id, { title })} placeholder={link ? hostOf(i.url) : 'Document'} readOnly={locked} className="!py-0.5 font-medium" />
        <button type="button" onClick={() => openItem(i)} className="flex max-w-full items-center gap-1.5 px-2.5 text-[12.5px] text-ink-muted hover:text-amber">
          <span className="truncate">{link ? hostOf(i.url) : `${i.type === 'pdf' ? 'Ouvrir le PDF' : 'Enregistrer le fichier'}, ${sizeText(i.size)}`}</span>
          {link && <ExternalLink size={12} className="shrink-0" />}
        </button>
      </div>
      {!locked && (
        <button
          type="button"
          aria-label={`Renommer ${i.title || (link ? hostOf(i.url) : 'le document')}`}
          title="Renommer"
          onClick={() => {
            const field = row.current?.querySelector('input');
            field?.focus();
            field?.select();
          }}
          className="absolute top-2 right-11 grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-3 hover:text-ink"
        >
          <Pencil size={15} />
        </button>
      )}
      {!locked && <ItemMenu item={i} />}
    </div>
  );
}

function FolderTile({ folder, locked }: { folder: Item; locked: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className="relative"
      onDragOver={(e) => {
        if (locked) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (locked) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const id = e.dataTransfer.getData(MOVING);
        if (id) putIn(id, folder.id);
        else void addAnything(e.dataTransfer, folder.id);
      }}
    >
      <button type="button" aria-label={`Ouvrir le dossier ${folder.title}`} onClick={() => openItem(folder)} {...drag(folder, locked)} className="block h-[126px] w-full">
        <FolderFace folder={folder} lit={over} />
      </button>
      {!locked && <ItemMenu item={folder} low />}
    </div>
  );
}

function putIn(id: Id, target: Id) {
  const { kin } = useStore.getState();
  if (!canMove(kin, id, target)) return;
  commit((d) => moveItem(d, id, target));
  const folder = kin.item(target);
  say(folder ? `Rangé dans ${folder.title ? `« ${folder.title} »` : 'le dossier'}.` : 'Sorti du dossier.', { undo: true });
}

function AddButton({ icon, onClick, children }: { icon: ReactNode; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex h-9 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink">
      <span className="text-amber">{icon}</span>
      {children}
    </button>
  );
}

/** An address, and the name to show for it: the site's when none is given. */
export function LinkForm({ onAdd }: { onAdd(url: string, title: string): void }) {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const url = webUrl(/^https?:|^www\./i.test(text.trim()) ? text : `https://${text.trim()}`);
        if (url && /\./.test(new URL(url).hostname)) onAdd(url, name.trim() || hostOf(url));
        else setWrong(true);
      }}
    >
      <div className="flex flex-col gap-2">
        <input autoFocus aria-label="Adresse du lien" value={text} onChange={(e) => (setText(e.target.value), setWrong(false))} placeholder="https://…" inputMode="url" className="field field-box" />
        <div className="flex gap-2">
          <input aria-label="Nom du lien" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom à afficher (facultatif)" autoComplete="off" className="field field-box min-w-0 flex-1" />
          <button type="submit" className="btn-amber rounded-xl px-4 font-semibold">
            Ajouter
          </button>
        </div>
      </div>
      {wrong && <p className="mt-1 px-1 text-[13px] text-warning">Cette adresse n’est pas complète.</p>}
    </form>
  );
}

function Picture({ item, locked }: { item: Item; locked: boolean }) {
  const url = useFileUrl(item.thumb ?? item.blob);
  return (
    <figure className="relative m-0 overflow-hidden rounded-2xl bg-surface-2">
      <button type="button" aria-label={item.title ? `Voir ${item.title}` : 'Voir l’image'} onClick={() => openItem(item)} {...drag(item, locked)} className="block aspect-[4/3] w-full bg-field">
        {url && <img src={url} alt={item.title} className="h-full w-full object-cover" style={{ objectPosition: '50% 25%' }} />}
      </button>
      {(!locked || item.title) && <TextField label="Légende" value={item.title} onSave={(title) => patch<Item>(item.id, { title })} placeholder="Légende" readOnly={locked} className="!py-1.5 text-[13px]" />}
      {!locked && <ItemMenu item={item} floating />}
    </figure>
  );
}

function ItemMenu({ item, floating = false, low = false }: { item: Item; floating?: boolean; /** On the front of a folder. */ low?: boolean }) {
  // A picture in one of someone's folders can be their portrait too.
  const owner = useStore((s) => s.kin.person(outermost(s.kin, item).target));
  const [url, setUrl] = useState<string | null>(null);
  return (
    <div className={`absolute right-2 ${low ? 'bottom-2' : 'top-2'}`}>
      <Menu label="Actions" align="right" width={250} buttonClass={`grid size-8 place-items-center rounded-lg hover:text-ink ${floating ? 'bg-[#160e08]/75 text-ink' : low ? 'text-[#fff3df] hover:bg-black/20' : 'text-ink-faint hover:bg-surface-3'}`} button={<Ellipsis size={16} />}>
        {(close) => (
          <>
            {item.type === 'image' && owner && (
              <MenuItem
                icon={<UserRound size={16} />}
                checked={owner.portrait === item.id}
                onClick={() => {
                  close();
                  patch<Person>(owner.id, { portrait: owner.portrait === item.id ? null : item.id });
                }}
              >
                {owner.portrait === item.id ? 'Ne plus utiliser en portrait' : 'Utiliser comme portrait'}
              </MenuItem>
            )}
            {item.type === 'link' &&
              (url === null ? (
                <MenuItem icon={<Pencil size={16} />} onClick={() => setUrl(item.url)}>
                  Modifier l’adresse
                </MenuItem>
              ) : (
                <div className="p-1.5">
                  <input
                    autoFocus
                    aria-label="Adresse du lien"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => {
                      const good = webUrl(url);
                      if (e.key !== 'Enter' || !good) return;
                      // A name that was only the old site's would now be wrong.
                      patch<Item>(item.id, { url: good, ...(item.title === hostOf(item.url) ? { title: hostOf(good) } : {}) });
                      setUrl(null);
                      close();
                    }}
                    className="field field-box"
                  />
                </div>
              ))}
            <ItemActions item={item} close={close} />
          </>
        )}
      </Menu>
    </div>
  );
}

/** Folders this item could go into: those of the same page. */
function foldersFor(kin: Kin, item: Item): Item[] {
  const top = outermost(kin, item);
  const all = top.target ? contents(kin, top.target) : [top, ...contents(kin, top.id)];
  return all.filter((i) => i.type === 'folder' && canMove(kin, item.id, i.id));
}

/** Where an item can go, and out. */
export function ItemActions({ item, close }: { item: Item; close(): void }) {
  const kin = useStore((s) => s.kin);
  const folder = kin.item(item.target);
  const go = (f: () => void) => () => {
    close();
    f();
  };
  return (
    <>
      {item.target !== null && (
        <MenuGroup title="Ranger dans">
          {foldersFor(kin, item).map((f) => (
            <MenuItem key={f.id} icon={<Folder size={16} />} onClick={go(() => putIn(item.id, f.id))}>
              {f.title || 'Dossier'}
            </MenuItem>
          ))}
          <MenuItem
            icon={<FolderPlus size={16} />}
            onClick={go(() => {
              const made = blankItem({ type: 'folder', target: item.target });
              commit((d) => {
                d.put(made);
                moveItem(d, item.id, made.id);
              });
              openPage(made.id);
            })}
          >
            Un nouveau dossier
          </MenuItem>
        </MenuGroup>
      )}
      {folder?.target && (
        <MenuItem icon={<CornerLeftUp size={16} />} onClick={go(() => putIn(item.id, folder.target!))}>
          Sortir du dossier
        </MenuItem>
      )}
      {item.target !== null && (
        <MenuItem icon={<PanelTopOpen size={16} />} onClick={go(() => toBoard(item))}>
          Mettre sur le tableau
        </MenuItem>
      )}
      <MenuItem danger icon={<Trash2 size={16} />} onClick={go(() => removeItem(item))}>
        Supprimer{item.type === 'folder' ? ' le dossier' : ''}
      </MenuItem>
    </>
  );
}

/** Out of the page and onto the board, next to who it was about, or by the folder it was in. */
function toBoard(item: Item) {
  const { kin } = useStore.getState();
  const top = outermost(kin, item);
  const link = kin.unions.flatMap((u) => kin.childrenOf(u.id)).find((l) => l.id === top.target);
  const who = top.spot?.near ?? kin.person(top.target)?.id ?? kin.union(top.target)?.partners[0] ?? link?.child ?? kin.journey(top.target)?.person;
  const at = (who && board.layout.people.get(who)) || (top.spot ? { x: 0, y: 0 } : board.middle());
  const size = sizeOf(item);
  const box = top.spot ? { x: at.x + top.spot.x + top.spot.w + 20, y: at.y + top.spot.y, ...size } : { x: at.x, y: at.y - size.h - 24, ...size };
  commit((d) => moveItem(d, item.id, null, spotAt(board.layout, box)));
  say('Posé sur le tableau, à côté.', { undo: true });
}
