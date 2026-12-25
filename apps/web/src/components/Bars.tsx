import { blankItem, fullName, lifeOnMap, searchPeople, type Focus, type Id } from '@hestia/model';
import { BookOpen, ChevronDown, ChevronLeft, ClipboardPaste, Cloud, CloudAlert, CloudCheck, CloudUpload, Copy, Download, FileDown, FolderInput, FolderPlus, Link2, Map as MapIcon, Maximize, Network, Paperclip, Pencil, Plus, Redo2, Search, Send, StickyNote, Trash2, TreePine, Undo2, UserPlus, UsersRound, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addFiles, addItems, newFolder, newNote, pasteNow } from '../board/add';
import { readIncoming, saveBackup, saveGedcom } from '../data/exchange';
import { canPaste, hostOf, pickFiles, TRIAL } from '../data/files';
import { LinkForm } from '../fiche/Docs';
import type { HostStatus } from '../data/host';
import { ALVEA, closeMap, dropTree, putCards, editTree, goToAlvea, isBare, newTree, openMap, openResearch, openPage, openTree, patchUi, receive, redo, saveTyping, say, seek, setFocus, showAll, theStorage, undo, useStore } from '../state/store';
import { Dialog } from './Dialog';
import { Face } from './Face';
import { Menu, MenuGroup, MenuItem } from './Menu';
import { yearsOf } from './text';

export async function importFile() {
  const [file] = await pickFiles('.ged,.gedcom,.gdz,.zip,.hestia', false);
  if (file) await importThis(file);
}
export async function importThis(file: File) {
  say('Lecture de l’arbre…');
  try {
    const incoming = await readIncoming(theStorage(), file);
    await receive(incoming);
    const n = incoming.people;
    say(`${n} personne${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.${incoming.missing ? ` ${incoming.missing} photo${incoming.missing > 1 ? 's' : ''} ou document${incoming.missing > 1 ? 's' : ''} cité${incoming.missing > 1 ? 's' : ''} dans le fichier n’y ${incoming.missing > 1 ? 'sont' : 'est'} pas : à ajouter à la main, ou à importer dans un .zip avec le .ged.` : ''}`);
  } catch {
    say('Ce fichier n’a pas pu être lu. Il faut un export GEDCOM (.ged), un .zip qui en contient un, ou une sauvegarde Hestia.');
  }
}

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="110 50 292 410" aria-hidden>
      <defs>
        <linearGradient id="hestia-flame" x1="0" y1="0" x2="0.25" y2="1">
          <stop offset="0" stopColor="#ffe2b0" />
          <stop offset="0.5" stopColor="#f59e2b" />
          <stop offset="1" stopColor="#b85a1c" />
        </linearGradient>
      </defs>
      <path d="M262 62c14 74 126 128 126 246 0 82-58 140-132 140s-132-58-132-140c0-64 40-96 62-138 12 26 22 38 40 48 2-58 8-110 36-156z" fill="url(#hestia-flame)" />
      <path d="M256 448V338M256 372l-52-46v-34M256 352l48-44v-34" fill="none" stroke="#1d140c" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const iconButton = 'grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent';

export function TopBar() {
  const { tree, trees, recs, kin, readonly, together, lasting, host, hostStatus, view } = useStore();
  const undos = useStore((s) => s.undo.length);
  const redos = useStore((s) => s.redo.length);
  const [renaming, setRenaming] = useState(false);
  const [dropping, setDropping] = useState(false);
  const empty = isBare(recs);
  // Old maps are white paper: clear glass would not be read over them.
  const glass = view === 'map' ? 'glass-strong' : 'liquid';
  const saved = tree?.savedAt ? `Dernière sauvegarde le ${new Date(tree.savedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'Jamais sauvegardé dans un fichier';

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-4 max-sm:p-2.5">
      <div className={`${glass} pointer-events-auto flex h-12 min-w-0 items-center rounded-full pr-1.5 ${host ? 'pl-1.5' : 'pl-4'}`}>
        {host ? (
          <button
            type="button"
            aria-label="Retour à Alvéa"
            title="Retour à Alvéa"
            onClick={() => {
              saveTyping();
              host.leave();
            }}
            className="flex h-9 shrink-0 items-center gap-1 rounded-full pr-2.5 pl-1.5 text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink"
          >
            <ChevronLeft size={18} />
            <Logo size={17} />
          </button>
        ) : (
          <Logo size={19} />
        )}
        {readonly && !together ? (
          <h1 className="font-display truncate px-3 text-[16px] font-semibold">{tree?.title}</h1>
        ) : (
          <Menu
            label="Menu de l’arbre"
            width={300}
            buttonClass="ml-1.5 flex h-9 min-w-0 items-center gap-1.5 rounded-full px-2.5 hover:bg-ink/[0.08]"
            button={
              <>
                <span className="font-display truncate text-[16px] font-semibold">{tree?.title || 'Arbre sans nom'}</span>
                <ChevronDown size={15} className="shrink-0 text-ink-muted" />
              </>
            }
          >
            {(close) => {
              const go = (f: () => unknown) => () => {
                close();
                void f();
              };
              return (
                <>
                  <MenuGroup title="Arbres">
                    {trees.map((t) => (
                      <MenuItem key={t.id} icon={t.joined ? <UsersRound size={16} /> : <TreePine size={16} />} checked={t.id === tree?.id} onClick={go(() => t.id !== tree?.id && openTree(t))}>
                        {t.title || 'Arbre sans nom'}
                      </MenuItem>
                    ))}
                    <MenuItem icon={<Plus size={16} />} onClick={go(() => newTree('Nouvel arbre').then(() => !host && setRenaming(true)))}>
                      Nouvel arbre
                    </MenuItem>
                    <MenuItem icon={<UsersRound size={16} />} onClick={go(() => patchUi({ dialog: 'join' }))}>
                      Réunir des arbres
                    </MenuItem>
                  </MenuGroup>
                  <MenuGroup title="Cet arbre">
                    <MenuItem icon={<Pencil size={16} />} onClick={go(() => setRenaming(true))}>
                      Renommer
                    </MenuItem>
                    {together && (
                      <MenuItem icon={<UsersRound size={16} />} onClick={go(() => patchUi({ dialog: 'same' }))}>
                        Personnes en commun
                      </MenuItem>
                    )}
                    <MenuItem
                      icon={<Copy size={16} />}
                      disabled={empty}
                      onClick={go(() => {
                        const joined = together !== null;
                        return newTree(`${tree!.title || 'Arbre sans nom'} (${joined ? 'à part' : 'copie'})`, [...recs.values()], { say: joined ? 'Voici un arbre à part, avec tout le monde. Il ne suit plus les autres.' : 'Voici la copie. Ce que vous y changez ne touche pas l’original.' });
                      })}
                    >
                      {together ? 'En faire un arbre à part' : 'Copier l’arbre'}
                    </MenuItem>
                    {kin.people.some((p) => p.shift) && (
                      <MenuItem
                        icon={<Network size={16} />}
                        onClick={go(() => {
                          putCards(new Map(kin.people.flatMap((p) => (p.shift ? [[p.id, null] as const] : []))));
                          say('L’arbre est rangé.', { undo: true });
                        })}
                      >
                        Ranger les cartes déplacées
                      </MenuItem>
                    )}
                    <MenuItem icon={<Send size={16} />} disabled={empty || TRIAL} onClick={go(() => patchUi({ dialog: 'share' }))}>
                      Partager à la famille
                    </MenuItem>
                    <MenuItem
                      icon={<Download size={16} />}
                      disabled={empty || TRIAL}
                      onClick={go(async () => {
                        await saveBackup(theStorage(), tree!.title, recs);
                        await editTree({ savedAt: new Date().toISOString() });
                      })}
                    >
                      Sauvegarder dans un fichier
                    </MenuItem>
                    <MenuItem icon={<FileDown size={16} />} disabled={empty || TRIAL} onClick={go(() => saveGedcom(tree!.title, recs))}>
                      Exporter en GEDCOM
                    </MenuItem>
                    {ALVEA && !together && (
                      <MenuItem icon={<CloudUpload size={16} />} onClick={go(goToAlvea)}>
                        {tree?.alvea ? 'Ouvrir dans Alvéa' : 'Sauvegarder dans Alvéa'}
                      </MenuItem>
                    )}
                    {!host && (
                      <MenuItem icon={<Trash2 size={16} />} danger onClick={go(() => setDropping(true))}>
                        Supprimer
                      </MenuItem>
                    )}
                  </MenuGroup>
                  <MenuItem icon={<FolderInput size={16} />} onClick={go(importFile)}>
                    Importer un arbre
                  </MenuItem>
                  {!empty && <p className="px-2.5 pt-1 pb-1 text-[12.5px] text-ink-faint">{TRIAL ? 'Version d’essai : le partage, la sauvegarde et l’export ne marchent que sur le vrai site. N’y mettez pas votre arbre définitif.' : host ? (hostStatus?.text ?? '') : lasting ? `${saved}. L’arbre reste sur cet appareil.` : 'Rien n’est gardé sur cette page : faites une sauvegarde avant de la fermer.'}</p>}
                </>
              );
            }}
          </Menu>
        )}
      </div>

      <div className={`${glass} pointer-events-auto flex h-12 shrink-0 items-center gap-0.5 rounded-full px-1`}>
        <Finder />
        {host && hostStatus && <HostCloud status={hostStatus} onOpen={() => host.openStatus()} />}
        {(!readonly || together) && (
          <>
            <button type="button" aria-label="Annuler" title="Annuler (Ctrl+Z)" disabled={undos === 0} onClick={undo} className={iconButton}>
              <Undo2 size={17} />
            </button>
            <button type="button" aria-label="Rétablir" title="Rétablir (Ctrl+Maj+Z)" disabled={redos === 0} onClick={redo} className={`${iconButton} max-sm:hidden`}>
              <Redo2 size={17} />
            </button>
          </>
        )}
        <button type="button" aria-label={view === 'map' ? 'Voir tous les lieux' : 'Voir tout l’arbre'} title={view === 'map' ? 'Voir tous les lieux' : 'Voir tout l’arbre'} onClick={showAll} className={`${iconButton} max-sm:hidden`}>
          <Maximize size={17} />
        </button>
        {!empty && (
          <button type="button" onClick={() => (view === 'map' ? closeMap() : openMap())} title={view === 'map' ? 'Revenir à l’arbre' : 'Voir la famille sur la carte'} className="ml-0.5 flex h-10 shrink-0 items-center gap-2 rounded-full bg-ink/[0.07] px-3.5 font-semibold transition-colors hover:bg-ink/[0.13]">
            {view === 'map' ? <Network size={16} /> : <MapIcon size={16} />} {view === 'map' ? 'Arbre' : 'Carte'}
          </button>
        )}
        {!empty && !readonly && view === 'tree' && (
          <button type="button" aria-label="Recherches" onClick={() => openResearch()} title="Lire les archives et suivre les recherches" className="ml-0.5 flex h-10 shrink-0 items-center gap-2 rounded-full bg-ink/[0.07] px-3.5 font-semibold transition-colors hover:bg-ink/[0.13]">
            <BookOpen size={16} /> <span className="max-sm:hidden">Recherches</span>
          </button>
        )}
      </div>

      {renaming && tree && (
        <Dialog title="Nom de l’arbre" onClose={() => setRenaming(false)} width={420}>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const title = String(new FormData(e.currentTarget).get('title')).trim();
              if (title) void editTree({ title });
              setRenaming(false);
            }}
          >
            <input name="title" autoFocus defaultValue={tree.title} onFocus={(e) => e.target.select()} aria-label="Nom de l’arbre" className="field field-box pointer-events-auto flex-1" />
            <button type="submit" className="btn-amber rounded-xl px-4 font-semibold">
              Enregistrer
            </button>
          </form>
        </Dialog>
      )}
      {dropping && tree && (
        <Dialog title={`Supprimer « ${tree.title} » ?`} onClose={() => setDropping(false)} width={440}>
          <p className="text-ink-muted">{together ? 'Seule la réunion est supprimée : les arbres qu’elle montre restent là.' : 'Les personnes, les notes et les documents de cet arbre seront effacés de cet appareil. C’est définitif, sauf si vous avez une sauvegarde.'}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setDropping(false)} className="h-10 rounded-xl px-4 font-medium text-ink-muted hover:text-ink">
              Annuler
            </button>
            <button
              type="button"
              onClick={() => {
                setDropping(false);
                void dropTree(tree.id);
              }}
              className="h-10 rounded-xl bg-danger px-4 font-semibold text-[#2a0a04]"
            >
              Supprimer l’arbre
            </button>
          </div>
        </Dialog>
      )}
    </header>
  );
}


const CLOUDS = { saved: [CloudCheck, 'text-success'], busy: [CloudUpload, ''], device: [Cloud, 'text-ink-faint'], problem: [CloudAlert, 'text-warning'] } as const;
/** Whether the tree is safe on the account, as Alvéa says it. */
function HostCloud({ status, onOpen }: { status: HostStatus; onOpen(): void }) {
  const [Icon, tone] = CLOUDS[status.kind];
  return (
    <button type="button" aria-label={status.text} title={status.text} data-status={status.kind} onClick={onOpen} className={`${iconButton} ${tone}`}>
      <Icon size={18} />
    </button>
  );
}

/** Finds someone and brings them to the middle. */
function Finder() {
  const kin = useStore((s) => s.kin);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const found = searchPeople(kin, text);
  const close = () => {
    setOpen(false);
    setText('');
  };
  const pick = (id: Id) => {
    close();
    if (useStore.getState().view !== 'map') seek(id);
    else if (lifeOnMap(kin, id).length) openMap(`life.${id}`);
    else openPage(id);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  return (
    <>
      <button type="button" aria-label="Chercher quelqu’un" title="Chercher quelqu’un (Ctrl+K)" onClick={() => setOpen(true)} className={iconButton}>
        <Search size={17} />
      </button>
      {open && (
        <div className="fixed inset-0 z-[55] bg-[#0a0603]/45 px-3 pt-[12vh]" onMouseDown={close}>
          <div role="dialog" aria-label="Chercher quelqu’un" onMouseDown={(e) => e.stopPropagation()} className="glass-strong animate-pop mx-auto max-w-[480px] rounded-[20px] p-2">
            <input
              ref={input}
              value={text}
              aria-label="Nom à chercher"
              placeholder="Prénom, nom…"
              onChange={(e) => {
                setText(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') close();
                if (e.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1));
                if (e.key === 'ArrowUp') setAt(Math.max(at - 1, 0));
                if (e.key === 'Enter' && found[at]) pick(found[at].id);
              }}
              className="field !border-transparent !bg-transparent !px-3 !py-2.5 text-[17px]"
            />
            {found.map((p, i) => (
              <button key={p.id} type="button" onClick={() => pick(p.id)} onMouseMove={() => setAt(i)} className={`flex w-full items-center gap-3 rounded-xl p-1.5 pr-3 text-left ${i === at ? 'bg-ink/[0.09]' : ''}`}>
                <Face person={p} size={36} />
                <span className="min-w-0 flex-1 truncate font-medium">{fullName(p)}</span>
                <span className="text-[13px] text-ink-faint">{yearsOf(p)}</span>
              </button>
            ))}
            {text.trim() && found.length === 0 && <p className="px-3 pb-3 text-ink-muted">Personne de ce nom dans l’arbre.</p>}
          </div>
        </div>
      )}
    </>
  );
}

/** What can be added, always at hand. */
export function Tools() {
  const [linking, setLinking] = useState(false);
  return (
    <>
      <div role="toolbar" aria-label="Ajouter au tableau" className="liquid fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-full p-1 max-sm:bottom-3">
        <button type="button" onClick={() => patchUi({ adding: { role: 'alone', from: null } })} className="btn-amber flex h-10 items-center gap-2 rounded-full px-4 font-semibold">
          <UserPlus size={16} /> Personne
        </button>
        <Tool label="Note" title="Écrire une note, ou double-clic sur le tableau" icon={<StickyNote size={16} />} onClick={() => newNote()} />
        <Tool label="Image, PDF" title="Ajouter des fichiers, ou les déposer ici" icon={<Paperclip size={16} />} onClick={() => void pickFiles().then((f) => addFiles(f, null))} />
        <Tool label="Dossier" title="Créer un dossier, pour y ranger des images et des notes" icon={<FolderPlus size={16} />} onClick={() => newFolder(null)} />
        <Tool label="Lien" title="Ajouter un lien" icon={<Link2 size={16} />} onClick={() => setLinking(true)} />
        {canPaste && <Tool label="Coller" title="Coller une capture, un lien ou du texte (Ctrl+V)" icon={<ClipboardPaste size={16} />} onClick={() => void pasteNow(null)} />}
      </div>
      {linking && (
        <Dialog title="Lien sur le tableau" onClose={() => setLinking(false)} width={440}>
          <LinkForm
            onAdd={(url, title) => {
              addItems([blankItem({ type: 'link', url, title })], null);
              setLinking(false);
            }}
          />
        </Dialog>
      )}
    </>
  );
}
function Tool({ label, title, icon, onClick }: { label: string; title: string; icon: ReactNode; onClick(): void }) {
  return (
    <button type="button" title={title} aria-label={label} onClick={onClick} className="flex h-10 items-center gap-2 rounded-full px-3.5 font-medium whitespace-nowrap text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink max-sm:px-2.5">
      {icon} <span className="max-md:hidden">{label}</span>
    </button>
  );
}

const VIEWS: ReadonlyArray<readonly [Focus, string]> = [['near', 'Proches'], ['up', 'Ancêtres'], ['down', 'Descendants']];
/** Says that only a part of the tree is shown, and how to see the rest. */
export function FocusBar() {
  const { focus, here, kin } = useStore();
  const person = kin.person(here);
  if (focus === 'all' || !person) return null;
  return (
    <div className="glass-strong animate-pop fixed top-20 left-1/2 z-10 flex max-w-[calc(100vw-20px)] -translate-x-1/2 items-center gap-1 rounded-full p-1 pl-4 max-sm:top-[68px]">
      <span className="mr-1 truncate font-medium max-sm:hidden">{person.given || fullName(person)}</span>
      {VIEWS.map(([f, label]) => (
        <button key={f} type="button" aria-pressed={f === focus} onClick={() => setFocus(f)} className={`h-8 rounded-full px-3 font-medium ${f === focus ? 'ui-active' : 'text-ink-muted hover:text-ink'}`}>
          {label}
        </button>
      ))}
      <button type="button" aria-label="Voir tout l’arbre" title="Voir tout l’arbre" onClick={() => setFocus('all')} className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.08] hover:text-ink">
        <X size={16} />
      </button>
    </div>
  );
}
