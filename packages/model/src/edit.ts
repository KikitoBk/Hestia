import { blankUnion, childId } from './ids';
import { ancestors, contents, descendants, outermost, readKin, type Kin } from './kin';
import type { Change, ChildLink, Id, Nature, Person, Rec, Recs, Spot, Union } from './types';

/** Collects writes over one version of the tree, as a single undoable step. */
export class Draft {
  private readonly touched = new Map<Id, Rec | null>();
  constructor(readonly base: Recs) {}
  get(id: Id): Rec | undefined {
    return (this.touched.has(id) ? this.touched.get(id) : this.base.get(id)) ?? undefined;
  }
  put(rec: Rec): void {
    this.touched.set(rec.id, rec);
  }
  drop(id: Id): void {
    this.touched.set(id, null);
  }
  /** The tree with these writes in. */
  now(): Recs {
    return apply(this.base, this.changes());
  }
  changes(): Change[] {
    return [...this.touched].flatMap(([id, after]) => {
      const before = this.base.get(id) ?? null;
      return before === after ? [] : [{ id, before, after }];
    });
  }
}

export function apply(recs: Recs, changes: readonly Change[]): Recs {
  const next = new Map(recs);
  for (const c of changes) {
    if (c.after) next.set(c.id, c.after);
    else next.delete(c.id);
  }
  return next;
}
export const invert = (changes: readonly Change[]): Change[] => changes.map((c) => ({ id: c.id, before: c.after, after: c.before }));

export type Role = 'alone' | 'parent' | 'partner' | 'child' | 'sibling';

export interface JoinOptions {
  /** Child: the union it comes from; null = a new one, whose other parent is unknown. */
  union?: Id | null;
  /** Partner: details of the union. */
  details?: Partial<Pick<Union, 'type' | 'start'>>;
  /** Partner: also the missing parent of the children had with someone unknown. */
  adoptChildren?: boolean;
  nature?: Nature;
}

const link = (union: Id, child: Id, nature: Nature = 'birth'): ChildLink => ({ id: childId(union, child), kind: 'child', union, child, nature });

/** The union that can still take a parent for this person, if any. */
export const openOrigin = (kin: Kin, person: Id): Union | undefined =>
  kin.origins(person).map((l) => kin.union(l.union)!).find((u) => u.partners.length < 2);
/** The union of a person whose other partner is unknown. */
export const halfUnion = (kin: Kin, person: Id): Union | undefined => kin.unionsOf(person).find((u) => u.partners.length === 1);

/** Links a person (new or already there) to another one. */
export function join(draft: Draft, other: Person, role: Role, from: Id | null, options: JoinOptions = {}): void {
  if (!draft.get(other.id)) {
    // Next to someone who was moved, not where they would have been.
    const near = from ? draft.get(from) : undefined;
    draft.put(near?.kind === 'person' && near.shift ? { ...other, shift: near.shift } : other);
  }
  if (role === 'alone' || !from) return;
  const kin = readKin(draft.now());
  if (role === 'parent') {
    const open = openOrigin(kin, from);
    if (open) draft.put({ ...open, partners: [...open.partners, other.id] });
    else {
      const extra = kin.origins(from).length > 0;
      const union = blankUnion({ partners: [other.id] });
      draft.put(union);
      draft.put(link(union.id, from, options.nature ?? (extra ? 'adoption' : 'birth')));
    }
  } else if (role === 'partner') {
    const half = options.adoptChildren ? halfUnion(kin, from) : undefined;
    draft.put(half ? { ...half, ...options.details, partners: [from, other.id] } : blankUnion({ ...options.details, partners: [from, other.id] }));
  } else if (role === 'child') {
    let union = options.union ? kin.union(options.union) : options.union === null ? undefined : kin.unionsOf(from).at(-1);
    if (!union) {
      union = halfUnion(kin, from) ?? blankUnion({ partners: [from] });
      draft.put(union);
    }
    // Someone who already has parents gets these as a second set.
    draft.put(link(union.id, other.id, options.nature ?? (kin.origins(other.id).length > 0 ? 'adoption' : 'birth')));
  } else {
    let union = kin.origins(from)[0]?.union;
    if (!union) {
      const parents = blankUnion();
      draft.put(parents);
      draft.put(link(parents.id, from));
      union = parents.id;
    }
    draft.put(link(union, other.id, options.nature));
  }
}

/** Whether an existing person can take that place without becoming their own ancestor. */
export function canJoin(kin: Kin, other: Id, role: Role, from: Id | null): boolean {
  if (role === 'alone' || !from || other === from) return false;
  if (role === 'parent') return !descendants(kin, from).has(other) && !kin.parents(from).includes(other);
  if (role === 'child') return !ancestors(kin, from).has(other) && !kin.children(from).includes(other);
  if (role === 'partner') return !kin.unionsOf(from).some((u) => u.partners.includes(other));
  return (
    !kin.siblings(from).includes(other) &&
    !ancestors(kin, from).has(other) &&
    !descendants(kin, from).has(other) &&
    // One set of parents each: a second one is an adoption, made from "parent".
    kin.origins(other).length === 0
  );
}

function dropItems(draft: Draft, kin: Kin, target: Id) {
  for (const i of contents(kin, target)) draft.drop(i.id);
}

/** Whether an item can go there: not where it already is, nor a folder into itself. */
export function canMove(kin: Kin, id: Id, target: Id): boolean {
  const item = kin.item(id);
  return item !== undefined && item.target !== target && id !== target && !contents(kin, id).some((i) => i.id === target);
}

/** Puts an item in a page or a folder, or on the board (`target` null, with a spot). */
export function moveItem(draft: Draft, id: Id, target: Id | null, spot: Spot | null = null, order = Date.now()): void {
  const kin = readKin(draft.now());
  const item = kin.item(id);
  if (!item || (target !== null && !canMove(kin, id, target))) return;
  const owner = outermost(kin, item).target;
  draft.put({ ...item, target, spot: target === null ? spot : null, order });
  const after = readKin(draft.now());
  if (outermost(after, after.item(id)!).target !== owner) dropPortraits(draft, after, id);
}

/** Deletes an item, and what it holds if it is a folder. */
export function removeItem(draft: Draft, id: Id): void {
  const kin = readKin(draft.now());
  dropPortraits(draft, kin, id);
  dropItems(draft, kin, id);
  draft.drop(id);
}
/** Nobody keeps as portrait a picture that is no longer in their page. */
function dropPortraits(draft: Draft, kin: Kin, id: Id) {
  const gone = new Set([id, ...contents(kin, id).map((i) => i.id)]);
  for (const p of kin.people) if (p.portrait && gone.has(p.portrait)) draft.put({ ...p, portrait: null });
}

/** A union is only worth keeping while it ties at least two people together. */
function tidyUnion(draft: Draft, id: Id) {
  const kin = readKin(draft.now());
  const union = kin.union(id);
  if (!union) return;
  const children = kin.childrenOf(id);
  if (union.partners.length + children.length >= 2) return;
  for (const c of children) {
    dropItems(draft, kin, c.id);
    draft.drop(c.id);
  }
  dropItems(draft, kin, id);
  draft.drop(id);
}

export function removePerson(draft: Draft, id: Id): void {
  const kin = readKin(draft.now());
  const origins = kin.origins(id);
  const unions = kin.unionsOf(id);
  dropItems(draft, kin, id);
  for (const j of kin.journeysOf(id)) removeJourney(draft, j.id);
  for (const r of draft.now().values()) if (r.kind === 'search' && r.person === id) draft.drop(r.id);
  for (const l of origins) {
    dropItems(draft, kin, l.id);
    draft.drop(l.id);
  }
  for (const u of unions) draft.put({ ...u, partners: u.partners.filter((p) => p !== id) });
  draft.drop(id);
  for (const u of [...origins.map((l) => l.union), ...unions.map((u) => u.id)]) tidyUnion(draft, u);
}

/** Takes one partner out of a union. The children stay with the other one. */
export function removePartner(draft: Draft, id: Id, person: Id): void {
  const union = draft.get(id);
  if (union?.kind !== 'union') return;
  draft.put({ ...union, partners: union.partners.filter((p) => p !== person) });
  tidyUnion(draft, id);
}

export function removeChildLink(draft: Draft, id: Id): void {
  const kin = readKin(draft.now());
  const l = draft.get(id);
  if (l?.kind !== 'child') return;
  dropItems(draft, kin, id);
  draft.drop(id);
  tidyUnion(draft, l.union);
}

/** Deletes a journey and its documents. */
export function removeJourney(draft: Draft, id: Id): void {
  dropItems(draft, readKin(draft.now()), id);
  draft.drop(id);
}
