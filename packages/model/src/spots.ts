import { CARD_H, CARD_W, type Layout, type Point, type Rect } from './layout';
import type { Id, Item, Spot } from './types';

/** Keeps items of the board next to who they were put by, and off the cards. */
const MARGIN = 10;

export function nearest(layout: Layout, at: Point): Id | null {
  let best: Id | null = null;
  let least = Infinity;
  for (const [id, p] of layout.people) {
    const d = Math.hypot(at.x - p.x - CARD_W / 2, at.y - p.y - CARD_H / 2);
    if (d < least) [best, least] = [id, d];
  }
  return best;
}

/** What to store for an item put there. */
export function spotAt(layout: Layout, box: Rect): Spot {
  const near = nearest(layout, { x: box.x + box.w / 2, y: box.y + box.h / 2 });
  const p = near ? layout.people.get(near)! : { x: 0, y: 0 };
  return { x: Math.round(box.x - p.x), y: Math.round(box.y - p.y), w: Math.round(box.w), h: Math.round(box.h), near };
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + MARGIN && b.x < a.x + a.w + MARGIN && a.y < b.y + b.h + MARGIN && b.y < a.y + a.h + MARGIN;

/** The closest place to `box` that covers nobody. */
export function clearOf(box: Rect, cards: readonly Rect[]): Rect {
  const near = cards.filter((c) => Math.abs(c.x - box.x) < 4000 && Math.abs(c.y - box.y) < 2500);
  if (!near.some((c) => hits(box, c))) return box;
  // The best place touches the edge of a card on each axis it moves along.
  const xs = [box.x, ...near.flatMap((c) => [c.x - box.w - MARGIN, c.x + c.w + MARGIN])];
  const ys = [box.y, ...near.flatMap((c) => [c.y - box.h - MARGIN, c.y + c.h + MARGIN])];
  const closest = (v: number[], to: number) => [...new Set(v)].sort((a, b) => Math.abs(a - to) - Math.abs(b - to)).slice(0, 60);
  let best: Rect = box;
  let least = Infinity;
  for (const x of closest(xs, box.x)) {
    for (const y of closest(ys, box.y)) {
      const d = Math.hypot(x - box.x, y - box.y);
      if (d >= least) continue;
      const at = { ...box, x, y };
      if (!near.some((c) => hits(at, c))) [best, least] = [at, d];
    }
  }
  return best;
}

/** Where each item of the board goes for this placement of the people. Items near someone hidden are left out. */
export function placeItems(items: readonly Item[], layout: Layout): Map<Id, Rect> {
  const cards = [...layout.people.values()].map((p) => ({ x: p.x, y: p.y, w: CARD_W, h: CARD_H }));
  const out = new Map<Id, Rect>();
  for (const { id, spot } of items) {
    if (!spot) continue;
    const p = spot.near ? layout.people.get(spot.near) : { x: 0, y: 0 };
    if (!p) continue;
    out.set(id, clearOf({ x: p.x + spot.x, y: p.y + spot.y, w: spot.w, h: spot.h }, cards));
  }
  return out;
}
