import type { Kin } from './kin';
import type { Id, GeoPoint, Step } from './types';
import { whenSpan } from './when';

/** Where someone was, and when: their places in the order of time, and where they stand on a given day. */

export interface Stop<S extends { date: string } = Step> {
  step: S;
  at: GeoPoint;
  /** Days since 1970. */
  arrive: number;
  leave: number;
  /** No date of its own: placed between its neighbours. */
  guessed: boolean;
}

/** In the order of time. A step without a date stays after the one it was written after. */
export function inTime<S extends { date: string }>(steps: readonly S[]): S[] {
  let last = -Infinity;
  return steps
    .map((step, i) => {
      const from = whenSpan(step.date)?.[0];
      if (from !== undefined) last = from;
      return { step, i, key: last };
    })
    .sort((a, b) => (a.key === b.key ? a.i - b.i : a.key - b.key))
    .map((x) => x.step);
}

/**
 * The stops with a place, each with its days. What is written is kept: a stay
 * lasts as long as its date says. The way to the next place takes the time
 * left in between, and at least a third of a stay when dates leave none
 * ("janvier 1915" then "février 1915"), so that it can be seen.
 */
export function schedule<S extends { date: string }>(steps: readonly S[], where: (step: S) => GeoPoint | null | undefined): Stop<S>[] {
  const placed = inTime(steps).flatMap((step) => {
    const at = where(step);
    return at ? [{ step, at, span: whenSpan(step.date) }] : [];
  });
  if (placed.length === 0) return [];
  const n = placed.length;
  const starts: Array<number | undefined> = Array.from({ length: n }, () => undefined);
  const known = placed.flatMap((p, i) => (p.span ? [i] : []));
  if (known.length === 0) return placed.map((p, i) => ({ step: p.step, at: p.at, arrive: i, leave: i, guessed: true }));
  for (const i of known) starts[i] = placed[i]!.span![0];
  // Several in the same month or on the same day share it, in the order written.
  for (let i = 0; i < n; i++) {
    if (starts[i] === undefined || (i > 0 && starts[i - 1] === starts[i])) continue;
    const from = starts[i]!;
    const j = starts.lastIndexOf(from);
    if (j <= i) continue;
    const next = known.find((k) => k > j);
    const end = Math.min(Math.max(placed[i]!.span![1], from + 1), next === undefined ? Infinity : starts[next]!);
    for (let k = i; k <= j; k++) starts[k] = from + ((end - from) * (k - i)) / (j - i + 1);
    i = j;
  }
  // Without a date: evenly between the dated ones; a month apart at the ends.
  for (let i = 0; i < n; i++) {
    if (starts[i] !== undefined) continue;
    const after = known.find((k) => k > i);
    if (after === undefined) starts[i] = starts[i - 1]! + 30;
    else if (i === 0) starts[i] = starts[after]! - 30 * after;
    else starts[i] = starts[i - 1]! + (starts[after]! - starts[i - 1]!) / (after - i + 1);
  }
  return placed.map((p, i) => {
    const arrive = starts[i]!;
    const next = starts[i + 1];
    let leave = Math.max(arrive, p.span?.[1] ?? arrive);
    if (next !== undefined) leave = Math.max(arrive, Math.min(leave, next - (next - arrive) * 0.35));
    return { step: p.step, at: p.at, arrive, leave, guessed: !p.span };
  });
}

export interface Standing {
  at: GeoPoint;
  /** The last stop reached. */
  stop: number;
  /** How far on the way to the next one, 0 to 1. */
  part: number;
}

export function standAt(stops: readonly Stop<{ date: string }>[], day: number): Standing | null {
  if (stops.length === 0) return null;
  let i = stops.findLastIndex((s) => s.arrive <= day);
  if (i < 0) i = 0;
  const [here, next] = [stops[i]!, stops[i + 1]];
  const part = next && day > here.leave ? Math.min(1, (day - here.leave) / Math.max(next.arrive - here.leave, 1e-6)) : 0;
  return { at: part ? between(here.at, next!.at, part) : here.at, stop: i, part };
}

/** The short way round, even across the date line. */
function between(a: GeoPoint, b: GeoPoint, part: number): GeoPoint {
  const d = b.lon - a.lon;
  const turn = d > 180 ? d - 360 : d < -180 ? d + 360 : d;
  return { lat: a.lat + (b.lat - a.lat) * part, lon: a.lon + turn * part };
}

/** Longitudes that follow each other without jumping, for a line. */
export function line(points: readonly GeoPoint[]): Array<[number, number]> {
  let last: number | null = null;
  return points.map((p) => {
    let lon = p.lon;
    if (last !== null) {
      while (lon - last > 180) lon -= 360;
      while (lon - last < -180) lon += 360;
    }
    last = lon;
    return [lon, p.lat];
  });
}

/**
 * Playing: every leg takes the same time to watch, whether it took a day or a
 * year. Turns a share of the film (0 to 1) into a day, and back.
 */
export function filmDay(stops: readonly Stop<{ date: string }>[], share: number): number {
  const first = stops[0]?.arrive ?? 0;
  if (stops.length < 2) return first;
  const x = Math.max(0, Math.min(1, share)) * (stops.length - 1);
  const i = Math.min(Math.floor(x), stops.length - 2);
  const [a, b] = [stops[i]!, stops[i + 1]!];
  const part = x - i;
  // A third of the time at the place, then on the way.
  return part < 1 / 3 ? a.arrive + (a.leave - a.arrive) * part * 3 : a.leave + (b.arrive - a.leave) * (part - 1 / 3) * 1.5;
}
export function filmShare(stops: readonly Stop<{ date: string }>[], day: number): number {
  if (stops.length < 2) return 0;
  const s = standAt(stops, day)!;
  if (s.stop >= stops.length - 1) return 1;
  const here = stops[s.stop]!;
  const stay = here.leave - here.arrive;
  const part = s.part ? 1 / 3 + (s.part * 2) / 3 : stay > 0 ? Math.max(0, Math.min(1, (day - here.arrive) / stay)) / 3 : 0;
  return (s.stop + part) / (stops.length - 1);
}

export type EventKind = 'birth' | 'union' | 'death' | 'fact';
/** Something that happened somewhere, to be put on the map. */
export interface Happening {
  id: string;
  kind: EventKind;
  /** The page it is written in: a person or a union. */
  page: Id;
  people: Id[];
  label: string;
  date: string;
  place: string;
}

const UNION_LABEL = { marriage: 'Mariage', pacs: 'PACS', couple: 'Union' } as const;
/** Everything that has a place, among these people. */
export function happenings(kin: Kin, who: ReadonlySet<Id>): Happening[] {
  const out: Happening[] = [];
  const add = (h: Happening) => h.place.trim() && out.push(h);
  for (const p of kin.people) {
    if (!who.has(p.id)) continue;
    add({ id: `${p.id}.birth`, kind: 'birth', page: p.id, people: [p.id], label: 'Naissance', ...p.birth });
    for (const f of p.facts) add({ id: `${p.id}.${f.id}`, kind: 'fact', page: p.id, people: [p.id], label: f.label || f.text || 'Événement', date: f.date, place: f.place });
    add({ id: `${p.id}.death`, kind: 'death', page: p.id, people: [p.id], label: 'Décès', ...p.death });
  }
  for (const u of kin.unions) {
    const people = u.partners.filter((p) => who.has(p));
    if (people.length) add({ id: `${u.id}.union`, kind: 'union', page: u.id, people, label: UNION_LABEL[u.type], ...u.start });
  }
  return out;
}
/** Someone's life as a journey: birth, moves, marriages, the birth of their children, death. */
export function lifeOnMap(kin: Kin, id: Id): Happening[] {
  const born = kin.children(id).flatMap((c) => {
    const p = kin.person(c)!;
    return p.birth.place.trim() && p.birth.date ? [{ id: `${c}.birth`, kind: 'birth' as const, page: c, people: [c], label: `Naissance de ${p.given || 'son enfant'}`, ...p.birth }] : [];
  });
  const own = happenings(kin, new Set([id]));
  const first = own.filter((h) => h.kind === 'birth');
  const last = own.filter((h) => h.kind === 'death');
  return [...first, ...inTime([...own.filter((h) => h.kind !== 'birth' && h.kind !== 'death'), ...born]), ...last];
}

/** Points that would touch at this zoom, gathered. Sizes are in pixels; the world is 512 of them at zoom 0. */
export function gather<T extends GeoPoint & { weight: number }>(points: readonly T[], zoom: number, reach = 46): Array<{ at: GeoPoint; points: T[] }> {
  const size = 512 * 2 ** zoom;
  const flat = points
    .map((p) => {
      const s = Math.sin((Math.max(-85, Math.min(85, p.lat)) * Math.PI) / 180);
      return { p, x: ((p.lon + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
    })
    .sort((a, b) => b.p.weight - a.p.weight);
  const groups: Array<{ x: number; y: number; at: GeoPoint; points: T[] }> = [];
  for (const { p, x, y } of flat) {
    const near = groups.find((g) => Math.hypot(g.x - x, g.y - y) < reach);
    if (near) near.points.push(p);
    else groups.push({ x, y, at: { lat: p.lat, lon: p.lon }, points: [p] });
  }
  return groups;
}
