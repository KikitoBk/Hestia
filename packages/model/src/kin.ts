import { placeId } from './places';
import type { ChildLink, Id, Item, Journey, Person, Place, Rec, Recs, Union } from './types';
import { whenKey } from './when';

/** The tree read from every side, built once per version of the records. */
export interface Kin {
  people: Person[];
  unions: Union[];
  person(id: Id | null | undefined): Person | undefined;
  union(id: Id | null | undefined): Union | undefined;
  item(id: Id | null | undefined): Item | undefined;
  /** Links to the unions a person was born or adopted in, by birth first. */
  origins(person: Id): ChildLink[];
  /** The unions a person is a partner of, oldest first. */
  unionsOf(person: Id): Union[];
  /** Links to a union's children, eldest first. */
  childrenOf(union: Id): ChildLink[];
  parents(person: Id): Id[];
  siblings(person: Id): Id[];
  children(person: Id): Id[];
  /** Items right in a page or a folder, in their order. */
  itemsOf(target: Id): Item[];
  /** Items that sit on the board. */
  loose: Item[];
  journey(id: Id | null | undefined): Journey | undefined;
  journeys: Journey[];
  journeysOf(person: Id): Journey[];
  /** Where a place is, by the name it is written with. */
  place(name: string): Place | undefined;
}

const NONE: never[] = [];
const push = <T>(map: Map<Id, T[]>, key: Id, value: T) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export function readKin(recs: Recs): Kin {
  const people: Person[] = [];
  const unions: Union[] = [];
  const loose: Item[] = [];
  const origins = new Map<Id, ChildLink[]>();
  const unionsOf = new Map<Id, Union[]>();
  const childrenOf = new Map<Id, ChildLink[]>();
  const items = new Map<Id, Item[]>();
  const journeys: Journey[] = [];
  const get = <K extends Rec['kind']>(kind: K, id: Id | null | undefined) => {
    const r = id ? recs.get(id) : undefined;
    return r?.kind === kind ? (r as Extract<Rec, { kind: K }>) : undefined;
  };

  for (const r of recs.values()) {
    if (r.kind === 'person') people.push(r);
    else if (r.kind === 'union') {
      unions.push(r);
      for (const p of r.partners) if (get('person', p)) push(unionsOf, p, r);
    } else if (r.kind === 'child') {
      if (get('union', r.union) && get('person', r.child)) {
        push(origins, r.child, r);
        push(childrenOf, r.union, r);
      }
    } else if (r.kind === 'journey') {
      if (get('person', r.person)) journeys.push(r);
    } else if (r.kind === 'item') {
      if (r.target) push(items, r.target, r);
      else loose.push(r);
    }
    // Anything else was written by a newer Hestia: kept, not shown.
  }
  // The same tree is always drawn the same way, in whatever order it was read.
  const byId = (a: { id: Id }, b: { id: Id }) => (a.id < b.id ? -1 : 1);
  people.sort(byId);
  unions.sort(byId);
  for (const list of [...childrenOf.values(), ...origins.values(), ...unionsOf.values()]) list.sort(byId);
  const born = (id: Id) => whenKey(get('person', id)?.birth.date ?? '');
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const list of childrenOf.values()) list.sort((a, b) => compare(born(a.child), born(b.child)));
  for (const list of unionsOf.values()) list.sort((a, b) => compare(whenKey(a.start.date), whenKey(b.start.date)));
  for (const list of origins.values()) list.sort((a, b) => Number(a.nature !== 'birth') - Number(b.nature !== 'birth'));
  for (const list of [...items.values(), journeys]) list.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));

  const kin: Kin = {
    people,
    unions,
    loose,
    person: (id) => get('person', id),
    union: (id) => get('union', id),
    item: (id) => get('item', id),
    origins: (id) => origins.get(id) ?? NONE,
    unionsOf: (id) => unionsOf.get(id) ?? NONE,
    childrenOf: (id) => childrenOf.get(id) ?? NONE,
    itemsOf: (id) => items.get(id) ?? NONE,
    journeys,
    journey: (id) => get('journey', id),
    journeysOf: (id) => journeys.filter((j) => j.person === id),
    place: (name) => get('place', placeId(name)),
    parents: (id) => [...new Set(kin.origins(id).flatMap((l) => kin.union(l.union)!.partners.filter((p) => kin.person(p))))],
    siblings: (id) => [...new Set(kin.origins(id).flatMap((l) => kin.childrenOf(l.union).map((c) => c.child)))].filter((c) => c !== id),
    children: (id) => [...new Set(kin.unionsOf(id).flatMap((u) => kin.childrenOf(u.id).map((c) => c.child)))],
  };
  return kin;
}

/** Everything under a page or a folder, what its folders hold included. */
export function contents(kin: Kin, id: Id): Item[] {
  return kin.itemsOf(id).flatMap((i) => (i.type === 'folder' ? [i, ...contents(kin, i.id)] : [i]));
}
/** How many notes and documents that makes: folders themselves do not count. */
export const papers = (kin: Kin, id: Id): number => contents(kin, id).filter((i) => i.type !== 'folder').length;
/** The outermost folder an item is in, or the item itself. Its target says whose it all is. */
export function outermost(kin: Kin, item: Item): Item {
  const folder = kin.item(item.target);
  return folder ? outermost(kin, folder) : item;
}

function walk(start: Id, next: (id: Id) => Id[]): Set<Id> {
  const seen = new Set<Id>();
  const queue = [...next(start)];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...next(id));
  }
  return seen;
}
export const ancestors = (kin: Kin, id: Id): Set<Id> => walk(id, kin.parents);
export const descendants = (kin: Kin, id: Id): Set<Id> => walk(id, kin.children);

export type Focus = 'all' | 'near' | 'up' | 'down';

/** Who is shown when the board is centred on someone. */
export function shown(kin: Kin, focus: Focus, on: Id | null): Set<Id> {
  if (focus === 'all' || !on || !kin.person(on)) return new Set(kin.people.map((p) => p.id));
  if (focus === 'up') return ancestors(kin, on).add(on);
  const partnersOf = (id: Id) => kin.unionsOf(id).flatMap((u) => u.partners);
  if (focus === 'down') {
    const down = descendants(kin, on).add(on);
    for (const id of [...down]) for (const p of partnersOf(id)) down.add(p);
    return down;
  }
  const near = new Set<Id>([on]);
  const add = (ids: Iterable<Id>) => {
    for (const id of ids) if (kin.person(id)) near.add(id);
  };
  const parents = kin.parents(on);
  add(parents);
  for (const p of parents) add(kin.parents(p));
  for (const p of parents) add(kin.children(p)); // half-brothers and half-sisters too
  add(kin.siblings(on));
  add(partnersOf(on));
  for (const c of kin.children(on)) {
    add([c, ...partnersOf(c)]);
    add(kin.children(c));
  }
  return near;
}

export const fullName = (p: Person | undefined): string => [p?.given, p?.surname].filter(Boolean).join(' ') || 'Sans nom';
export const isDead = (p: Person): boolean => p.dead || p.death.date !== '' || p.death.place !== '';
/** Presumed alive: not known dead, and born less than 110 years ago (or at an unknown date). */
export function maybeAlive(p: Person, year = new Date().getFullYear()): boolean {
  if (isDead(p)) return false;
  const born = Number(p.birth.date.match(/\d{4}/)?.[0] ?? year);
  return year - born < 110;
}

export const searchKey = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function searchPeople(kin: Kin, text: string, max = 8): Person[] {
  const words = searchKey(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored = kin.people.flatMap((p) => {
    const hay = ` ${searchKey(`${p.given} ${p.surname} ${p.usedName}`)}`;
    if (!words.every((w) => hay.includes(w))) return [];
    return [{ p, score: words.filter((w) => hay.includes(` ${w}`)).length }];
  });
  return scored.sort((a, b) => b.score - a.score || fullName(a.p).localeCompare(fullName(b.p), 'fr')).slice(0, max).map((s) => s.p);
}

/** The tree as it leaves the house: with only the names of the living, or without the notes of the board. */
export function forFamily(recs: Recs, { livingDetails, board }: { livingDetails: boolean; board: boolean }): Rec[] {
  const kin = readKin(recs);
  const discreet = (id: Id | null | undefined) => {
    const p = kin.person(id);
    return !livingDetails && p !== undefined && maybeAlive(p);
  };
  const quietUnion = (id: Id | null | undefined) => kin.union(id)?.partners.some(discreet) ?? false;
  const out = [...recs.values()].flatMap((r): Rec[] => {
    if (r.kind === 'place') return [r];
    if (r.kind === 'journey') return discreet(r.person) ? [] : [r];
    if (r.kind === 'person') {
      const none = { date: '', place: '' };
      return discreet(r.id) ? [{ ...r, usedName: '', birth: none, death: none, job: '', facts: [], portrait: null }] : [r];
    }
    if (r.kind === 'union') return quietUnion(r.id) ? [{ ...r, start: { date: '', place: '' }, endDate: '' }] : [r];
    if (r.kind === 'child') return [r];
    if (r.kind !== 'item') return [];
    // What is in a folder goes, or stays, with the folder.
    const { target } = outermost(kin, r);
    if (target === null) return board ? [r] : [];
    const link = recs.get(target);
    const hidden = discreet(target) || quietUnion(target) || (link?.kind === 'journey' && discreet(link.person)) || (link?.kind === 'child' && (discreet(link.child) || quietUnion(link.union)));
    return hidden ? [] : [r];
  });
  // A place nobody is seen at any more would say where the living are.
  const named = new Set(out.flatMap(placeNames).map(placeId));
  return out.filter((r) => r.kind !== 'place' || named.has(r.id));
}

/** Every place a record names. */
export function placeNames(r: Rec): string[] {
  const all =
    r.kind === 'person' ? [r.birth.place, r.death.place, ...r.facts.map((f) => f.place)]
    : r.kind === 'union' ? [r.start.place]
    : r.kind === 'journey' ? r.steps.filter((s) => !s.at).map((s) => s.place)
    : [];
  return all.filter((name) => placeId(name) !== '');
}
