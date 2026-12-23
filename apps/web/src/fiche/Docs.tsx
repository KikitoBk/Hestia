import { blankItem, spotAt, type Id, type Item, type Person } from '@hestia/model';
import { ClipboardPaste, Ellipsis, ExternalLink, Paperclip, Link2, PanelTopOpen, Pencil, StickyNote, Trash2, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { addAnything, addFiles, addItems, pasteNow } from '../board/add';
import { ItemIcon, openItem, removeItem } from '../board/ItemCard';
import { Prose, TextField } from '../components/Fields';
import { Menu, MenuItem } from '../components/Menu';
import { canPaste, hostOf, pickFiles, sizeText, useFileUrl, webUrl } from '../data/files';
import { board, commit, patch, say, useStore } from '../state/store';
import { Section } from './Fiche';

/** Notes, pictures, links and files about someone, or about a link. */
export function Docs({ target, locked }: { target: Id; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const items = kin.itemsOf(target);
  const [over, setOver] = useState(false);
  const [linking, setLinking] = useState(false);
  const [fresh, setFresh] = useState<Id | null>(null);
  const pictures = items.filter((i) => i.type === 'image');
  const notes = items.filter((i) => i.type === 'note');
  const files = items.filter((i) => i.type !== 'image' && i.type !== 'note');

  return (
    <div
      className={`min-w-0 rounded-[18px] transition-shadow ${over ? 'shadow-[0_0_0_2px_var(--color-amber)]' : ''}`}
      onDragOver={(e) => {
        if (locked) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (locked) return;
        e.preventDefault();
        setOver(false);
        void addAnything(e.dataTransfer, target);
      }}
    >
      <Section title="Notes et documents">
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
            onAdd={(url) => {
              addItems([blankItem({ type: 'link', url, title: hostOf(url) })], target);
              setLinking(false);
            }}
          />
        )}
        {items.length === 0 && (locked ? <p className="text-ink-faint">Rien ici pour l’instant.</p> : <p className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center text-ink-muted">Collez une capture d’écran avec Ctrl+V, ou déposez ici des photos, des actes, des PDF.</p>)}

        {pictures.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
            {pictures.map((i) => (
              <Picture key={i.id} item={i} locked={locked} />
            ))}
          </div>
        )}
        {notes.map((i) => (
          <div key={i.id} className="relative rounded-2xl bg-surface-2 p-2">
            <TextField label="Titre de la note" value={i.title} onSave={(title) => patch<Item>(i.id, { title })} placeholder="Titre" readOnly={locked} className={`font-display !py-1 pr-10 text-[16px] font-semibold ${locked && !i.title ? 'hidden' : ''}`} />
            <Prose label="Texte de la note" value={i.text} autoFocus={fresh === i.id} onSave={(text) => patch<Item>(i.id, { text }, `text.${i.id}`)} placeholder="Écrire…" readOnly={locked} className="!py-1" />
            {!locked && <ItemMenu item={i} />}
          </div>
        ))}
        {files.map((i) => (
          <div key={i.id} className="relative flex items-center gap-3 rounded-2xl bg-surface-2 p-2.5 pr-11">
            <button type="button" aria-label={`Ouvrir ${i.title || 'le document'}`} onClick={() => openItem(i)} className="shrink-0">
              <ItemIcon item={i} />
            </button>
            <div className="min-w-0 flex-1">
              <TextField label="Titre du document" value={i.title} onSave={(title) => patch<Item>(i.id, { title })} placeholder={i.type === 'link' ? hostOf(i.url) : 'Document'} readOnly={locked} className="!py-0.5 font-medium" />
              <button type="button" onClick={() => openItem(i)} className="flex max-w-full items-center gap-1.5 px-2.5 text-[12.5px] text-ink-muted hover:text-amber">
                <span className="truncate">{i.type === 'link' ? hostOf(i.url) : `${i.type === 'pdf' ? 'Ouvrir le PDF' : 'Enregistrer le fichier'}, ${sizeText(i.size)}`}</span>
                {i.type === 'link' && <ExternalLink size={12} className="shrink-0" />}
              </button>
            </div>
            {!locked && <ItemMenu item={i} />}
          </div>
        ))}
      </Section>
    </div>
  );
}

function AddButton({ icon, onClick, children }: { icon: ReactNode; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex h-9 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink">
      <span className="text-amber">{icon}</span>
      {children}
    </button>
  );
}

export function LinkForm({ onAdd }: { onAdd(url: string): void }) {
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const url = webUrl(/^https?:|^www\./i.test(text.trim()) ? text : `https://${text.trim()}`);
        if (url && /\./.test(new URL(url).hostname)) onAdd(url);
        else setWrong(true);
      }}
    >
      <div className="flex gap-2">
        <input autoFocus aria-label="Adresse du lien" value={text} onChange={(e) => (setText(e.target.value), setWrong(false))} placeholder="https://…" inputMode="url" className="field field-box flex-1" />
        <button type="submit" className="btn-amber rounded-xl px-4 font-semibold">
          Ajouter
        </button>
      </div>
      {wrong && <p className="mt-1 px-1 text-[13px] text-warning">Cette adresse n’est pas complète.</p>}
    </form>
  );
}

function Picture({ item, locked }: { item: Item; locked: boolean }) {
  const url = useFileUrl(item.thumb ?? item.blob);
  return (
    <figure className="relative m-0 overflow-hidden rounded-2xl bg-surface-2">
      <button type="button" aria-label={item.title ? `Voir ${item.title}` : 'Voir l’image'} onClick={() => openItem(item)} className="block aspect-[4/3] w-full bg-field">
        {url && <img src={url} alt={item.title} className="h-full w-full object-cover" style={{ objectPosition: '50% 25%' }} />}
      </button>
      {(!locked || item.title) && <TextField label="Légende" value={item.title} onSave={(title) => patch<Item>(item.id, { title })} placeholder="Légende" readOnly={locked} className="!py-1.5 text-[13px]" />}
      {!locked && <ItemMenu item={item} floating />}
    </figure>
  );
}

function ItemMenu({ item, floating = false }: { item: Item; floating?: boolean }) {
  const owner = useStore((s) => s.kin.person(item.target));
  const [url, setUrl] = useState<string | null>(null);
  return (
    <div className="absolute top-2 right-2">
      <Menu label="Actions" align="right" width={250} buttonClass={`grid size-8 place-items-center rounded-lg hover:text-ink ${floating ? 'bg-[#160e08]/75 text-ink' : 'text-ink-faint hover:bg-surface-3'}`} button={<Ellipsis size={16} />}>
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
                      patch<Item>(item.id, { url: good });
                      setUrl(null);
                      close();
                    }}
                    className="field field-box"
                  />
                </div>
              ))}
            <MenuItem
              icon={<PanelTopOpen size={16} />}
              onClick={() => {
                close();
                toBoard(item);
              }}
            >
              Mettre sur le tableau
            </MenuItem>
            <MenuItem
              danger
              icon={<Trash2 size={16} />}
              onClick={() => {
                close();
                removeItem(item);
              }}
            >
              Supprimer
            </MenuItem>
          </>
        )}
      </Menu>
    </div>
  );
}

/** Out of the page and onto the board, next to who it was about. */
function toBoard(item: Item) {
  const { kin } = useStore.getState();
  const link = kin.unions.flatMap((u) => kin.childrenOf(u.id)).find((l) => l.id === item.target);
  const who = kin.person(item.target)?.id ?? kin.union(item.target)?.partners[0] ?? link?.child;
  const at = (who && board.layout.people.get(who)) || board.middle();
  const k = item.type === 'image' && item.w ? Math.min(260 / item.w, 220 / item.h, 1) : 0;
  const size = k ? { w: Math.max(90, item.w * k), h: Math.max(60, item.h * k) } : item.type === 'note' ? { w: 230, h: 150 } : { w: 240, h: 72 };
  commit((d) => {
    d.put({ ...item, target: null, spot: spotAt(board.layout, { x: at.x, y: at.y - size.h - 24, ...size }) });
    const owner = item.target ? d.get(item.target) : undefined;
    if (owner?.kind === 'person' && owner.portrait === item.id) d.put({ ...owner, portrait: null });
  });
  say('Posé sur le tableau, à côté.', { undo: true });
}
