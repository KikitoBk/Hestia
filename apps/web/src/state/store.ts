import {
  apply,
  Draft,
  invert,
  isJoined,
  joinTrees,
  newId,
  placeItems,
  putId,
  putOf,
  readKin,
  sampleTree,
  sourcesOf,
  spotAt,
  type Change,
  type Focus,
  type Id,
  type Item,
  type Joined,
  type Kin,
  type Layout,
  type Part,
  type Person,
  type Point,
  type Rec,
  type Recs,
  type Rect,
  type Role,
  type Source,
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

/** The trees seen together, when the open one is a joined tree: `recs` is then worked out from them. */
export interface Together extends Omit<Joined, 'recs'> {
  /** What the joined tree itself holds. */
  own: Recs;
  parts: Part[];
  /** Trees that are no longer there. */
  gone: Source[];
}

interface State {
  ready: boolean;
  /** The page sent to the family, or several trees seen together: looked at, not changed here. */
  readonly: boolean;
  together: Together | null;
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
  dialog: 'share' | 'join' | 'same' | null;
  /** Someone to say who they are in another tree, in that window. */
  matching: Id | null;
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

  view: 'tree' | 'map' | 'research';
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
  together: null,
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
  matching: null,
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
    if (e.data.changes && e.data.tree === tree?.id) show(apply(base(), e.data.changes));
    else if (e.data.changes) void refresh(e.data.tree);
    else if (!e.data.changes) void storage.trees().then((trees) => set({ trees, tree: trees.find((t) => t.id === tree?.id) ?? get().tree }));
  };
}

// ---------------------------------------------------------------- writing

/** The records that are written: a joined tree shows others than its own. */
const base = (): Recs => get().together?.own ?? get().recs;

function show(written: Recs) {
  const { together } = get();
  let recs = written;
  if (together) {
    const { recs: joined, ...rest } = joinTrees(together.parts, written);
    recs = joined;
    set({ together: { ...together, ...rest, own: written } });
  }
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
    .write(tree.id, changes, get().together ? get().kin.people.length : undefined)
    .then(() => channel?.postMessage({ tree: tree.id, changes }))
    .catch(() => say('Ce changement n’a pas pu être enregistré sur cet appareil. Faites une sauvegarde depuis le menu.'))
    .finally(() => writing.delete(write));
  writing.add(write);
}

/** Writes one step, that can be undone. Steps with the same `key`, one after the other, count as one. */
export function commit(write: (draft: Draft) => void, key: string | null = null): void {
  if (!get().readonly) step(write, key);
}
/** The same for what a joined tree holds itself: who is who, and where cards are. */
export function arrange(write: (draft: Draft) => void, key: string | null = null): void {
  if (get().together) step(write, key);
}
/** Whether cards can be moved: also where people cannot be changed. */
export const canArrange = () => !get().readonly || get().together !== null;
/** Puts cards somewhere, or back to their place (null). */
export function putCards(cards: ReadonlyMap<Id, Point | null>, key: string | null = null) {
  const { together } = get();
  if (!together) {
    return commit((d) => {
      for (const [id, shift] of cards) d.put({ ...(d.get(id) as Person), shift });
    }, key);
  }
  arrange((d) => {
    for (const [id, shift] of cards) {
      for (const o of together.from.get(id) ?? []) if (d.get(putId(o.id))) d.drop(putId(o.id));
      if (shift) d.put(putOf(id, shift));
    }
  }, key);
}
function step(write: (draft: Draft) => void, key: string | null): void {
  const draft = new Draft(base());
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
  show(apply(base(), back));
  keep(back);
}
export function redo() {
  const last = get().redo.at(-1);
  if (!last) return;
  set({ redo: get().redo.slice(0, -1), undo: [...get().undo, { changes: last, key: null }] });
  show(apply(base(), last));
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
  if (view !== 'tree') closeMap();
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
    if ((history.state as { fiche?: boolean } | null)?.fiche || get().view === 'research') history.replaceState({ map: true }, '');
    else history.pushState({ map: true }, '');
  }
  set({ view: 'map', journey, open: null, placing: null, pasting: null });
}
/** The archives, read beside the tree. Back leaves them, as it leaves the map. */
export function openResearch() {
  if (get().view !== 'research') {
    if ((history.state as { fiche?: boolean; map?: boolean } | null)?.fiche || get().view === 'map') history.replaceState({ map: true }, '');
    else history.pushState({ map: true }, '');
  }
  set({ view: 'research', journey: null, open: null, viewing: null, placing: null, pasting: null });
}
/** Back to the tree, from the map or the archives. */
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
  if (storage.go && tree.id !== host?.tree.id) return storage.go(tree.id);
  const recs: Recs = new Map((await storage.load(tree.id)).map((r) => [r.id, r]));
  const together = isJoined(recs.values()) ? await gather(recs) : null;
  remember(tree.id);
  document.title = `${tree.title} — Hestia`;
  set({ tree, together, readonly: Boolean(host?.locked) || together !== null, dialog: null, matching: null, undo: [], redo: [], open: null, viewing: null, here: null, focus: 'all', adding: null, toast: null, journey: null, placing: null, pasting: null, frame: get().frame + 1, whole: false });
  show(recs);
  arrive(tree);
}

// --- several trees seen together ---

/** Reads the trees a joined tree shows, as they are now. */
async function gather(own: Recs): Promise<Together> {
  const there = new Map((await storage.trees()).map((t) => [t.id, t]));
  const parts: Part[] = [];
  const gone: Source[] = [];
  for (const s of sourcesOf(own)) {
    const recs = there.has(s.tree) ? await storage.load(s.tree).catch(() => null) : null;
    if (recs) parts.push({ tree: s.tree, title: there.get(s.tree)!.title, recs: new Map(recs.map((r) => [r.id, r])) });
    else gone.push(s);
  }
  storage.follow?.(parts.map((p) => p.tree), (tree) => void refresh(tree));
  return { own, parts, gone, from: new Map(), differences: new Map() };
}
/** One of them changed, in another tab or on another device. */
async function refresh(tree: Id) {
  if (!get().together?.parts.some((p) => p.tree === tree)) return;
  const recs = new Map((await storage.load(tree)).map((r) => [r.id, r]));
  const { together } = get();
  if (!together) return;
  set({ together: { ...together, parts: together.parts.map((p) => (p.tree === tree ? { ...p, recs } : p)) } });
  show(base());
}

const AT = 'hestia.at';
/** What to do once in a tree. Kept aside: in Alvéa each tree opens in a page of its own. */
interface Arrival {
  tree: Id;
  /** Someone's page, and where one came from. */
  open?: Id;
  back?: { tree: TreeInfo; open: Id };
  dialog?: State['dialog'];
  say?: string;
}
function plan(at: Arrival) {
  try {
    sessionStorage.setItem(AT, JSON.stringify(at));
  } catch {
    // Arrives on the tree, and nothing more.
  }
}
/** From a joined tree to the tree where someone is written, on their page. */
export function openIn(tree: Id, id: Id, shownAs: Id) {
  const to = get().trees.find((t) => t.id === tree);
  if (!to) return;
  plan({ tree, open: id, back: { tree: get().tree!, open: shownAs } });
  void openTree(to);
}
function arrive(tree: TreeInfo) {
  let at: Arrival | null = null;
  try {
    at = JSON.parse(sessionStorage.getItem(AT) ?? 'null') as Arrival | null;
    sessionStorage.removeItem(AT);
  } catch {
    // Nowhere in particular.
  }
  if (at?.tree !== tree.id) return;
  if (at.dialog) set({ dialog: at.dialog });
  if (at.say) say(at.say);
  const { back } = at;
  if (!at.open || !back || !get().recs.has(at.open)) return;
  set({ here: get().kin.person(at.open) ? at.open : null, seek: get().seek + 1 });
  openPage(at.open);
  say(`Vous êtes dans « ${tree.title} ».`, { action: { label: `Revenir à « ${back.tree.title} »`, run: () => void openTree(back.tree) } });
}

/** Keeps a tree without going to it. */
export async function addTree(title: string, recs: readonly Rec[], people?: number): Promise<TreeInfo> {
  await written();
  const tree = await storage.create(title, recs, people);
  set({ trees: await storage.trees() });
  channel?.postMessage({ tree: tree.id });
  return tree;
}
export async function newTree(title: string, recs: readonly Rec[] = [], { people, ...then }: Omit<Arrival, 'tree'> & { people?: number } = {}) {
  const tree = await addTree(title, recs, people);
  plan({ tree: tree.id, ...then });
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
  const { recs, tree, together } = get();
  if (tree && !together && isBare(recs)) {
    await storage.write(tree.id, incoming.recs.map((r) => ({ id: r.id, before: null, after: r })));
    // In Alvéa a tree may have been named already.
    if (!host || !tree.title) await editTree({ title: incoming.title || tree.title });
    await openTree(get().tree!);
  } else await newTree(incoming.title || 'Arbre importé', incoming.recs);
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
  storage = new HostStorage(host, (changes) => show(apply(base(), changes)));
  useFilesFrom(storage);
  const trees = await storage.trees();
  const [tree] = trees;
  set({ host, readonly: host.locked, trees });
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
