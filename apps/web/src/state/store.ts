import {
  apply,
  Draft,
  invert,
  newId,
  placeItems,
  readKin,
  sampleTree,
  spotAt,
  type Change,
  type Focus,
  type Id,
  type Item,
  type Kin,
  type Layout,
  type Rec,
  type Recs,
  type Rect,
  type Role,
} from '@hestia/model';
import { create } from 'zustand';
import { bringFiles, sentTree, type Incoming } from '../data/exchange';
import { useFilesFrom } from '../data/files';
import { findHost, HostStorage, type HestiaHost, type HostStatus } from '../data/host';
import { openDevice, openStorage, PageStorage, type Storage, type TreeInfo } from '../data/storage';

export interface Toast {
  id: number;
  text: string;
  undo?: boolean;
  action?: { label: string; run(): void };
}

interface State {
  ready: boolean;
  /** The page sent to the family: looked at, never changed. */
  readonly: boolean;
  /** False when nothing is kept once the page is closed. */
  lasting: boolean;
  /** Inside Alvéa, which keeps the tree. */
  host: HestiaHost | null;
  hostStatus: HostStatus | null;
  trees: TreeInfo[];
  tree: TreeInfo | null;
  recs: Recs;
  kin: Kin;
  undo: Array<{ changes: Change[]; key: string | null }>;
  redo: Change[][];

  /** The page that is open: a person, a union or a child link. */
  open: Id | null;
  /** Picture or PDF shown full screen. */
  viewing: Id | null;
  /** The person the board turns around: last opened, found or added. */
  here: Id | null;
  focus: Focus;
  /** Adding someone: how they relate to `from`. */
  adding: { role: Role; from: Id | null } | null;
  dialog: 'share' | 'welcome' | null;
  /** Bumped to frame the whole board again. */
  frame: number;
  /** That framing shows everything, however small. */
  whole: boolean;
  /** Bumped to bring `here` into view. */
  seek: number;
  toast: Toast | null;
  /** Goes to the new version of the app, when there is one. Not a toast: nothing else may wipe it away. */
  update: (() => void) | null;
  /** Note of the board being written in. */
  writing: Id | null;

  view: 'tree' | 'map';
  /** What the map follows: a journey, or someone's life (`life.` and their id). */
  journey: string | null;
  /** The next touch on the map says where this is. */
  placing: Placing | null;
  /** The window that reads a list of steps is open, with this in it. */
  pasting: string | null;
}

/** A place by its name, or a step of a journey that has none. */
export interface Placing {
  name: string;
  journey?: Id;
  step?: Id;
}

const EMPTY: Recs = new Map();
export const useStore = create<State>(() => ({
  ready: false,
  readonly: false,
  lasting: true,
  host: null,
  hostStatus: null,
  trees: [],
  tree: null,
  recs: EMPTY,
  kin: readKin(EMPTY),
  undo: [],
  redo: [],
  open: null,
  viewing: null,
  here: null,
  focus: 'all',
  adding: null,
  dialog: null,
  frame: 0,
  whole: false,
  seek: 0,
  toast: null,
  update: null,
  writing: null,
  view: 'tree',
  journey: null,
  placing: null,
  pasting: null,
}));
const { getState: get, setState: set } = useStore;

let storage: Storage = new PageStorage();
export const theStorage = () => storage;

/** Where things stand on the board right now. Set by the board, read when an item is put down. */
export const board: { layout: Layout; middle(): { x: number; y: number } } = {
  layout: { people: new Map(), unions: new Map(), bounds: { x: 0, y: 0, w: 0, h: 0 } },
  middle: () => ({ x: 0, y: 0 }),
};

// ---------------------------------------------------------------- other tabs

const host = findHost();
// In Alvéa, its database tells about the other tabs, and the other devices.
const channel = host || typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hestia');
if (channel) {
  channel.onmessage = (e: MessageEvent<{ tree: Id; changes?: Change[] }>) => {
    const { tree } = get();
    if (e.data.changes && e.data.tree === tree?.id) show(apply(get().recs, e.data.changes));
    else if (!e.data.changes) void storage.trees().then((trees) => set({ trees, tree: trees.find((t) => t.id === tree?.id) ?? get().tree }));
  };
}

// ---------------------------------------------------------------- writing

function show(recs: Recs) {
  const { open, viewing, here, journey } = get();
  const kept = (id: Id | null) => (id && recs.has(id) ? id : null);
  set({ recs, kin: readKin(recs), open: kept(open), viewing: kept(viewing), here: kept(here), journey: kept(lifeId(journey) ?? journey) && journey });
}

/** Writes under way. Each starts at once: the database keeps them in order, and closing the page must not leave one waiting. */
const writing = new Set<Promise<unknown>>();
const written = () => Promise.all(writing);
function keep(changes: readonly Change[]) {
  const tree = get().tree;
  if (!tree) return;
  const write = storage
    .write(tree.id, changes)
    .then(() => channel?.postMessage({ tree: tree.id, changes }))
    .catch(() => say('Ce changement n’a pas pu être enregistré sur cet appareil. Faites une sauvegarde depuis le menu.'))
    .finally(() => writing.delete(write));
  writing.add(write);
}

/** Writes one step, that can be undone. Steps with the same `key`, one after the other, count as one. */
export function commit(write: (draft: Draft) => void, key: string | null = null): void {
  if (get().readonly) return;
  const draft = new Draft(get().recs);
  write(draft);
  const changes = draft.changes();
  if (changes.length === 0) return;
  const { undo } = get();
  const last = undo.at(-1);
  if (key && last?.key === key) {
    const merged = new Map(last.changes.map((c) => [c.id, c]));
    for (const c of changes) merged.set(c.id, { ...c, before: merged.has(c.id) ? merged.get(c.id)!.before : c.before });
    set({ undo: [...undo.slice(0, -1), { changes: [...merged.values()], key }], redo: [] });
  } else set({ undo: [...undo.slice(-199), { changes, key }], redo: [] });
  // "Annuler" in an older message would now undo something else.
  if (get().toast?.undo) set({ toast: null });
  show(draft.now());
  keep(changes);
}
/** Changes some fields of a record. */
export function patch<T extends Rec>(id: Id, change: Partial<T>, key: string | null = null) {
  commit((d) => {
    const r = d.get(id);
    if (r && Object.entries(change).some(([k, v]) => JSON.stringify(r[k as keyof Rec]) !== JSON.stringify(v))) d.put({ ...r, ...change } as Rec);
  }, key);
}

/** Writes what the app found by itself (where a place is): nothing to undo. */
export function settle(recs: readonly Rec[]) {
  if (get().readonly || recs.length === 0) return;
  const changes = recs.map((r) => ({ id: r.id, before: get().recs.get(r.id) ?? null, after: r }));
  show(apply(get().recs, changes));
  keep(changes);
}

export function undo() {
  const last = get().undo.at(-1);
  if (!last) return;
  const back = invert(last.changes);
  set({ undo: get().undo.slice(0, -1), redo: [...get().redo, last.changes], toast: null });
  show(apply(get().recs, back));
  keep(back);
}
export function redo() {
  const last = get().redo.at(-1);
  if (!last) return;
  set({ redo: get().redo.slice(0, -1), undo: [...get().undo, { changes: last, key: null }] });
  show(apply(get().recs, last));
  keep(last);
}

let toasts = 0;
export function say(text: string, more: Partial<Toast> = {}) {
  set({ toast: { id: ++toasts, text, ...more } });
}

/** Puts an item on the board, close to a point, and says where it ended up. */
export function putOnBoard(item: Item, box: Rect, key: string | null = null) {
  commit((d) => d.put({ ...item, target: null, spot: spotAt(board.layout, box) }), key);
}
/** Before someone goes, what lies next to them on the board is tied to someone else. */
export function loosen(d: Draft, person: Id) {
  const people = new Map(board.layout.people);
  people.delete(person);
  const boxes = placeItems(get().kin.loose, board.layout);
  for (const i of get().kin.loose) {
    const box = boxes.get(i.id);
    if (i.spot?.near === person && box) d.put({ ...i, spot: spotAt({ ...board.layout, people }, box) });
  }
}

// ---------------------------------------------------------------- moving around

export const openPage = (id: Id | null) => {
  const { kin } = get();
  set({ open: id, ...(kin.person(id) ? { here: id } : {}) });
};
export const seek = (id: Id) => {
  const { focus, view } = get();
  if (view === 'map') closeMap();
  // Someone outside the part being shown: show everything again.
  if (focus !== 'all' && !board.layout.people.has(id)) set({ focus: 'all' });
  set({ here: id, seek: get().seek + 1 });
};
export const setFocus = (focus: Focus, on?: Id) => set({ focus, here: on ?? get().here, open: null, frame: get().frame + 1, whole: false });
export const showAll = () => set({ frame: get().frame + 1, whole: true });

/** The person whose life is followed, when it is not a journey. */
export const lifeId = (journey: string | null): Id | null => (journey?.startsWith('life.') ? journey.slice(5) : null);
/** The map, on the whole family or on one journey. The phone's Back button leaves it. */
export function openMap(journey: string | null = null) {
  if (get().view !== 'map') {
    if ((history.state as { fiche?: boolean } | null)?.fiche) history.replaceState({ map: true }, '');
    else history.pushState({ map: true }, '');
  }
  set({ view: 'map', journey, open: null, placing: null, pasting: null });
}
export function closeMap() {
  set({ view: 'tree', journey: null, placing: null, pasting: null });
  if ((history.state as { map?: boolean } | null)?.map) history.back();
}
export const patchUi = (s: Partial<State>) => set(s);

// ---------------------------------------------------------------- trees

const LAST = 'hestia.tree';
const remember = (id: Id) => {
  if (host) return;
  try {
    localStorage.setItem(LAST, id);
  } catch {
    // Not kept: the first tree opens next time.
  }
};

export async function openTree(tree: TreeInfo) {
  await written();
  const recs = new Map((await storage.load(tree.id)).map((r) => [r.id, r]));
  remember(tree.id);
  document.title = `${tree.title} — Hestia`;
  set({ tree, undo: [], redo: [], open: null, viewing: null, here: null, focus: 'all', adding: null, toast: null, journey: null, placing: null, pasting: null, frame: get().frame + 1, whole: false });
  show(recs);
}

export async function newTree(title: string, recs: readonly Rec[] = []) {
  const tree: TreeInfo = { id: newId(), title, createdAt: new Date().toISOString(), savedAt: null };
  await storage.putTree(tree);
  await storage.write(tree.id, recs.map((r) => ({ id: r.id, before: null, after: r })));
  set({ trees: await storage.trees() });
  channel?.postMessage({ tree: tree.id });
  await openTree(tree);
  void navigator.storage?.persist?.().catch(() => false);
}
export async function editTree(change: Partial<TreeInfo>) {
  const tree = { ...get().tree!, ...change };
  await storage.putTree(tree);
  set({ tree, trees: await storage.trees() });
  document.title = `${tree.title} — Hestia`;
  channel?.postMessage({ tree: tree.id });
}
export async function dropTree(id: Id) {
  await written();
  await storage.dropTree(id);
  const trees = await storage.trees();
  set({ trees });
  channel?.postMessage({ tree: id });
  if (trees[0]) await openTree(trees[0]);
  else await newTree('Ma famille');
}

/** Alvéa, when it is on the same site: it can then read what this device keeps here. */
export const ALVEA: string | null = !host && /\.github\.io$/.test(location.hostname) ? `${location.origin}/Alvea/` : null;
export function goToAlvea() {
  if (ALVEA) location.href = `${ALVEA}?arbre=${get().tree!.id}`;
}

/** Nothing in it yet. Places found for people since removed do not count. */
export const isBare = (recs: Recs) => [...recs.values()].every((r) => r.kind === 'place');

/** An incoming tree takes the place of an empty one, or opens next to the others. */
export async function receive(incoming: Incoming) {
  const { recs, tree } = get();
  if (tree && isBare(recs)) {
    await storage.write(tree.id, incoming.recs.map((r) => ({ id: r.id, before: null, after: r })));
    // In Alvéa a tree may have been named already.
    if (!host || !tree.title) await editTree({ title: incoming.title || tree.title });
    await openTree(get().tree!);
  } else if (host) throw new Error('not empty');
  else await newTree(incoming.title || 'Arbre importé', incoming.recs);
}
export const openSample = () => receive({ title: 'Famille Vautrin (exemple)', recs: sampleTree(), people: 0, missing: 0 });

/** Leaving the page, or the app on a phone: what is being typed is saved first. */
export const saveTyping = () => (document.activeElement as HTMLElement | null)?.blur?.();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', saveTyping);
  window.addEventListener('pagehide', saveTyping);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveTyping());
}

/** The trees made in Hestia itself, on this device, that Alvéa has not taken yet. */
export async function deviceTrees(): Promise<Array<TreeInfo & { people: number }>> {
  try {
    const device = await openDevice();
    const all = await Promise.all((await device.trees()).map(async (t) => ({ ...t, people: (await device.load(t.id)).filter((r) => r.kind === 'person').length })));
    return all.filter((t) => t.people > 0 && !t.alvea);
  } catch {
    return [];
  }
}
/** Brings one of them here, files included. The original stays where it was, marked. */
export async function takeFromDevice(id: Id) {
  const device = await openDevice();
  const info = (await device.trees()).find((t) => t.id === id);
  if (!info) return;
  const recs = await bringFiles(storage, await device.load(id), (key) => device.getFile(key));
  await receive({ title: info.title, recs, people: 0, missing: 0 });
  await written();
  await device.putTree({ ...info, alvea: true });
}

async function startHosted(host: HestiaHost) {
  storage = new HostStorage(host, (changes) => show(apply(get().recs, changes)));
  useFilesFrom(storage);
  const [tree] = await storage.trees();
  set({ host, readonly: host.locked, trees: [tree!] });
  await openTree(tree!);
  host.watchStatus((hostStatus) => set({ hostStatus }));
  (window as { hestiaFlush?: () => void }).hestiaFlush = saveTyping;
  if (host.take && get().recs.size === 0) await takeFromDevice(host.take);
  set({ ready: true });
}

export async function start() {
  if (host) return startHosted(host);
  const sent = sentTree();
  if (sent) {
    storage = new PageStorage(sent.files);
    useFilesFrom(storage);
    const tree: TreeInfo = { id: 'sent', title: sent.data.title, createdAt: sent.data.date, savedAt: null };
    set({ readonly: true, tree, trees: [tree], ready: true });
    show(new Map(sent.data.recs.map((r) => [r.id, r])));
    return;
  }
  storage = await openStorage();
  useFilesFrom(storage);
  let trees = await storage.trees();
  if (trees.length === 0) {
    await storage.putTree({ id: newId(), title: 'Ma famille', createdAt: new Date().toISOString(), savedAt: null });
    trees = await storage.trees();
  }
  let last: string | null = null;
  try {
    last = localStorage.getItem(LAST);
  } catch {
    // Storage refused: open the first one.
  }
  set({ trees, lasting: storage.lasting });
  await openTree(trees.find((t) => t.id === last) ?? trees[0]!);
  set({ ready: true });
  void storage.sweep().catch(() => undefined);
  if (get().tree?.alvea) say('Cet arbre continue dans Alvéa. Ce que vous changez ici n’y va pas.', { action: { label: 'Ouvrir Alvéa', run: goToAlvea } });
}
