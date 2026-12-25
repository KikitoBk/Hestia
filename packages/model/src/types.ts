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
  /** Moved by hand on the board: how far from the place the tree gives. */
  shift?: { x: number; y: number } | null;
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
  /** Person, union, child link or journey it documents, or the folder it is in; null when it sits on the board. */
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
  /** Cut out of a register: where it comes from, told in full so that it holds without the register. */
  origin?: Origins;
}

/** A page of a register read online. */
export interface Origins {
  register: Id | null;
  /** The register's name when it was cut. */
  title: string;
  page: number | null;
  url: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Where a place named in the tree is. One per name: put right once, it is right everywhere. */
export interface Place extends GeoPoint {
  id: Id;
  kind: 'place';
  name: string;
  /** Picked among several places of that name: to be checked by someone. */
  unsure: boolean;
}

export interface Step extends Moment {
  id: Id;
  text: string;
  /** Put on the map by hand, or read from a file. Otherwise the name of the place says where. */
  at: GeoPoint | null;
}

/** Where someone went, date by date: a war, a voyage… */
export interface Journey {
  id: Id;
  kind: 'journey';
  person: Id;
  title: string;
  /** In the order they were written; read in the order of time by itinerary.ts. */
  steps: Step[];
  order: number;
}

/** In a joined tree (merge.ts): one of the trees it shows together. */
export interface Source {
  id: Id;
  kind: 'source';
  tree: Id;
  /** Its name when it was last seen, for when it is gone. */
  title: string;
  order: number;
}
/** In a joined tree: two people of two trees are the same one, or were said not to be. */
export interface Same {
  id: Id;
  kind: 'same';
  people: [Id, Id];
  yes: boolean;
}
/** In a joined tree: where someone's card was put. Their own tree keeps its own. */
export interface Put {
  id: Id;
  kind: 'put';
  person: Id;
  shift: { x: number; y: number };
}

export type RegisterType = 'census' | 'civil' | 'other';

/** A register read online, page after page: a census, the births of a village… */
export interface Register {
  id: Id;
  kind: 'register';
  title: string;
  type: RegisterType;
  url: string;
  place: string;
  /** A date of when.ts: the year of a census, the span of a parish book. */
  date: string;
  /** How many pages it has, when known. */
  pages: number | null;
  order: number;
}

export type LeafState = 'seen' | 'again' | 'found';
/** What was made of one page of a register. */
export interface Leaf {
  id: Id;
  kind: 'leaf';
  register: Id;
  page: number;
  state: LeafState;
  /** Names seen there, or anything else to remember. */
  text: string;
  /** Its own address, on the sites that give one to each page. */
  url: string;
}

/** Someone looked for in one census. Not there at all: not looked for yet. */
export interface Search {
  id: Id;
  kind: 'search';
  person: Id;
  year: number;
  found: boolean;
  register: Id | null;
  page: number | null;
}

export type Rec = Person | Union | ChildLink | Item | Place | Journey | Source | Same | Put | Register | Leaf | Search;
/** One whole tree: every record by id. Never changed in place. */
export type Recs = ReadonlyMap<Id, Rec>;

/** One written step: what each record was and becomes (null = absent). Enough to undo it. */
export interface Change {
  id: Id;
  before: Rec | null;
  after: Rec | null;
}
