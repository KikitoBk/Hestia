import type { Kin } from './kin';
import type { Id } from './types';
import { whenKey } from './when';

/**
 * Places a family by itself: one row per generation, couples side by side,
 * children centred under their parents.
 *
 * 1. generations   which row each person is on
 * 2. atoms         partners who stand together move as one block; a line that
 *                  has to pass through a row holds a thin block of its own
 * 3. order         blocks in each row, to cross as few lines as possible
 * 4. coordinates   blocks pulled towards their parents and children, never overlapping
 * 5. lanes         horizontal lines between two rows, each at its own height
 */
export const CARD_W = 208;
export const CARD_H = 84;
const PARTNER_GAP = 64;
const SIBLING_GAP = 28;
const FAMILY_GAP = 60;
const TREE_GAP = 150;
const ROW_GAP = 92;
const LANE = 14;
const THIN = 12;

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  w: number;
  h: number;
}

/** Where a union is drawn, and the way from it down to its children. */
export interface UnionPlace extends Point {
  /** Height of its horizontal line, in each gap it goes through. */
  lanes: Lane[];
  /** Partners who do not stand next to each other are tied by a line under the cards, at this height. */
  under: number | null;
}
export interface Lane {
  y: number;
  /** Where it comes from: the union, or where the line passed the row above. */
  from: Point;
  children: Id[];
  /** Where it goes on towards lower rows. */
  pass: Point | null;
}
export interface Layout {
  /** Top-left corner of each card. */
  people: Map<Id, Point>;
  unions: Map<Id, UnionPlace>;
  bounds: Rect;
}

interface Port {
  /** The union this line comes from. */
  union: Id;
  atom: Atom;
  /** From the left of the atom. */
  dx: number;
  /** People and passing lines it leads to, in the next row. */
  targets: Target[];
}
interface Target {
  atom: Atom;
  dx: number;
  person: Id | null;
}
interface Atom {
  row: number;
  members: Id[];
  width: number;
  x: number;
  index: number;
  down: Port[];
  /** Lines arriving from the row above, with where they land. */
  up: Array<{ port: Port; target: Target }>;
  /** Not a person: a passing line, or parents nobody knows. */
  thin: boolean;
}

const centre = (i: number) => i * (CARD_W + PARTNER_GAP) + CARD_W / 2;

export function layoutTree(kin: Kin, visible: ReadonlySet<Id>): Layout {
  const trees = split(kin, visible);
  const layout: Layout = { people: new Map(), unions: new Map(), bounds: { x: 0, y: 0, w: 0, h: 0 } };
  const alone = trees.filter((t) => t.length === 1).map((t) => t[0]!);
  let left = 0;
  let bottom = 0;
  for (const tree of trees.filter((t) => t.length > 1).sort((a, b) => b.length - a.length)) {
    const { width, height } = placeTree(kin, new Set(tree), left, layout);
    left += width + TREE_GAP;
    bottom = Math.max(bottom, height);
  }
  // People tied to nobody yet: columns on the right.
  const perColumn = Math.max(4, Math.ceil(Math.sqrt(alone.length)));
  alone.forEach((id, i) => {
    const at = { x: left + Math.floor(i / perColumn) * (CARD_W + SIBLING_GAP), y: (i % perColumn) * (CARD_H + SIBLING_GAP) };
    layout.people.set(id, at);
    bottom = Math.max(bottom, at.y + CARD_H);
  });
  const right = Math.max(0, ...[...layout.people.values()].map((p) => p.x + CARD_W));
  layout.bounds = { x: 0, y: 0, w: right, h: bottom };
  return layout;
}

/** Shown partners of a union. */
const partnersIn = (kin: Kin, union: Id, visible: ReadonlySet<Id>) => kin.union(union)!.partners.filter((p) => visible.has(p));
const childrenIn = (kin: Kin, union: Id, visible: ReadonlySet<Id>) => kin.childrenOf(union).map((l) => l.child).filter((c) => visible.has(c));

/** Families that nothing ties together. */
function split(kin: Kin, visible: ReadonlySet<Id>): Id[][] {
  const seen = new Set<Id>();
  const trees: Id[][] = [];
  for (const { id } of kin.people) {
    if (!visible.has(id) || seen.has(id)) continue;
    const tree: Id[] = [];
    const queue = [id];
    seen.add(id);
    while (queue.length) {
      const p = queue.pop()!;
      tree.push(p);
      for (const u of [...kin.origins(p).map((l) => l.union), ...kin.unionsOf(p).map((u) => u.id)]) {
        for (const other of [...partnersIn(kin, u, visible), ...childrenIn(kin, u, visible)]) {
          if (!seen.has(other)) {
            seen.add(other);
            queue.push(other);
          }
        }
      }
    }
    trees.push(tree);
  }
  return trees;
}

/** The row of each person: partners level, children below their parents. */
export function generations(kin: Kin, tree: ReadonlySet<Id>): Map<Id, number> {
  const row = new Map<Id, number>();
  const unions = kin.unions.filter((u) => [...partnersIn(kin, u.id, tree), ...childrenIn(kin, u.id, tree)].length > 0);
  const [first] = tree;
  const queue: Id[] = [first!];
  row.set(first!, 0);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]!;
    const at = row.get(p)!;
    const reach = (ids: Id[], r: number) => {
      for (const id of ids) {
        if (!row.has(id)) {
          row.set(id, r);
          queue.push(id);
        }
      }
    };
    for (const u of kin.unionsOf(p)) {
      reach(partnersIn(kin, u.id, tree), at);
      reach(childrenIn(kin, u.id, tree), at + 1);
    }
    for (const l of kin.origins(p)) {
      reach(partnersIn(kin, l.union, tree), at - 1);
      reach(childrenIn(kin, l.union, tree), at);
    }
  }
  // Families folded onto themselves (an uncle marries a niece…): push down until every
  // child is under its parents. Partners stay level as long as that is possible.
  let level = true;
  for (let round = 0; ; round++) {
    let moved = false;
    const lower = (id: Id, r: number) => {
      if (row.get(id)! < r) {
        row.set(id, r);
        moved = true;
      }
    };
    for (const u of unions) {
      const partners = partnersIn(kin, u.id, tree);
      const top = Math.max(...partners.map((p) => row.get(p)!));
      if (level) for (const p of partners) lower(p, top);
      if (partners.length > 0) for (const c of childrenIn(kin, u.id, tree)) lower(c, top + 1);
    }
    if (!moved) break;
    if (round > tree.size + 8) {
      if (!level) break; // Someone is their own ancestor: the data is wrong, draw it anyway.
      level = false;
      round = 0;
    }
  }
  // Pushing leaves gaps above: people without parents come down next to their children.
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (const u of unions) {
      const partners = partnersIn(kin, u.id, tree);
      if (partners.length === 0) continue;
      const group = new Set(partners);
      for (const p of group) for (const v of kin.unionsOf(p)) for (const q of partnersIn(kin, v.id, tree)) group.add(q);
      if ([...group].some((p) => kin.origins(p).some((l) => partnersIn(kin, l.union, tree).length > 0))) continue;
      const kids = [...group].flatMap((p) => kin.unionsOf(p).flatMap((v) => childrenIn(kin, v.id, tree)));
      if (kids.length === 0) continue;
      const to = Math.min(...kids.map((c) => row.get(c)!)) - 1;
      if ([...group].every((p) => row.get(p)! < to)) {
        for (const p of group) row.set(p, to);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const min = Math.min(...row.values());
  for (const [id, r] of row) row.set(id, r - min);
  return row;
}

/** Partners standing together, in the order that keeps most couples side by side. */
function chain(kin: Kin, group: Id[], tied: (id: Id) => Id[]): Id[] {
  if (group.length === 1) return group;
  if (group.length === 2) {
    const [a, b] = group as [Id, Id];
    return kin.person(a)!.sex === 'f' && kin.person(b)!.sex !== 'f' ? [b, a] : kin.person(b)!.sex === 'm' && kin.person(a)!.sex !== 'm' ? [b, a] : [a, b];
  }
  const far = (start: Id): Id[] => {
    const from = new Map<Id, Id | null>([[start, null]]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) for (const n of tied(queue[i]!)) if (!from.has(n)) (from.set(n, queue[i]!), queue.push(n));
    const path: Id[] = [];
    for (let at: Id | null = queue.at(-1)!; at; at = from.get(at)!) path.push(at);
    return path;
  };
  const line = far(far(group[0]!)[0]!);
  // Left to right in time: the first union, then the next.
  const since = (a: Id, b: Id) => whenKey(kin.unionsOf(a).find((u) => u.partners.includes(b))?.start.date ?? '');
  if (since(line[0]!, line[1]!) > since(line.at(-1)!, line.at(-2)!)) line.reverse();
  const rest = group.filter((id) => !line.includes(id));
  while (rest.length) {
    const i = rest.findIndex((id) => tied(id).some((n) => line.includes(n)));
    const [id] = rest.splice(Math.max(i, 0), 1);
    const at = Math.max(...tied(id!).map((n) => line.indexOf(n)));
    line.splice(at + 2, 0, id!); // after the partner already next to them
  }
  return line;
}

function placeTree(kin: Kin, tree: ReadonlySet<Id>, left: number, out: Layout): { width: number; height: number } {
  const row = generations(kin, tree);
  const unions = kin.unions.filter((u) => {
    const partners = partnersIn(kin, u.id, tree).length;
    const children = childrenIn(kin, u.id, tree).length;
    return partners + children > 1 && !(partners === 0 && children < 2);
  });
  const rows: Atom[][] = [];
  const atomOf = new Map<Id, Atom>();
  const inRow = (r: number) => (rows[r] ??= []);
  const thin = (r: number): Atom => ({ row: r, members: [], width: THIN, x: 0, index: 0, down: [], up: [], thin: true });
  // Parents nobody knows need a row above their children.
  const lift = unions.some((u) => partnersIn(kin, u.id, tree).length === 0 && childrenIn(kin, u.id, tree).some((c) => row.get(c) === 0)) ? 1 : 0;
  if (lift) for (const [id, r] of row) row.set(id, r + 1);

  // --- atoms ---
  const tied = (id: Id) =>
    kin.unionsOf(id).flatMap((u) => partnersIn(kin, u.id, tree)).filter((p) => p !== id && row.get(p) === row.get(id));
  for (const id of tree) {
    if (atomOf.has(id)) continue;
    const group = [id];
    for (let i = 0; i < group.length; i++) for (const n of tied(group[i]!)) if (!group.includes(n)) group.push(n);
    const members = chain(kin, group, tied);
    const atom: Atom = { ...thin(row.get(id)!), members, width: members.length * (CARD_W + PARTNER_GAP) - PARTNER_GAP, thin: false };
    for (const m of members) atomOf.set(m, atom);
  }

  // --- lines between rows ---
  const ports: Port[] = [];
  const addPort = (union: Id, atom: Atom, dx: number): Port => {
    const port: Port = { union, atom, dx, targets: [] };
    atom.down.push(port);
    ports.push(port);
    return port;
  };
  const starts = new Map<Id, Port>();
  const loners = new Map<Id, number>();
  const portDx = (atom: Atom, partners: Id[], shift: number): number => {
    const at = partners.filter((p) => atomOf.get(p) === atom).map((p) => atom.members.indexOf(p)).sort((a, b) => a - b);
    const last = at.at(-1)!;
    return at.length > 1 ? centre(last) - CARD_W / 2 - PARTNER_GAP / 2 : centre(last) + shift;
  };
  const placePorts = new Map<Port, () => number>();
  for (const u of unions) {
    const partners = partnersIn(kin, u.id, tree);
    const children = childrenIn(kin, u.id, tree);
    let atom: Atom;
    let where: () => number;
    if (partners.length === 0) {
      atom = thin(Math.min(...children.map((c) => row.get(c)!)) - 1);
      const holder = atom;
      where = () => holder.width / 2;
      inRow(atom.row); // the row may hold nobody else
      thinAtoms(rows, atom);
    } else {
      // Partners on two rows: the union hangs from the lower one.
      const lowest = partners.reduce((a, b) => (row.get(b)! > row.get(a)! ? b : a));
      atom = atomOf.get(lowest)!;
      const alone = partners.filter((p) => atomOf.get(p) === atom).length === 1;
      const nth = alone ? (loners.get(lowest) ?? 0) : 0;
      if (alone) loners.set(lowest, nth + 1);
      const holder = atom;
      where = () => portDx(holder, partners, nth === 0 ? 0 : (nth % 2 ? 1 : -1) * Math.ceil(nth / 2) * 34);
    }
    const port = addPort(u.id, atom, where());
    placePorts.set(port, where);
    starts.set(u.id, port);
    // Children further down are reached by one line that passes each row in between.
    let from = port;
    let waiting = children;
    for (let r = atom.row + 1; waiting.length > 0; r++) {
      const here = waiting.filter((c) => row.get(c)! <= r);
      waiting = waiting.filter((c) => row.get(c)! > r);
      for (const c of here) {
        const a = atomOf.get(c)!;
        const target: Target = { atom: a, dx: centre(a.members.indexOf(c)), person: c };
        from.targets.push(target);
        a.up.push({ port: from, target });
      }
      if (waiting.length > 0) {
        const pass = thin(r);
        thinAtoms(rows, pass);
        const target: Target = { atom: pass, dx: THIN / 2, person: null };
        from.targets.push(target);
        pass.up.push({ port: from, target });
        from = addPort(u.id, pass, THIN / 2);
        placePorts.set(from, () => THIN / 2);
      }
    }
  }

  // --- order ---
  const pushed = new Set<Atom>(rows.flat());
  const thins = rows.map((r) => r ?? []).flat();
  rows.length = 0;
  pushed.clear();
  const started = new Set<Atom>();
  const append = (a: Atom) => {
    if (pushed.has(a)) return;
    pushed.add(a);
    inRow(a.row).push(a);
  };
  const open = new Set<Port>();
  const visitPort = (port: Port) => {
    if (open.has(port)) return;
    open.add(port);
    visit(port.atom);
    const isEdge = (t: Target, first: boolean) => {
      const at = t.person ? t.atom.members.indexOf(t.person) : 0;
      const others = t.atom.up.some((l) => l.port !== port);
      return others && (first ? at > 0 : at < t.atom.members.length - 1);
    };
    // Someone married into another family stands on that family's side.
    const targets = [...port.targets.filter((t) => isEdge(t, true)), ...port.targets.filter((t) => !isEdge(t, true) && !isEdge(t, false)), ...port.targets.filter((t) => !isEdge(t, true) && isEdge(t, false))];
    for (const t of targets) {
      if (started.has(t.atom)) append(t.atom);
      else visit(t.atom);
    }
  };
  const visit = (a: Atom) => {
    if (started.has(a)) return;
    started.add(a);
    const ups = [...a.up].sort((x, y) => x.target.dx - y.target.dx);
    for (const l of ups) visitPort(l.port);
    append(a);
    for (const p of a.down) visitPort(p);
  };
  // From the youngest generation up: whoever has most ancestors sets the middle.
  const all = [...new Set([...atomOf.values(), ...thins])];
  for (const a of all.sort((x, y) => y.row - x.row || y.up.length - x.up.length)) visit(a);
  for (let r = 0; r < rows.length; r++) inRow(r);
  const number = () => rows.forEach((r) => r.forEach((a, i) => (a.index = i)));
  number();
  const refresh = (a: Atom) => {
    for (const p of a.down) p.dx = placePorts.get(p)!();
    for (const l of a.up) if (l.target.person) l.target.dx = centre(a.members.indexOf(l.target.person));
  };
  untangle(rows, number, refresh);

  // --- coordinates ---
  const gapBetween = (a: Atom, b: Atom) => {
    if (a.thin && b.thin) return LANE;
    if (a.thin || b.thin) return SIBLING_GAP;
    return a.up.some((l) => b.up.some((m) => m.port === l.port)) ? SIBLING_GAP : FAMILY_GAP;
  };
  straighten(rows, gapBetween);

  // --- heights ---
  const min = Math.min(...rows.flat().map((a) => a.x));
  const max = Math.max(...rows.flat().map((a) => a.x + a.width));
  for (const a of rows.flat()) a.x += left - min;
  const places = new Map<Id, UnionPlace>();
  let y = 0;
  let bottom = 0;
  rows.forEach((atoms, r) => {
    const empty = atoms.every((a) => a.thin) && r === 0;
    const base = empty ? 0 : y + CARD_H;
    if (!empty) bottom = base;
    for (const a of atoms) a.members.forEach((id, i) => out.people.set(id, { x: a.x + i * (CARD_W + PARTNER_GAP), y }));
    // Partners apart from each other: a line under the cards, one height each.
    let under = 0;
    for (const a of atoms) {
      let nth = 0;
      for (const p of a.down) {
        if (a.thin) continue;
        const at = partnersIn(kin, p.union, tree).filter((id) => atomOf.get(id) === a).map((id) => a.members.indexOf(id)).sort((m, n) => m - n);
        const apart = at.length > 1 && at[1]! - at[0]! > 1;
        const split = partnersIn(kin, p.union, tree).length > at.length;
        const drop = apart || split ? 16 + 11 * nth++ : null;
        under = Math.max(under, nth);
        places.set(p.union, {
          x: a.x + p.dx,
          y: drop !== null ? base + drop : at.length > 1 ? y + CARD_H / 2 : base + 14,
          under: drop !== null ? base + drop : null,
          lanes: [],
        });
      }
    }
    for (const a of atoms) if (a.thin) for (const p of a.down) if (starts.get(p.union) === p) places.set(p.union, { x: a.x + p.dx, y: empty ? 8 : y + CARD_H / 2, under: null, lanes: [] });

    const lanes = assignLanes(atoms.flatMap((a) => a.down).filter((p) => p.targets.length > 0));
    const first = base + 34 + (under > 0 ? 8 + 11 * under : 0);
    for (const [port, lane] of lanes.of) {
      const place = places.get(port.union)!;
      const start = starts.get(port.union) === port;
      const pass = port.targets.find((t) => !t.person);
      place.lanes.push({
        y: first + lane * LANE,
        from: start ? { x: place.x, y: place.y } : { x: port.atom.x + port.dx, y: base },
        children: port.targets.flatMap((t) => (t.person ? [t.person] : [])),
        pass: pass ? { x: pass.atom.x + pass.dx, y: 0 } : null,
      });
    }
    y = Math.max(base + ROW_GAP, first + Math.max(0, lanes.count - 1) * LANE + 34);
    if (empty) y = Math.max(46, first - base + lanes.count * LANE + 12);
    // A passing line goes on through the next row.
    for (const [port] of lanes.of) {
      const last = places.get(port.union)!.lanes.at(-1)!;
      if (last.pass) last.pass = { x: last.pass.x, y: y + CARD_H };
    }
  });
  for (const [id, place] of places) out.unions.set(id, place);
  return { width: max - min, height: bottom };
}

function thinAtoms(rows: Atom[][], atom: Atom) {
  (rows[atom.row] ??= []).push(atom);
}

/** Lines crossed between two blocks standing in this order. */
function crossings(a: Atom, b: Atom): number {
  let n = 0;
  for (const p of a.up) for (const q of b.up) if (p.port !== q.port && before(q.port, p.port)) n++;
  for (const p of a.down) for (const q of b.down) for (const s of p.targets) for (const t of q.targets) if (before(t, s)) n++;
  return n;
}
/** Lines a block crosses with itself. */
function selfCrossings(a: Atom): number {
  let n = 0;
  for (const p of a.up) for (const q of a.up) if (p.target.dx < q.target.dx && p.port !== q.port && before(q.port, p.port)) n++;
  for (const p of a.down) for (const q of a.down) if (p.dx < q.dx) for (const s of p.targets) for (const t of q.targets) if (before(t, s)) n++;
  return n;
}
const before = (a: { atom: Atom; dx: number }, b: { atom: Atom; dx: number }) => a.atom.index < b.atom.index || (a.atom === b.atom && a.dx < b.dx);

/** All crossings of the drawing. */
function total(rows: Atom[][]): number {
  let n = 0;
  for (const row of rows) {
    // Lines of one family never count against each other: they are listed in order.
    const edges = row.flatMap((a) => [...a.down].sort((p, q) => p.dx - q.dx).flatMap((p) => p.targets.map((t) => t.atom.index * 10000 + t.dx).sort((s, t) => s - t)));
    // Inversions, by merge sort.
    const count = (list: number[]): number[] => {
      if (list.length < 2) return list;
      const mid = list.length >> 1;
      const l = count(list.slice(0, mid));
      const r = count(list.slice(mid));
      const merged: number[] = [];
      for (let i = 0, j = 0; i < l.length || j < r.length; ) {
        if (j >= r.length || (i < l.length && l[i]! <= r[j]!)) merged.push(l[i++]!);
        else {
          merged.push(r[j++]!);
          n += l.length - i;
        }
      }
      return merged;
    };
    count(edges);
  }
  return n;
}

/** Reorders each row to cross fewer lines. Without anything to gain, the first order (by birth) stays. */
function untangle(rows: Atom[][], number: () => void, refresh: (a: Atom) => void) {
  const swap = () => {
    for (let round = 0; round < 20; round++) {
      let better = false;
      for (const row of rows) {
        for (let i = 0; i + 1 < row.length; i++) {
          const a = row[i]!;
          const b = row[i + 1]!;
          if (crossings(a, b) > crossings(b, a)) {
            row[i] = b;
            row[i + 1] = a;
            b.index = i;
            a.index = i + 1;
            better = true;
          }
        }
        for (const a of row) {
          if (a.members.length < 2 || a.up.length + a.down.length < 2) continue;
          const now = selfCrossings(a);
          if (now === 0) continue;
          a.members.reverse();
          refresh(a);
          if (selfCrossings(a) < now) better = true;
          else {
            a.members.reverse();
            refresh(a);
          }
        }
      }
      if (!better) return;
    }
  };
  const save = () => rows.map((r) => r.map((a) => ({ a, members: [...a.members] })));
  const restore = (s: ReturnType<typeof save>) => {
    s.forEach((r, i) => (rows[i] = r.map(({ a, members }) => ((a.members = [...members]), a))));
    number();
    rows.flat().forEach(refresh);
  };
  swap();
  let best = save();
  let least = total(rows);
  for (let round = 0; round < 10 && least > 0; round++) {
    for (const down of [true, false]) {
      const order = rows.map((_, i) => i);
      for (const r of down ? order : order.reverse()) {
        const row = rows[r]!;
        const key = new Map<Atom, number>();
        let last = -1;
        for (const a of row) {
          const seen = down ? a.up.map((l) => l.port.atom.index + l.port.dx / (l.port.atom.width + 1)) : a.down.flatMap((p) => p.targets.map((t) => t.atom.index + t.dx / (t.atom.width + 1)));
          if (seen.length) last = seen.reduce((s, v) => s + v, 0) / seen.length;
          key.set(a, last);
        }
        row.sort((a, b) => key.get(a)! - key.get(b)! || a.index - b.index);
        row.forEach((a, i) => (a.index = i));
      }
      swap();
      const n = total(rows);
      if (n < least) {
        least = n;
        best = save();
      }
    }
  }
  restore(best);
}

/** Pulls blocks over their children and under their parents, keeping their order and gaps. */
function straighten(rows: Atom[][], gap: (a: Atom, b: Atom) => number) {
  const offsets = rows.map((row) => {
    let x = 0;
    return row.map((a, i) => {
      if (i > 0) x += row[i - 1]!.width + gap(row[i - 1]!, a);
      return x;
    });
  });
  rows.forEach((row, r) => row.forEach((a, i) => (a.x = offsets[r]![i]! - (offsets[r]!.at(-1)! + row.at(-1)!.width) / 2)));
  const middle = (p: Port) => p.targets.reduce((s, t) => s + t.atom.x + t.dx, 0) / p.targets.length;
  const settle = (r: number) => {
    const row = rows[r]!;
    // Least squares under "each block right of the previous one": pool adjacent violators.
    const pools: Array<{ sum: number; weight: number; from: number }> = [];
    row.forEach((a, i) => {
      let sum = 0;
      let weight = 0;
      const pull = (x: number, w: number) => {
        sum += x * w;
        weight += w;
      };
      for (const { port, target } of a.up) {
        const at = port.atom.x + port.dx;
        pull(a.x + at - middle(port), a.thin ? 4 : 1);
        pull(at - target.dx, 0.02);
      }
      for (const p of a.down) if (p.targets.length) pull(a.x + middle(p) - (a.x + p.dx), a.thin ? 4 : 1.4);
      if (weight === 0) pull(a.x, 0.01);
      sum -= offsets[r]![i]! * weight;
      pools.push({ sum, weight, from: i });
      while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.weight >= pools.at(-1)!.sum / pools.at(-1)!.weight) {
        const last = pools.pop()!;
        pools.at(-1)!.sum += last.sum;
        pools.at(-1)!.weight += last.weight;
      }
    });
    pools.forEach((p, k) => {
      const until = pools[k + 1]?.from ?? row.length;
      for (let i = p.from; i < until; i++) row[i]!.x = p.sum / p.weight + offsets[r]![i]!;
    });
  };
  const rounds = rows.flat().length > 1500 ? 60 : 160;
  for (let i = 0; i < rounds; i++) {
    for (let r = 0; r < rows.length; r++) settle(r);
    for (let r = rows.length - 1; r >= 0; r--) settle(r);
  }
  for (const a of rows.flat()) a.x = Math.round(a.x);
}

/** Gives overlapping horizontal lines a height each. */
function assignLanes(ports: Port[]): { of: Map<Port, number>; count: number } {
  const spans = ports.map((port) => {
    const xs = [port.atom.x + port.dx, ...port.targets.map((t) => t.atom.x + t.dx)];
    return { port, from: Math.min(...xs), to: Math.max(...xs) };
  });
  const of = new Map<Port, number>();
  const ends: number[] = [];
  for (const s of spans.sort((a, b) => a.from - b.from || a.to - b.to)) {
    // A line straight down needs no height of its own.
    let lane = s.to - s.from < 2 ? 0 : ends.findIndex((e) => e < s.from - 10);
    if (lane < 0) lane = ends.length;
    if (s.to - s.from >= 2) ends[lane] = s.to;
    of.set(s.port, lane);
  }
  return { of, count: Math.max(1, ends.length) };
}
