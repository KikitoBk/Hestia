import { leafId, searchId } from './ids';
import type { Kin } from './kin';
import { shortPlace } from './places';
import type { Draft } from './edit';
import type { Id, Leaf, LeafState, Moment, Recs, Register, Search } from './types';
import { yearOf } from './when';

/** The years France counted its people, name by name, in lists that can be read today. */
export const CENSUSES: readonly number[] = [1836, 1841, 1846, 1851, 1856, 1861, 1866, 1872, 1876, 1881, 1886, 1891, 1896, 1901, 1906, 1911, 1921, 1926, 1931, 1936, 1946];

export const registersOf = (recs: Recs): Register[] => [...recs.values()].filter((r): r is Register => r.kind === 'register').sort((a, b) => b.order - a.order || (a.id < b.id ? -1 : 1));
/** The pages of a register something was said of, in their order. */
export const leavesOf = (recs: Recs, register: Id): Leaf[] => [...recs.values()].filter((r): r is Leaf => r.kind === 'leaf' && r.register === register).sort((a, b) => a.page - b.page);
export const leafAt = (recs: Recs, register: Id, page: number): Leaf | undefined => {
  const r = recs.get(leafId(register, page));
  return r?.kind === 'leaf' ? r : undefined;
};

/** Says what a page was, or takes it back (null). What was written on it stays with the page. */
export function markLeaf(draft: Draft, register: Id, page: number, change: { state?: LeafState | null; text?: string; url?: string }): void {
  const id = leafId(register, page);
  const known = draft.get(id);
  const now = known?.kind === 'leaf' ? known : { id, kind: 'leaf' as const, register, page, state: 'seen' as const, text: '', url: '' };
  if (change.state === null) return known ? draft.drop(id) : undefined;
  const { state = now.state, text = now.text, url = now.url } = change;
  draft.put({ ...now, state, text, url });
  const r = draft.get(register);
  // The page counter of a site can be wrong, or not be read: there are at least as many pages as that.
  if (r?.kind === 'register' && r.pages !== null && r.pages < page) draft.put({ ...r, pages: page });
}
/** Deletes a register with its pages. What was cut out of it stays where it was put. */
export function removeRegister(draft: Draft, id: Id): void {
  for (const r of draft.now().values()) if (r.kind === 'leaf' && r.register === id) draft.drop(r.id);
  draft.drop(id);
}

/** Which census a register is, when it is one. */
export function censusOf(register: Register): number | null {
  const year = register.type === 'census' ? yearOf(register.date) : null;
  return year !== null && CENSUSES.includes(year) ? year : null;
}

export function saySearch(draft: Draft, person: Id, year: number, found: boolean | null, where: { register: Id; page: number | null } | null = null): void {
  const id = searchId(person, year);
  if (found === null) return draft.get(id) ? draft.drop(id) : undefined;
  draft.put({ id, kind: 'search', person, year, found, register: where?.register ?? null, page: where?.page ?? null });
}

export interface Census {
  year: number;
  /** Where they most likely lived; empty when nothing says. */
  place: string;
  /** The dates leave a doubt: born or dead that year, or thereabouts. */
  maybe: boolean;
  search: Search | undefined;
}

const loose = (when: string) => /^[~<>"]|\//.test(when);

/** The censuses someone should be in, and what came of looking for them there. */
export function censusesFor(recs: Recs, kin: Kin, id: Id): Census[] {
  const p = kin.person(id);
  if (!p) return [];
  const known = new Map([...recs.values()].flatMap((r) => (r.kind === 'search' && r.person === id ? [[r.year, r] as const] : [])));
  const lived = placesOf(kin, id);
  const years = lived.flatMap((m) => yearOf(m.date) ?? []);
  const born = yearOf(p.birth.date);
  const died = yearOf(p.death.date);
  // Without a birth, their first known day; without a death, the last one or a long life.
  const from = born ?? (years.length ? Math.min(...years) : null);
  const to = died ?? (born !== null ? born + 90 : years.length ? Math.max(...years) : null);
  const [early, late] = [born !== null && loose(p.birth.date) ? 5 : 0, died !== null && loose(p.death.date) ? 5 : 0];
  return CENSUSES.flatMap((year): Census[] => {
    const search = known.get(year);
    const inside = from !== null && to !== null && year >= from - early && year <= to + late;
    if (!inside && !search) return [];
    const maybe = from === null || to === null || (born !== null && year <= born + early) || (died === null ? born !== null && year > Math.max(born + 60, ...years) : year >= died - late);
    return [{ year, place: homeAt(kin, id, year), maybe, search }];
  });
}

/** Dated places of someone's life: their own events, and the births of their children. */
function placesOf(kin: Kin, id: Id): Moment[] {
  const p = kin.person(id)!;
  const all = [p.birth, ...p.facts, ...kin.unionsOf(id).map((u) => u.start), ...kin.children(id).map((c) => kin.person(c)!.birth), p.death];
  return all.filter((m) => m.date !== '');
}
/** Where someone most likely lived a given year. A child lives with the parents. */
export function homeAt(kin: Kin, id: Id, year: number): string {
  const p = kin.person(id);
  if (!p) return '';
  const born = yearOf(p.birth.date);
  const told = (who: Id) => placesOf(kin, who).filter((m) => m.place !== '');
  const child = born !== null && year < born + 18;
  const list = [...told(id), ...(child ? kin.parents(id).flatMap(told) : [])].map((m) => ({ year: yearOf(m.date), place: m.place })).filter((m): m is { year: number; place: string } => m.year !== null);
  list.sort((a, b) => a.year - b.year);
  const before = list.filter((m) => m.year <= year).at(-1);
  const after = list.find((m) => m.year > year);
  // The nearest known day, the one before when it is a tie.
  const best = before && after ? (year - before.year <= after.year - year ? before : after) : (before ?? after);
  return best?.place ?? (p.birth.place || p.death.place);
}

/** What the title of an archive's page says of the register: "Poitiers (Vienne) - Recensement 1906 - 6 M 123". */
export function readTitle(title: string, places: readonly string[]): Pick<Register, 'type' | 'date' | 'place'> {
  const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const text = ` ${plain(title)} `;
  const years = [...title.matchAll(/(?<!\d)(1[5-9]\d\d)(?!\d)/g)].map((m) => Number(m[1]));
  const census = /recens|denombr|listes? nominative/.test(text);
  const civil = /naissance|mariage|deces|bapteme|sepulture|etat civil|paroiss|\bbms\b|\bnmd\b|tables? decennale/.test(text);
  const type = census ? 'census' : civil ? 'civil' : 'other';
  const [first, last] = [Math.min(...years), Math.max(...years)];
  const date = years.length === 0 ? '' : first === last ? String(first) : census ? '' : `${first}/${last}`;
  const place = places.filter((p) => plain(shortPlace(p)).length > 2 && text.includes(` ${plain(shortPlace(p))} `)).sort((a, b) => shortPlace(b).length - shortPlace(a).length)[0] ?? '';
  return { type, date, place };
}
