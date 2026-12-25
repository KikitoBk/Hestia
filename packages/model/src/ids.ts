import type { Id, Item, Journey, Person, Register, Same, Source, Step, Union } from './types';

export const newId = (): Id => crypto.randomUUID();

/** A child link's id says what it links, so the same link cannot exist twice. */
export const childId = (union: Id, child: Id): Id => `${union}.${child}`;

export const blankPerson = (init: Partial<Person> = {}): Person => ({
  id: newId(),
  kind: 'person',
  given: '',
  surname: '',
  usedName: '',
  sex: '',
  birth: { date: '', place: '' },
  death: { date: '', place: '' },
  dead: false,
  job: '',
  facts: [],
  portrait: null,
  ...init,
});

export const blankUnion = (init: Partial<Union> = {}): Union => ({
  id: newId(),
  kind: 'union',
  partners: [],
  type: 'marriage',
  start: { date: '', place: '' },
  end: '',
  endDate: '',
  ...init,
});

export const blankItem = (init: Partial<Item> & Pick<Item, 'type'>): Item => ({
  id: newId(),
  kind: 'item',
  target: null,
  spot: null,
  title: '',
  text: '',
  url: '',
  blob: null,
  thumb: null,
  mime: '',
  size: 0,
  w: 0,
  h: 0,
  order: Date.now(),
  ...init,
});

export const blankStep = (init: Partial<Step> = {}): Step => ({ id: newId(), date: '', place: '', text: '', at: null, ...init });
export const blankJourney = (init: Partial<Journey> & Pick<Journey, 'person'>): Journey => ({ id: newId(), kind: 'journey', title: '', steps: [], order: Date.now(), ...init });

export const makeSource = (tree: Id, title: string, order: number): Source => ({ id: `source.${tree}`, kind: 'source', tree, title, order });
/** The same pair is one record, whichever way it was said. */
export const makeSame = (a: Id, b: Id, yes = true): Same => {
  const people: [Id, Id] = a < b ? [a, b] : [b, a];
  return { id: `same.${people.join('.')}`, kind: 'same', people, yes };
};
export const putId = (person: Id): Id => `put.${person}`;

export const blankRegister = (init: Partial<Register> = {}): Register => ({ id: newId(), kind: 'register', title: '', type: 'census', url: '', place: '', date: '', pages: null, order: Date.now(), ...init });
/** One per page, and one per person and census: said twice, it is still one thing. */
export const leafId = (register: Id, page: number): Id => `leaf.${register}.${page}`;
export const searchId = (person: Id, year: number): Id => `search.${person}.${year}`;
