export type Id = string;

export type Sex = 'f' | 'm' | '';

/** Something that happened. `date` is written by when.ts; both are empty when unknown. */
export interface Moment {
  date: string;
  place: string;
}

/** Anything the fixed fields do not cover: baptism, residence, military service… */
export interface Fact extends Moment {
  id: Id;
  label: string;
  text: string;
}

export interface Person {
  id: Id;
  kind: 'person';
  given: string;
  /** Name at birth: the one that runs through the tree. */
  surname: string;
  /** Name in use, when it differs (after a marriage…). */
  usedName: string;
  sex: Sex;
  birth: Moment;
  death: Moment;
  /** Known to be dead even without a date. */
  dead: boolean;
  job: string;
  facts: Fact[];
  /** The image item shown as portrait. */
  portrait: Id | null;
}

export type UnionType = 'marriage' | 'pacs' | 'couple';
export type UnionEnd = '' | 'divorce' | 'separation';

/** A couple, and the family that comes from it. It exists by itself so that it can carry documents. */
export interface Union {
  id: Id;
  kind: 'union';
  /** Two, one (the other is unknown) or none (brothers and sisters whose parents are unknown). */
  partners: Id[];
  type: UnionType;
  start: Moment;
  end: UnionEnd;
  endDate: string;
}

export type Nature = 'birth' | 'adoption' | 'foster' | 'step';

/** A person is the child of a union. */
export interface ChildLink {
  id: Id;
  kind: 'child';
  union: Id;
  child: Id;
  nature: Nature;
}

export type ItemType = 'note' | 'image' | 'pdf' | 'file' | 'link' | 'folder';

/** Place on the board of an item that belongs to nobody. */
export interface Spot {
  /** Distance to the person it was put next to (its top-left corner), or to the origin. */
  x: number;
  y: number;
  w: number;
  h: number;
  near: Id | null;
}

/** A note, picture, document, link, or a folder of them: in someone's page, a union's, a child link's, a folder, or free on the board. */
export interface Item {
  id: Id;
  kind: 'item';
  type: ItemType;
  /** Person, union or child link it documents, or the folder it is in; null when it sits on the board. */
  target: Id | null;
  spot: Spot | null;
  title: string;
  text: string;
  url: string;
  /** Keys in the file store. */
  blob: string | null;
  thumb: string | null;
  mime: string;
  /** Name of the file it came from, with its extension. */
  file?: string;
  size: number;
  /** Picture size in pixels. */
  w: number;
  h: number;
  order: number;
}

export type Rec = Person | Union | ChildLink | Item;
/** One whole tree: every record by id. Never changed in place. */
export type Recs = ReadonlyMap<Id, Rec>;

/** One written step: what each record was and becomes (null = absent). Enough to undo it. */
export interface Change {
  id: Id;
  before: Rec | null;
  after: Rec | null;
}
