import type { Kin } from './kin';
import { CARD_H, CARD_W, type Layout, type Point } from './layout';
import { apart } from './shifts';
import type { Id } from './types';

/** The lines of the drawing, from where things stand (even halfway through a move). */
export interface Route {
  /** The union or child link it draws, and opens. */
  id: Id;
  kind: 'partners' | 'trunk' | 'child';
  union: Id;
  /** Who it leads to, for a child line. */
  child: Id | null;
  d: string;
}

const R = 12;
/** A line through right-angled points, with rounded corners. */
export function rounded(points: Point[]): string {
  const pts = points.filter((p, i) => i === 0 || Math.abs(p.x - points[i - 1]!.x) > 0.5 || Math.abs(p.y - points[i - 1]!.y) > 0.5);
  let d = `M${pts[0]!.x} ${pts[0]!.y}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[i + 1];
    const o = pts[i - 1]!;
    if (!q) {
      d += `L${p.x} ${p.y}`;
      break;
    }
    const r = Math.min(R, dist(o, p) / 2, dist(p, q) / 2);
    const a = towards(p, o, r);
    const b = towards(p, q, r);
    d += `L${a.x} ${a.y}Q${p.x} ${p.y} ${b.x} ${b.y}`;
  }
  return d;
}
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const towards = (from: Point, to: Point, r: number): Point => {
  const l = dist(from, to) || 1;
  return { x: from.x + ((to.x - from.x) * r) / l, y: from.y + ((to.y - from.y) * r) / l };
};

export function routes(kin: Kin, layout: Layout, only?: Id): Route[] {
  const out: Route[] = [];
  const linkOf = (union: Id, child: Id) => kin.childrenOf(union).find((l) => l.child === child)!.id;
  for (const [union, place] of only ? [[only, layout.unions.get(only)!] as const] : layout.unions) {
    const partners = kin.union(union)?.partners.flatMap((p) => layout.people.get(p) ?? []) ?? [];
    if (place.under !== null) {
      for (const p of partners) {
        const x = p.x + CARD_W / 2 + Math.sign(place.x - p.x - CARD_W / 2) * (CARD_W / 2 - 26);
        out.push({ id: union, kind: 'partners', union, child: null, d: rounded([{ x, y: p.y + CARD_H }, { x, y: place.under }, { x: place.x, y: place.under }]) });
      }
    } else if (partners.length === 2) {
      const [a, b] = partners.sort((p, q) => p.x - q.x) as [Point, Point];
      const [up, down] = a.y <= b.y ? [a, b] : [b, a];
      const mid = (p: Point) => ({ x: p.x + CARD_W / 2, y: p.y + CARD_H / 2 });
      const way =
        apart(a, b) || a.y === b.y
          ? [{ x: a.x + CARD_W, y: mid(a).y }, { x: place.x, y: mid(a).y }, { x: place.x, y: mid(b).y }, { x: b.x, y: mid(b).y }]
          : down.y - up.y > CARD_H
            ? [{ x: mid(up).x, y: up.y + CARD_H }, { x: mid(up).x, y: place.y }, { x: mid(down).x, y: place.y }, { x: mid(down).x, y: down.y }]
            : [mid(a), mid(b)];
      out.push({ id: union, kind: 'partners', union, child: null, d: a.y === b.y ? `M${way[0]!.x} ${way[0]!.y}L${way.at(-1)!.x} ${way.at(-1)!.y}` : rounded(way) });
    } else if (partners.length === 1) {
      out.push({ id: union, kind: 'partners', union, child: null, d: `M${place.x} ${partners[0]!.y + CARD_H}L${place.x} ${place.y}` });
    }
    for (const lane of place.lanes) {
      const bend = { x: lane.from.x, y: lane.y };
      for (const child of lane.children) {
        const c = layout.people.get(child);
        if (!c) continue;
        // A little aside is straight down: the line may reach a card off its middle.
        const middle = c.x + CARD_W / 2;
        if (c.y < lane.y) {
          // Moved up beside its parents, or above them: the line comes in by the side.
          const left = lane.from.x < middle;
          const [edge, aside] = left ? [c.x, c.x - 18] : [c.x + CARD_W, c.x + CARD_W + 18];
          out.push({ id: linkOf(union, child), kind: 'child', union, child, d: rounded([lane.from, bend, { x: aside, y: lane.y }, { x: aside, y: c.y + CARD_H / 2 }, { x: edge, y: c.y + CARD_H / 2 }]) });
          continue;
        }
        const x = Math.abs(middle - lane.from.x) < 22 ? lane.from.x : middle;
        out.push({ id: linkOf(union, child), kind: 'child', union, child, d: rounded([lane.from, bend, { x, y: lane.y }, { x, y: c.y }]) });
      }
      if (lane.pass) out.push({ id: union, kind: 'trunk', union, child: null, d: rounded([lane.from, bend, { x: lane.pass.x, y: lane.y }, lane.pass]) });
    }
  }
  return out;
}

/** Halfway between two placements: what stays moves, what is new appears in place. */
export function between(a: Layout, b: Layout, t: number): Layout {
  const mix = (p: number, q: number) => p + (q - p) * t;
  const people = new Map<Id, Point>();
  for (const [id, q] of b.people) {
    const p = a.people.get(id);
    people.set(id, p ? { x: mix(p.x, q.x), y: mix(p.y, q.y) } : q);
  }
  const unions: Layout['unions'] = new Map();
  for (const [id, q] of b.unions) {
    const p = a.unions.get(id);
    if (!p || p.lanes.length !== q.lanes.length) {
      unions.set(id, q);
      continue;
    }
    const point = (m: Point, n: Point): Point => ({ x: mix(m.x, n.x), y: mix(m.y, n.y) });
    unions.set(id, {
      ...point(p, q),
      under: q.under === null ? null : mix(p.under ?? q.under, q.under),
      lanes: q.lanes.map((l, i) => {
        const o = p.lanes[i]!;
        return { ...l, y: mix(o.y, l.y), from: point(o.from, l.from), pass: l.pass && o.pass ? point(o.pass, l.pass) : l.pass };
      }),
    });
  }
  return { people, unions, bounds: b.bounds };
}
