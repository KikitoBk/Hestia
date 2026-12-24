import { descendants, type Kin } from './kin';
import { CARD_H, CARD_W, type Lane, type Layout, type Point, type UnionPlace } from './layout';
import type { Id } from './types';

/**
 * Cards moved by hand. What is kept is the distance to the place the tree
 * gives: when the family grows, a moved card goes along with its neighbours
 * instead of being left behind.
 */

const MAGNET = 9;
const same = (a: Point | null | undefined, b: Point | null | undefined) => (a?.x ?? 0) === (b?.x ?? 0) && (a?.y ?? 0) === (b?.y ?? 0);

/** The shift that puts a card there. Close to a row, or to its own place, it goes on it. */
export function shiftTo(auto: Layout, people: ReadonlyMap<Id, Point>, id: Id, at: Point): Point | null {
  const home = auto.people.get(id)!;
  let { x, y } = at;
  if (Math.abs(x - home.x) < MAGNET) x = home.x;
  let least = MAGNET;
  for (const [other, p] of people) {
    // Itself, it is the row it comes from.
    const row = other === id ? home.y : p.y;
    if (Math.abs(row - at.y) < least) [least, y] = [Math.abs(row - at.y), row];
  }
  const shift = { x: Math.round(x - home.x), y: Math.round(y - home.y) };
  return shift.x === 0 && shift.y === 0 ? null : shift;
}

/** Someone with their partners, everyone who comes from them, and those people's partners. */
export function branch(kin: Kin, id: Id): Set<Id> {
  const line = descendants(kin, id).add(id);
  const out = new Set(line);
  for (const p of line) for (const u of kin.unionsOf(p)) for (const q of u.partners) if (kin.person(q)) out.add(q);
  return out;
}

/** The placement with the cards where people put them, and the links that follow. `held` is the card being moved right now. */
export function withShifts(kin: Kin, auto: Layout, held: { id: Id; shift: Point | null } | null = null): Layout {
  const moved = new Map<Id, Point>();
  for (const id of auto.people.keys()) {
    const shift = held?.id === id ? held.shift : kin.person(id)?.shift;
    if (!same(shift, null)) moved.set(id, shift!);
  }
  if (moved.size === 0) return auto;
  const people = new Map([...auto.people].map(([id, p]) => [id, moved.has(id) ? { x: p.x + moved.get(id)!.x, y: p.y + moved.get(id)!.y } : p]));
  const unions = new Map([...auto.unions].map(([id, place]) => [id, follow(kin, id, place, auto, people, moved)]));
  const all = [...people.values()];
  const [x, y] = [Math.min(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y))];
  const bounds = { x, y, w: Math.max(...all.map((p) => p.x)) + CARD_W - x, h: Math.max(...all.map((p) => p.y)) + CARD_H - y };
  return { people, unions, bounds };
}

const average = (n: number[]) => n.reduce((a, b) => a + b, 0) / Math.max(1, n.length);

function follow(kin: Kin, id: Id, place: UnionPlace, auto: Layout, people: ReadonlyMap<Id, Point>, moved: ReadonlyMap<Id, Point>): UnionPlace {
  const partners = (kin.union(id)?.partners ?? []).filter((p) => people.has(p));
  const children = place.lanes.flatMap((l) => l.children);
  if (![...partners, ...children].some((p) => moved.has(p))) return place;

  // --- the union itself ---
  const around = partners.length > 0 ? partners : children;
  let x = place.x + average(around.map((p) => moved.get(p)?.x ?? 0));
  let y = place.y + average(around.map((p) => moved.get(p)?.y ?? 0));
  let under: number | null = null;
  let low = y;
  if (partners.length === 2) {
    const [a, b] = partners.map((p) => people.get(p)!).sort((p, q) => p.x - q.x) as [Point, Point];
    low = Math.max(a.y, b.y) + CARD_H;
    if (place.under !== null && Math.abs(a.y - b.y) < CARD_H) {
      // Not side by side, with others in between: the line still goes under them.
      under = y = low + place.under - Math.max(...partners.map((p) => auto.people.get(p)!.y)) - CARD_H;
      x = Math.max(a.x + 26, Math.min(b.x + CARD_W - 26, x));
      low = under;
    } else {
      x = apart(a, b) ? (a.x + CARD_W + b.x) / 2 : (a.x + b.x + CARD_W) / 2;
      y = apart(a, b) ? (a.y + b.y + CARD_H) / 2 : (Math.min(a.y, b.y) + CARD_H + Math.max(a.y, b.y)) / 2;
    }
  }

  // --- the way down to the children ---
  const lanes: Lane[] = [];
  let from: Point = { x, y };
  for (let i = 0; i < place.lanes.length; i++) {
    const lane = place.lanes[i]!;
    let { pass } = lane;
    let kids = lane.children;
    const least = low + 10;
    if (pass && pass.y - CARD_H < least + 16) {
      // The passage between two cards is now above: everyone left is reached from here.
      pass = null;
      kids = place.lanes.slice(i).flatMap((l) => l.children);
    }
    const tops = kids.map((c) => people.get(c)?.y ?? Infinity).filter((top) => top > least + 6);
    const most = Math.min(...tops.map((top) => top - 14), pass ? pass.y - CARD_H - 14 : Infinity);
    lanes.push({ y: Math.min(Math.max(lane.y, least), Math.max(most, least - 6)), from, children: kids, pass });
    if (!pass) break;
    from = pass;
    low = pass.y;
  }
  return { x, y, under, lanes };
}

/** Room between two cards for the line that ties them, sideways. */
export const apart = (left: Point, right: Point): boolean => right.x - left.x - CARD_W >= 24;
