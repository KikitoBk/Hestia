import { blankRegister, censusOf, fullName, leafAt, markLeaf, newId, placeNames, readTitle, registersOf, saySearch, shortPlace, type Id, type LeafState, type Origins, type Register } from '@hestia/model';
import { create } from 'zustand';
import { hostOf, takeFile, webUrl } from '../data/files';
import { shell } from '../data/shell';
import { commit, openResearch, patch, say, useStore } from '../state/store';
import reader from './reader.js?raw';

/** One site open in front of one's eyes. It stays where it was left: that is the point. */
export interface Tab {
  id: string;
  /** Empty: the first page, where one chooses. */
  url: string;
  title: string;
  loading: boolean;
  back: boolean;
  forward: boolean;
  error: string | null;
  /** The register read in it, once it is followed. */
  register: Id | null;
  /** The page shown, read on the site or typed. */
  page: number | null;
  pages: number | null;
  /** The site can be asked to go to a page. */
  turns: boolean;
  /** The register's name, as its viewer writes it. */
  name: string;
}
export interface Cut {
  /** The picture to cut from, as an address. */
  picture: string;
  origin: Origins;
}

interface Desk {
  tabs: Tab[];
  /** One tab, or two side by side. */
  shown: string[];
  /** The one the panel speaks of. */
  active: string;
  panel: 'register' | 'person';
  /** The panel is there, or folded away to read. */
  side: boolean;
  cutting: Cut | null;
  person: Id | null;
}

const KEY = 'hestia.desk';
const blankTab = (init: Partial<Tab> = {}): Tab => ({ id: newId(), url: '', title: '', loading: false, back: false, forward: false, error: null, register: null, page: null, pages: null, turns: false, name: '', ...init });
function restore(): Pick<Desk, 'tabs' | 'shown' | 'active'> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { tabs: Array<Pick<Tab, 'id' | 'url' | 'title' | 'register' | 'page'>>; shown: string[]; active: string } | null;
    const tabs = (kept?.tabs ?? []).map((t) => blankTab(t));
    const shown = (kept?.shown ?? []).filter((id) => tabs.some((t) => t.id === id)).slice(0, 2);
    if (shown.length) return { tabs, shown, active: shown.includes(kept!.active) ? kept!.active : shown[0]! };
  } catch {
    // Nothing kept, or nothing that can be read.
  }
  const first = blankTab();
  return { tabs: [first], shown: [first.id], active: first.id };
}

export const useDesk = create<Desk>(() => ({ ...restore(), panel: 'register', side: true, cutting: null, person: null }));
const { getState: get, setState: set } = useDesk;
export const deskUi = (s: Partial<Pick<Desk, 'panel' | 'side' | 'cutting' | 'person' | 'active'>>) => set(s);

useDesk.subscribe(({ tabs, shown, active }, was) => {
  if (tabs === was.tabs && shown === was.shown && active === was.active) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ tabs: tabs.map(({ id, url, title, register, page }) => ({ id, url, title, register, page })), shown, active }));
  } catch {
    // The tabs will not be there next time; the registers are in the tree.
  }
});

const recs = () => useStore.getState().recs;
export const tabOf = (id: string) => get().tabs.find((t) => t.id === id);
export const change = (id: string, to: Partial<Tab>) => set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...to } : t)) });
export const registerOf = (tab: Tab | undefined): Register | undefined => {
  const r = tab?.register ? recs().get(tab.register) : undefined;
  return r?.kind === 'register' ? r : undefined;
};
const plainUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/[/#]+$/, '');
/** A register whose address this is. */
const known = (url: string) => registersOf(recs()).find((r) => r.url && plainUrl(r.url) === plainUrl(url));

// ---------------------------------------------------------------- tabs

/** The tabs this session's browser has: the others were kept from last time, and open when looked at. */
const awake = new Set<string>();
function wake(tab: Tab) {
  if (!shell || !tab.url || awake.has(tab.id)) return;
  awake.add(tab.id);
  void shell.open(tab.id, tab.url).catch(() => change(tab.id, { error: 'gone', loading: false }));
}

let listening = false;
/** Once, when the screen first opens. */
export async function listen() {
  if (!shell || listening) return;
  listening = true;
  shell.listen((e) => {
    const tab = tabOf(e.tab);
    if (!tab) return;
    if (e.kind === 'popup') return openSite(e.url, { beside: e.tab });
    const url = e.url && e.url !== 'about:blank' ? e.url : tab.url;
    const moved = plainUrl(url) !== plainUrl(tab.url);
    change(e.tab, { url, title: e.title, loading: e.loading, back: e.back, forward: e.forward, error: e.error, ...(moved && known(url) ? { register: known(url)!.id } : {}) });
  });
  for (const id of await shell.tabs().catch(() => [])) {
    if (tabOf(id)) awake.add(id);
    else void shell.close(id);
  }
  for (const id of get().shown) wake(tabOf(id)!);
}

/** Shows a tab in the half that is being used, or gives it the eye if it is already seen. */
export function showTab(id: string) {
  const { shown, active } = get();
  const next = shown.includes(id) ? shown : shown.map((s) => (s === active ? id : s));
  set({ shown: next, active: id });
  wake(tabOf(id)!);
}
export function newTab(init: Partial<Tab> = {}, after?: string) {
  const tab = blankTab(init);
  const { tabs } = get();
  const at = after ? tabs.findIndex((t) => t.id === after) + 1 : tabs.length;
  set({ tabs: [...tabs.slice(0, at), tab, ...tabs.slice(at)] });
  showTab(tab.id);
  return tab;
}
export function closeTab(id: string) {
  const { tabs, shown, active } = get();
  const at = tabs.findIndex((t) => t.id === id);
  const rest = tabs.filter((t) => t.id !== id);
  void shell?.close(id);
  awake.delete(id);
  if (rest.length === 0) rest.push(blankTab());
  const left = shown.filter((s) => s !== id);
  if (left.length === 0) left.push((rest[at] ?? rest.at(-1)!).id);
  set({ tabs: rest, shown: left, active: left.includes(active) ? active : left[0]! });
  for (const s of left) wake(tabOf(s)!);
}
export function sideBySide() {
  const { tabs, shown, active } = get();
  if (shown.length === 2) return set({ shown: [active] });
  const other = tabs[tabs.findIndex((t) => t.id === active) + 1] ?? tabs.findLast((t) => t.id !== active) ?? blankTab();
  set({ tabs: tabs.includes(other) ? tabs : [...tabs, other], shown: tabs.indexOf(other) !== -1 && tabs.indexOf(other) < tabs.findIndex((t) => t.id === active) ? [other.id, active] : [active, other.id] });
  wake(other);
}

/** Opens an address: in the current tab when it is still a first page, otherwise in its own. */
export function openSite(address: string, { beside, register, page = null }: { beside?: string; register?: Id; page?: number | null } = {}) {
  const url = webUrl(address);
  if (!url) return say('Cette adresse ne mène à aucun site.');
  const init = { url, title: hostOf(url), register: register ?? known(url)?.id ?? null, page, pages: null, turns: false, loading: shell !== null, error: null };
  const { active } = get();
  if (!beside && tabOf(active)?.url === '') {
    change(active, init);
    wake(tabOf(active)!);
  } else newTab(init, beside ?? active);
  // Where there is no browser inside, the site opens in the one that is there.
  if (!shell) window.open(url, '_blank', 'noopener');
}
/** Goes somewhere else in the same tab. */
export function goTo(id: string, address: string) {
  const url = webUrl(address);
  if (!url) return false;
  change(id, { url, loading: shell !== null, error: null, register: known(url)?.id ?? null, page: null, pages: null });
  awake.add(id);
  if (shell) void shell.open(id, url);
  else window.open(url, '_blank', 'noopener');
  return true;
}

// ---------------------------------------------------------------- what is read

interface Read {
  page: number;
  pages: number;
  turns: boolean;
  title: string;
}
const ask = async (id: string, want: number | null = null) => (await shell!.run(id, `${reader.trim().replace(/;$/, '')}(${want})`).catch(() => null)) as Read | null;

/** Looks at the page number the sites in sight show. */
export async function watchPages() {
  if (!shell) return;
  for (const id of get().shown) {
    const tab = tabOf(id);
    if (!tab?.url || tab.loading || !awake.has(id)) continue;
    const read = await ask(id);
    const now = tabOf(id);
    if (!now) continue;
    if (!read) {
      if (now.pages !== null) change(id, { pages: null, page: null, turns: false });
    } else if (read.page !== now.page || read.pages !== now.pages || read.turns !== now.turns || read.title !== now.name) change(id, { page: read.page, pages: read.pages, turns: read.turns, name: read.title });
    const r = registerOf(now);
    if (r && read && r.pages === null) commit((d) => d.put({ ...r, pages: read.pages }), `pages.${r.id}`);
  }
}

/** Goes to a page of the register, as far as its site allows. */
export async function turnTo(tab: Tab, page: number) {
  const leaf = tab.register ? leafAt(recs(), tab.register, page) : undefined;
  if (shell && tab.turns) {
    const field = (await ask(tab.id, page)) as unknown as { type?: string } | null;
    if (field?.type) await shell.type(tab.id, field.type).catch(() => undefined);
    // What is marked next must be the page that is really shown.
    for (let i = 0; i < 8 && tabOf(tab.id)?.page !== page; i++) {
      await new Promise((ok) => setTimeout(ok, 400));
      await watchPages();
    }
    if (tabOf(tab.id) && tabOf(tab.id)!.page !== page) say(`Ce site ne s’est pas laissé tourner d’ici : allez à la page ${page} avec ses boutons.`);
  } else if (leaf?.url && leaf.url !== registerOf(tab)?.url && leaf.url !== tab.url) goToLeaf(tab, leaf.url, page);
  else if (shell && tab.pages !== null) say(`Ce site ne se laisse pas tourner d’ici : allez à la page ${page} avec ses boutons.`);
  else change(tab.id, { page });
}
function goToLeaf(tab: Tab, url: string, page: number) {
  const { register } = tab;
  goTo(tab.id, url);
  change(tab.id, { register, page });
}

/** Without the name of the archives, which every one of their pages ends with. */
const cleanTitle = (title: string) => title.replace(/[\s|:–-]*(?:portail commun\s*:\s*)?archives (?:départementales|de |des |du |d['’]).*$/i, '').trim() || title.trim();
const placesHere = () => [...new Set([...recs().values()].flatMap(placeNames))];
/** Begins to follow the register in a tab. What its title says is filled in. */
export function follow(tab: Tab) {
  const window = cleanTitle(tab.title) || hostOf(tab.url);
  // "Abbaretz - an IV - L 1641" in the page, under a window called "Recensement de population".
  const title = tab.name && !/1[5-9]\d\d/.test(window) ? tab.name : window;
  const read = readTitle(`${title} ${window}`, placesHere());
  // Nothing said: a census, which is what most of them are.
  const register = blankRegister({ ...read, type: read.type === 'other' ? 'census' : read.type, title, url: tab.url, pages: tab.pages });
  commit((d) => d.put(register));
  change(tab.id, { register: register.id });
  deskUi({ panel: 'register', side: true });
}

export function mark(tab: Tab, state: LeafState | null) {
  if (!tab.register || tab.page === null) return;
  const { register, page } = tab;
  commit((d) => markLeaf(d, register, page, state ? { state, url: tab.url } : { state: null }));
}
export function write(tab: Tab, text: string) {
  if (!tab.register || tab.page === null) return;
  const { register, page } = tab;
  const state = leafAt(recs(), register, page)?.state ?? 'again';
  commit((d) => markLeaf(d, register, page, { state, text, url: tab.url }), `leaf.${register}.${page}`);
}

/** Back to where a picture was cut, or someone was found. */
export function openOrigin(origin: Origins) {
  openResearch();
  const open = get().tabs.find((t) => origin.register && t.register === origin.register);
  if (open) {
    showTab(open.id);
    if (origin.page !== null && open.page !== origin.page) void turnTo(open, origin.page);
    return;
  }
  openSite(origin.url, { register: origin.register && recs().has(origin.register) ? origin.register : undefined, page: origin.page });
  if (shell && origin.page !== null) say(`C’est à la page ${origin.page}.`);
}

/** The archives, open on someone and the censuses they should be in. */
export function researchOn(person: Id) {
  deskUi({ person, panel: 'person', side: true });
  openResearch();
}

// ---------------------------------------------------------------- cutting out

export const originOf = (tab: Tab): Origins => {
  const r = registerOf(tab);
  return { register: r?.id ?? null, title: r?.title ?? (tab.name || cleanTitle(tab.title)), page: tab.page, url: tab.url };
};
export async function startCut(tab: Tab) {
  if (!shell) return;
  try {
    const picture = await shell.look(tab.id);
    deskUi({ cutting: { picture, origin: originOf(tab) } });
  } catch {
    say('L’image de la page n’a pas pu être prise. Réessayez une fois la page affichée.');
  }
}
/** A screenshot pasted while reading: the same as a cut. */
export function cutFrom(file: Blob) {
  const { cutting, active } = get();
  if (cutting) URL.revokeObjectURL(cutting.picture);
  const tab = tabOf(active)!;
  deskUi({ cutting: { picture: URL.createObjectURL(file), origin: tab.url ? originOf(tab) : { register: null, title: '', page: null, url: '' } } });
}

/** Keeps a piece of a register in someone's page, and remembers they were found there. */
export async function keepCut(piece: File, person: Id, title: string, origin: Origins) {
  const item = await takeFile(piece);
  const register = origin.register ? recs().get(origin.register) : undefined;
  commit((d) => {
    d.put({ ...item, title, target: person, order: Date.now(), ...(origin.url && { origin }) });
    if (register?.kind !== 'register') return;
    if (origin.page !== null) markLeaf(d, register.id, origin.page, { state: 'found', url: origin.url });
    const year = censusOf(register);
    if (year !== null) saySearch(d, person, year, true, { register: register.id, page: origin.page });
  });
  deskUi({ cutting: null, person });
  say(`Gardé dans la fiche de ${fullName(useStore.getState().kin.person(person))}.`, { undo: true });
}
export const cutTitle = (origin: Origins) => {
  const r = origin.register ? recs().get(origin.register) : undefined;
  const name = r?.kind === 'register' ? registerName(r) : origin.title;
  return [name, origin.page !== null ? `page ${origin.page}` : ''].filter(Boolean).join(', ');
};
/** "Recensement 1896, Niort" when that much is known, otherwise its title. */
export function registerName(r: Register): string {
  if (r.type === 'census' && r.date && r.place) return `Recensement ${r.date}, ${shortPlace(r.place)}`;
  return r.title || hostOf(r.url);
}
export const rename = (r: Register, to: Partial<Register>) => patch<Register>(r.id, to);
