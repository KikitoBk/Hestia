import { childId, putId, searchId } from './ids';
import { fullName, readKin, type Kin } from './kin';
import { shortPlace, slug } from './places';
import type { Fact, Id, Moment, Person, Put, Rec, Recs, Same, Source, Union } from './types';
import { formatWhen, whenSpan } from './when';

/**
 * Several trees seen as one. Nothing is copied: the joined tree only holds
 * which trees it shows (`source`), who is the same person in two of them
 * (`same`) and where cards were put (`put`). What is shown is worked out from
 * the trees as they are now, so a change in one of them shows here.
 */

export interface Part {
  tree: Id;
  title: string;
  recs: Recs;
}
/** Where someone shown in the joined tree comes from. */
export interface Origin {
  tree: Id;
  id: Id;
}
/** The trees do not say the same thing. The first one is shown. */
export interface Difference {
  what: string;
  said: Array<{ tree: Id; text: string }>;
}
export interface Joined {
  recs: Recs;
  /** By the id shown. */
  from: Map<Id, Origin[]>;
  differences: Map<Id, Difference[]>;
}

export const isJoined = (recs: Iterable<Rec>): boolean => [...recs].some((r) => r.kind === 'source');
export const sourcesOf = (own: Recs): Source[] => [...own.values()].filter((r): r is Source => r.kind === 'source').sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));

/** Groups of ids that stand for one thing. The first ever added leads. */
class Groups {
  private readonly up = new Map<Id, Id>();
  constructor(private readonly rank: (id: Id) => number) {}
  lead(id: Id): Id {
    let at = id;
    while (this.up.has(at)) at = this.up.get(at)!;
    return at;
  }
  join(a: Id, b: Id): boolean {
    const [x, y] = [this.lead(a), this.lead(b)];
    if (x === y) return false;
    if (this.rank(x) <= this.rank(y)) this.up.set(y, x);
    else this.up.set(x, y);
    return true;
  }
}

type Told<T> = Array<{ tree: Id; value: T }>;

export function joinTrees(parts: readonly Part[], own: Recs): Joined {
  const from = new Map<Id, Origin[]>();
  const differences = new Map<Id, Difference[]>();
  const out = new Map<Id, Rec>();

  // --- who is who ---
  const rank = new Map<Id, number>();
  for (const { recs } of parts) for (const r of recs.values()) if (!rank.has(r.id)) rank.set(r.id, rank.size);
  const people = new Groups((id) => rank.get(id) ?? Infinity);
  const isPerson = (id: Id) => parts.some((p) => p.recs.get(id)?.kind === 'person');
  for (const r of own.values()) if (r.kind === 'same' && r.yes && isPerson(r.people[0]) && isPerson(r.people[1])) people.join(...r.people);
  const who = (id: Id) => people.lead(id);

  // --- couples: the same two people, or parents of the same child when nothing speaks against it ---
  const unions = new Groups((id) => rank.get(id) ?? Infinity);
  const partners = new Map<Id, Set<Id>>();
  const parentsOf = new Map<Id, Set<Id>>();
  for (const { recs } of parts) {
    for (const r of recs.values()) {
      if (r.kind === 'union') {
        const set = partners.get(r.id) ?? new Set<Id>();
        for (const p of r.partners) if (recs.get(p)?.kind === 'person') set.add(who(p));
        partners.set(r.id, set);
      } else if (r.kind === 'child' && r.nature === 'birth') {
        const child = who(r.child);
        parentsOf.set(child, (parentsOf.get(child) ?? new Set()).add(r.union));
      }
    }
  }
  const tie = (a: Id, b: Id) => {
    const all = new Set([...partners.get(unions.lead(a))!, ...partners.get(unions.lead(b))!]);
    if (unions.join(a, b)) partners.set(unions.lead(a), all);
  };
  const byPair = new Map<Id, Id>();
  for (const [id, set] of [...partners]) {
    if (set.size !== 2) continue;
    const key = [...set].sort().join(' ');
    if (byPair.has(key)) tie(byPair.get(key)!, id);
    else byPair.set(key, id);
  }
  for (const set of parentsOf.values()) {
    const list = [...set].filter((u) => partners.has(u));
    for (const a of list) {
      for (const b of list) {
        const [x, y] = [partners.get(unions.lead(a))!, partners.get(unions.lead(b))!];
        const small = x.size <= y.size ? x : y;
        const large = small === x ? y : x;
        if (unions.lead(a) !== unions.lead(b) && [...small].every((p) => large.has(p))) tie(a, b);
      }
    }
  }

  // --- where every id goes ---
  const goes = new Map<Id, Id>();
  for (const { recs } of parts) {
    for (const r of recs.values()) {
      if (r.kind === 'person') goes.set(r.id, who(r.id));
      else if (r.kind === 'union') goes.set(r.id, unions.lead(r.id));
      else if (r.kind === 'child') goes.set(r.id, childId(unions.lead(r.union), who(r.child)));
    }
  }
  const to = (id: Id) => goes.get(id) ?? id;
  const told = new Map<Id, Told<Person | Union>>();
  for (const { tree, recs } of parts) {
    for (const r of recs.values()) {
      if (r.kind !== 'person' && r.kind !== 'union') continue;
      const id = to(r.id);
      told.set(id, [...(told.get(id) ?? []), { tree, value: r }]);
      from.set(id, [...(from.get(id) ?? []), { tree, id: r.id }]);
    }
  }

  // --- the records ---
  const note = (id: Id, what: string, said: Difference['said'] | null) => {
    if (said) differences.set(id, [...(differences.get(id) ?? []), { what, said }]);
  };
  for (const [id, all] of told) {
    const first = all[0]!.value;
    if (first.kind === 'person') {
      const list = all as Told<Person>;
      // Put there before two people became one: whichever of them was moved.
      const put = [id, ...from.get(id)!.map((o) => o.id)].map((p) => own.get(putId(p))).find((r) => r?.kind === 'put') as Put | undefined;
      out.set(id, { ...blend(list, (what, said) => note(id, what, said)), id, shift: put?.shift ?? null });
    } else {
      const list = all as Told<Union>;
      const start = moment(list.map((t) => ({ tree: t.tree, value: t.value.start })), 'Union', (what, said) => note(id, what, said));
      const typed = list.find((t) => t.value.type !== 'marriage') ?? list[0]!;
      const ended = list.find((t) => t.value.end) ?? list[0]!;
      out.set(id, { ...first, id, partners: [...partners.get(id)!], start, type: typed.value.type, end: ended.value.end, endDate: ended.value.endDate });
    }
  }
  for (const { recs } of parts) {
    for (const r of recs.values()) {
      if (r.kind === 'child') {
        const id = to(r.id);
        const known = out.get(id);
        if (known?.kind === 'child' && known.nature !== 'birth') continue;
        if (!known || r.nature !== 'birth') out.set(id, { ...r, id, union: to(r.union), child: to(r.child) });
      } else if (r.kind === 'item') {
        if (!out.has(r.id)) out.set(r.id, { ...r, target: r.target && to(r.target), spot: r.spot && { ...r.spot, near: r.spot.near && to(r.spot.near) } });
      } else if (r.kind === 'journey') {
        if (!out.has(r.id)) out.set(r.id, { ...r, person: to(r.person) });
      } else if (r.kind === 'register' || r.kind === 'leaf') {
        if (!out.has(r.id)) out.set(r.id, r);
      } else if (r.kind === 'search') {
        const id = searchId(to(r.person), r.year);
        const known = out.get(id);
        // Found by one is found, whatever the other missed.
        if (known?.kind !== 'search' || (!known.found && r.found)) out.set(id, { ...r, id, person: to(r.person) });
      } else if (r.kind === 'place') {
        const known = out.get(r.id);
        if (known?.kind !== 'place' || (known.unsure && !r.unsure)) out.set(r.id, r);
      }
    }
  }
  return { recs: out, from, differences };
}

type Tell = (what: string, said: Difference['said']) => void;
const filled = <T>(list: Told<T>, text: (v: T) => string) => list.map((t) => ({ tree: t.tree, text: text(t.value).trim() })).filter((t) => t.text !== '');
const words = (s: string) => slug(s).split('-').filter(Boolean);
/** "Poitiers" and "Poitiers, Vienne, France" say the same thing, one of them says more. */
const within = (a: string, b: string) => {
  const long = new Set(words(b));
  return words(a).every((w) => long.has(w));
};

/** One text out of several: the first, or a longer way of saying it. */
function text(said: Difference['said'], what: string, tell: Tell): string {
  let best = said[0]?.text ?? '';
  for (const { text } of said) if (within(best, text) && words(text).length > words(best).length) best = text;
  if (said.some((s) => !within(s.text, best))) tell(what, said);
  return best;
}
/** One date out of several: the first, or a more precise one that agrees with it. */
function date(said: Difference['said'], what: string, tell: Tell): string {
  let best = said[0]?.text ?? '';
  const wide = (d: string) => {
    const span = whenSpan(d);
    return span ? span[1] - span[0] + (/^[~<>"]/.test(d) ? 400 : 0) : Infinity;
  };
  for (const { text } of said) if (agree(best, text) && wide(text) < wide(best)) best = text;
  if (said.some((s) => !agree(s.text, best))) tell(what, said.map((s) => ({ ...s, text: formatWhen(s.text) })));
  return best;
}
/** Whether two dates can be the same day, with what "vers" and "avant" leave open. */
export function agree(a: string, b: string): boolean {
  if (a === b) return true;
  const reach = (d: string): [number, number] | null => {
    const span = whenSpan(d);
    if (!span) return null;
    if (d.startsWith('<')) return [-Infinity, span[1]];
    if (d.startsWith('>')) return [span[0], Infinity];
    return d.startsWith('~') ? [span[0] - 1100, span[1] + 1100] : span;
  };
  const [x, y] = [reach(a), reach(b)];
  return !x || !y || (x[0] <= y[1] && y[0] <= x[1]);
}
function moment(list: Told<Moment>, what: string, tell: Tell): Moment {
  return { date: date(filled(list, (m) => m.date), what, tell), place: text(filled(list, (m) => m.place), `${what}, lieu`, tell) };
}

function blend(list: Told<Person>, tell: Tell): Person {
  const first = list[0]!.value;
  if (list.length === 1) return first;
  const part = <T>(f: (p: Person) => T): Told<T> => list.map((t) => ({ tree: t.tree, value: f(t.value) }));
  const facts: Fact[] = [];
  for (const { value } of list) for (const f of value.facts) if (!facts.some((g) => slug([g.label, g.text, g.date, shortPlace(g.place)].join(' ')) === slug([f.label, f.text, f.date, shortPlace(f.place)].join(' ')))) facts.push(f);
  return {
    ...first,
    given: text(filled(list, (p) => p.given), 'Prénom', tell),
    surname: text(filled(list, (p) => p.surname), 'Nom', tell),
    usedName: text(filled(list, (p) => p.usedName), 'Nom d’usage', tell),
    sex: list.find((t) => t.value.sex)?.value.sex ?? '',
    birth: moment(part((p) => p.birth), 'Naissance', tell),
    death: moment(part((p) => p.death), 'Décès', tell),
    dead: list.some((t) => t.value.dead),
    job: text(filled(list, (p) => p.job), 'Métier', tell),
    facts,
    portrait: list.find((t) => t.value.portrait)?.value.portrait ?? null,
  };
}

// ---------------------------------------------------------------- who may be the same

export interface Guess {
  a: Origin;
  b: Origin;
  /** Same names and same day of birth, and nothing against it. */
  sure: boolean;
  score: number;
  /** What speaks for it, to be shown. */
  why: string[];
}

/** Names that stand for someone who is not named. */
const NOBODY = new Set(['prive', 'privee', 'private', 'living', 'vivant', 'vivante', 'inconnu', 'inconnue', 'unknown', 'nn', 'sans-nom']);
const first = (p: Person) => words(p.given)[0] ?? '';
const nameless = (p: Person) => !first(p) || NOBODY.has(slug(p.given)) || NOBODY.has(slug(p.surname));

function alike(a: Person, b: Person): { score: number; why: string[]; exact: boolean } | null {
  if (nameless(a) || nameless(b) || (a.sex && b.sex && a.sex !== b.sex)) return null;
  const why: string[] = [];
  const [ga, gb] = [words(a.given), words(b.given)];
  let score = first(a) === first(b) ? 3 : ga.some((w) => gb.includes(w)) ? 1.5 : 0;
  if (score === 0) return null;
  const [sa, sb] = [slug(a.surname), slug(b.surname)];
  const family = sa === sb && sa !== '' ? 3 : near(sa, sb) ? 2 : [slug(a.usedName), slug(b.usedName)].some((u) => u !== '' && (u === sa || u === sb)) ? 1.5 : 0;
  if (family === 0 && sa && sb) return null;
  score += family;
  const exact = slug(a.given) === slug(b.given) && sa === sb;
  if (exact) why.push('même nom');
  else why.push('nom proche');
  for (const [x, y, word, weight] of [[a.birth, b.birth, 'naissance', 4], [a.death, b.death, 'décès', 3]] as const) {
    if (x.date && y.date) {
      const [p, q] = [whenSpan(x.date), whenSpan(y.date)];
      if (!agree(x.date, y.date)) {
        // Registers are a year or two off; more than that is someone else.
        if (!p || !q || Math.min(Math.abs(p[0] - q[1]), Math.abs(q[0] - p[1])) > 800) return null;
        score -= 1;
      } else if (/^\d{4}-\d\d-\d\d$/.test(x.date) && x.date === y.date) {
        score += weight;
        why.push(`même jour de ${word}`);
      } else {
        score += weight / 2;
        why.push(word === 'décès' ? 'dates de décès compatibles' : 'dates de naissance compatibles');
      }
    }
    if (x.place && y.place && slug(shortPlace(x.place)) === slug(shortPlace(y.place))) {
      score += 1;
      why.push(`même lieu de ${word}`);
    }
  }
  return { score, why, exact };
}
/** One letter apart: "Lefebvre", "Lefèbre". */
function near(a: string, b: string): boolean {
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return ra.slice(1) === rb.slice(1) || ra === rb.slice(1) || ra.slice(1) === rb;
}

/** People of two trees who are probably the same, best first. Those already said to be, or not to be, are left out. */
export function guessSame(parts: readonly Part[], own: Recs): Guess[] {
  const kins = parts.map((p) => ({ ...p, kin: readKin(p.recs) }));
  const said = new Set<Id>();
  const same = new Map<Id, Set<Id>>();
  const tie = (a: Id, b: Id) => same.set(a, (same.get(a) ?? new Set([a])).add(b));
  for (const r of own.values()) {
    if (r.kind !== 'same') continue;
    const [a, b] = r.people;
    said.add(`${a} ${b}`).add(`${b} ${a}`);
    if (r.yes) (tie(a, b), tie(b, a));
  }
  const out: Guess[] = [];
  for (let i = 0; i < kins.length; i++) {
    for (let j = i + 1; j < kins.length; j++) {
      const [x, y] = [kins[i]!, kins[j]!];
      const byName = new Map<string, Person[]>();
      for (const q of y.kin.people) for (const w of new Set(words(q.given))) byName.set(w, [...(byName.get(w) ?? []), q]);
      const pairs: Guess[] = [];
      for (const p of x.kin.people) {
        // In both under one id (a tree and its copy): already one person.
        if (y.recs.has(p.id)) continue;
        for (const q of new Set(words(p.given).flatMap((w) => byName.get(w) ?? []))) {
          if (said.has(`${p.id} ${q.id}`) || x.recs.has(q.id)) continue;
          const match = alike(p, q);
          if (!match) continue;
          const around = relatives(x.kin, p.id, y.kin, q.id, same);
          const score = match.score + around.score;
          if (score < 6) continue;
          pairs.push({ a: { tree: x.tree, id: p.id }, b: { tree: y.tree, id: q.id }, score, why: [...match.why, ...around.why], sure: match.exact && match.why.includes('même jour de naissance') });
        }
      }
      // Each person once, with whom they fit best.
      const taken = new Set<Id>();
      for (const g of pairs.sort((m, n) => n.score - m.score || (m.a.id + m.b.id < n.a.id + n.b.id ? -1 : 1))) {
        if (taken.has(g.a.id) || taken.has(g.b.id)) continue;
        taken.add(g.a.id).add(g.b.id);
        out.push(g);
      }
    }
  }
  return out.sort((a, b) => Number(b.sure) - Number(a.sure) || b.score - a.score);
}

function relatives(ka: Kin, a: Id, kb: Kin, b: Id, same: ReadonlyMap<Id, ReadonlySet<Id>>): { score: number; why: string[] } {
  let score = 0;
  const why: string[] = [];
  const partnersOf = (k: Kin, id: Id) => k.unionsOf(id).flatMap((u) => u.partners).filter((p) => p !== id);
  for (const [left, right, word, weight] of [
    [ka.parents(a), kb.parents(b), 'parent', 2],
    [partnersOf(ka, a), partnersOf(kb, b), 'conjoint', 2],
    [ka.children(a), kb.children(b), 'enfant', 1.5],
    [ka.siblings(a), kb.siblings(b), 'frère ou sœur', 1],
  ] as const) {
    const pair = left.flatMap((l) => right.map((r) => [ka.person(l), kb.person(r)] as const)).find(([l, r]) => l && r && (same.get(l.id)?.has(r.id) || l.id === r.id || (!nameless(l) && first(l) === first(r))));
    if (!pair) continue;
    score += same.get(pair[0]!.id)?.has(pair[1]!.id) ? weight + 1 : weight;
    why.push(`${word} : ${pair[0]!.given || fullName(pair[0])}`);
  }
  return { score, why };
}

/** The pairs that make someone one person here: what to take back to part them again. */
export const tiesOf = (own: Recs, origins: readonly Origin[]): Same[] => {
  const ids = new Set(origins.map((o) => o.id));
  return [...own.values()].filter((r): r is Same => r.kind === 'same' && r.yes && ids.has(r.people[0]) && ids.has(r.people[1]));
};
export const putOf = (person: Id, shift: { x: number; y: number }): Put => ({ id: putId(person), kind: 'put', person, shift });
