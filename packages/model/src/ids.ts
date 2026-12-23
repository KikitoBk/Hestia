import type { Id, Item, Journey, Person, Step, Union } from './types';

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
