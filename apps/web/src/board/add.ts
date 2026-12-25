import { blankItem, spotAt, type Id, type Item, type Point } from '@hestia/model';
import { hostOf, takeFile, webUrl } from '../data/files';
import { cutFrom } from '../research/desk';
import { board, commit, openPage, patchUi, putOnBoard, say, useStore } from '../state/store';

export const FOLDER = { w: 200, h: 150 };
/** The size something takes on the board when it arrives. */
export function sizeOf(item: Item): { w: number; h: number } {
  if (item.type === 'note') return { w: 230, h: item.text.length > 160 ? 200 : 130 };
  if (item.type === 'folder') return FOLDER;
  if (item.type !== 'image') return { w: 240, h: 72 };
  const k = Math.min(280 / (item.w || 280), 240 / (item.h || 200), 1);
  return { w: Math.max(90, Math.round((item.w || 280) * k)), h: Math.max(60, Math.round((item.h || 200) * k)) };
}

export function newNote(at: Point = board.middle()) {
  const item = blankItem({ type: 'note' });
  const size = sizeOf(item);
  putOnBoard(item, { x: at.x - size.w / 2, y: at.y - 24, ...size }, `new.${item.id}`);
  patchUi({ writing: item.id });
}

/** A new folder opens at once, to be named and filled. */
export function newFolder(target: Id | null) {
  const folder = blankItem({ type: 'folder' });
  addItems([folder], target);
  openPage(folder.id);
}

/** Puts new items in someone's page, or on the board around a point. One step to undo. */
export function addItems(items: Item[], target: Id | null, at: Point = board.middle()) {
  if (items.length === 0) return;
  commit((d) => {
    let x = at.x;
    items.forEach((item, i) => {
      if (target) d.put({ ...item, target, order: Date.now() + i });
      else {
        const size = sizeOf(item);
        if (i === 0) x -= size.w / 2;
        d.put({ ...item, spot: spotAt(board.layout, { x, y: at.y - size.h / 2, ...size }) });
        x += size.w + 16;
      }
    });
    // The first picture of someone becomes their portrait.
    const owner = target ? d.get(target) : undefined;
    const face = items.find((i) => i.type === 'image');
    if (owner?.kind === 'person' && !owner.portrait && face) d.put({ ...owner, portrait: face.id });
  });
}

export async function addFiles(files: File[], target: Id | null, at?: Point): Promise<number> {
  const place = at ?? board.middle();
  const items: Item[] = [];
  for (const f of files) {
    try {
      items.push(await takeFile(f));
    } catch {
      say(`« ${f.name} » n’a pas pu être gardé : il n’y a peut-être plus assez de place sur cet appareil.`);
    }
  }
  addItems(items, target, place);
  return items.length;
}

export function itemFromText(text: string): Item | null {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return null;
  const url = webUrl(clean);
  return url ? blankItem({ type: 'link', url, title: hostOf(url) }) : blankItem({ type: 'note', text: clean });
}

/** Whatever was pasted or dropped: files first (a copied picture also comes with its address), then text. */
export async function addAnything(data: DataTransfer, target: Id | null, at?: Point): Promise<number> {
  const files = [...data.files];
  if (files.length > 0) return addFiles(files, target, at);
  const item = itemFromText(data.getData('text/uri-list').split('\n').find((l) => l && !l.startsWith('#')) || data.getData('text/plain'));
  if (!item) return 0;
  addItems([item], target, at);
  return 1;
}

const into = (target: Id) => (useStore.getState().kin.item(target) ? 'Ajouté à ce dossier.' : 'Ajouté à cette fiche.');

/** Ctrl+V anywhere: into the open page, or onto the board where the pointer is. Text being typed is left alone. */
export function onPaste(e: ClipboardEvent) {
  const s = useStore.getState();
  if (s.readonly || !e.clipboardData || s.adding || s.dialog || s.viewing) return;
  const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea');
  if (typing && e.clipboardData.files.length === 0) return;
  if (s.view === 'research' && !s.open) {
    const picture = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (picture) {
      e.preventDefault();
      cutFrom(picture);
    }
    return;
  }
  if (s.view === 'map' && !s.open) {
    // On a journey, what is pasted is a list of steps.
    const text = e.clipboardData.getData('text/plain');
    if (text.trim() && s.kin.journey(s.journey) && s.pasting === null) {
      e.preventDefault();
      patchUi({ pasting: text });
    }
    return;
  }
  e.preventDefault();
  const target = s.open;
  void addAnything(e.clipboardData, target).then((n) => {
    if (n) say(target ? into(target) : 'Posé sur le tableau.', { undo: true });
  });
}

/** The same from a button, for tablets and phones. */
export async function pasteNow(target: Id | null) {
  try {
    const items: Item[] = [];
    for (const c of await navigator.clipboard.read()) {
      const picture = c.types.find((t) => t.startsWith('image/'));
      if (picture) {
        items.push(await takeFile(new File([await c.getType(picture)], 'image.png', { type: picture })));
        continue;
      }
      const text = c.types.includes('text/plain') ? itemFromText(await (await c.getType('text/plain')).text()) : null;
      if (text) items.push(text);
    }
    if (items.length === 0) return say('Il n’y a rien à coller.');
    addItems(items, target);
    say(target ? into(target) : 'Posé sur le tableau.', { undo: true });
  } catch {
    say('Le navigateur n’a pas donné accès au presse-papiers. Essayez Ctrl+V.');
  }
}
