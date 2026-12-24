import { isJoined, newId, type Change, type Id, type Rec } from '@hestia/model';

export interface TreeInfo {
  id: Id;
  title: string;
  createdAt: string;
  /** Last time a backup file was made. */
  savedAt: string | null;
  /** It was taken into Alvéa: that copy is the one that goes on. */
  alvea?: boolean;
  /** It shows other trees together, and holds nobody itself. */
  joined?: boolean;
}

/**
 * Where trees are kept. The interface only knows this: moving to an account, a
 * server or Alvéa's own database means writing another one of these.
 */
export interface Storage {
  /** False when nothing outlives this page (a preview, private browsing…). */
  readonly lasting: boolean;
  trees(): Promise<TreeInfo[]>;
  putTree(tree: TreeInfo): Promise<void>;
  /** A new tree, with these records in it. */
  /** `people`: how many it shows, when that is not how many it holds. */
  create(title: string, recs: readonly Rec[], people?: number): Promise<TreeInfo>;
  dropTree(id: Id): Promise<void>;
  load(tree: Id): Promise<Rec[]>;
  /** `people`: how many a joined tree shows, which its own records do not say. */
  write(tree: Id, changes: readonly Change[], people?: number): Promise<void>;
  /** Told when one of these trees changes elsewhere than here. Other tabs tell each other by themselves (store.ts). */
  follow?(trees: readonly Id[], onChange: (tree: Id) => void): void;
  /** Goes to another tree, where that is more than loading it. */
  go?(tree: Id): void;
  getFile(key: string): Promise<Blob | null>;
  /** Keeps a file and names it. `of`: the file it is a small picture of. */
  putFile(file: Blob, of?: string): Promise<string>;
  /** Forgets files no item of any tree refers to any more. */
  sweep(): Promise<void>;
}

const ask = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
const done = (t: IDBTransaction) =>
  new Promise<void>((ok, no) => {
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => no(t.error);
  });

const DAY = 86_400_000;

const freshTree = (title: string, recs: readonly Rec[]): TreeInfo => ({ id: newId(), title, createdAt: new Date().toISOString(), savedAt: null, ...(isJoined(recs) ? { joined: true } : {}) });
const added = (recs: readonly Rec[]): Change[] => recs.map((r) => ({ id: r.id, before: null, after: r }));

class DeviceStorage implements Storage {
  readonly lasting = true;
  constructor(private readonly db: IDBDatabase) {}

  static open(): Promise<DeviceStorage> {
    return new Promise((ok, no) => {
      const r = indexedDB.open('hestia', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('trees', { keyPath: 'id' });
        // Key: [tree, record]. One record a row, so a change writes only what it touches.
        r.result.createObjectStore('records');
        r.result.createObjectStore('files');
      };
      r.onsuccess = () => {
        // A newer version in another tab must not wait for this one.
        r.result.onversionchange = () => r.result.close();
        ok(new DeviceStorage(r.result));
      };
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('blocked'));
    });
  }

  async trees() {
    const all = await ask<TreeInfo[]>(this.db.transaction('trees').objectStore('trees').getAll());
    return all.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  }
  async putTree(tree: TreeInfo) {
    const t = this.db.transaction('trees', 'readwrite');
    t.objectStore('trees').put(tree);
    await done(t);
  }
  async create(title: string, recs: readonly Rec[]) {
    const tree = freshTree(title, recs);
    await this.putTree(tree);
    await this.write(tree.id, added(recs));
    return tree;
  }
  private range(tree: Id) {
    return IDBKeyRange.bound([tree], [tree, []]);
  }
  async dropTree(id: Id) {
    const t = this.db.transaction(['trees', 'records'], 'readwrite');
    t.objectStore('trees').delete(id);
    t.objectStore('records').delete(this.range(id));
    await done(t);
  }
  load(tree: Id) {
    return ask<Rec[]>(this.db.transaction('records').objectStore('records').getAll(this.range(tree)));
  }
  async write(tree: Id, changes: readonly Change[]) {
    const t = this.db.transaction('records', 'readwrite');
    const s = t.objectStore('records');
    for (const c of changes) {
      if (c.after) s.put(c.after, [tree, c.id]);
      else s.delete([tree, c.id]);
    }
    // Nothing more to add: said now, it is kept even if the page closes this instant.
    t.commit();
    await done(t);
  }
  async getFile(key: string) {
    const row = await ask<{ blob: Blob } | undefined>(this.db.transaction('files').objectStore('files').get(key));
    return row?.blob ?? null;
  }
  async putFile(blob: Blob) {
    const key = newId();
    const t = this.db.transaction('files', 'readwrite');
    t.objectStore('files').put({ blob, at: Date.now() }, key);
    await done(t);
    return key;
  }
  async sweep() {
    const t = this.db.transaction(['records', 'files'], 'readwrite');
    const used = new Set<string>();
    for (const r of await ask<Rec[]>(t.objectStore('records').getAll())) {
      if (r.kind === 'item') for (const k of [r.blob, r.thumb]) if (k) used.add(k);
    }
    const cursor = t.objectStore('files').openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      // Recent ones may belong to another tab, which has not written its item yet or can still undo.
      if (!used.has(String(c.key)) && Date.now() - (c.value as { at: number }).at > DAY) c.delete();
      c.continue();
    };
    await done(t);
  }
}

/** Everything in memory: the page sent to the family, or a browser that keeps nothing. */
export class PageStorage implements Storage {
  readonly lasting = false;
  private readonly all = new Map<Id, { info: TreeInfo; recs: Map<Id, Rec> }>();
  constructor(private readonly files = new Map<string, Blob>()) {}
  async trees() {
    return [...this.all.values()].map((t) => t.info);
  }
  async putTree(info: TreeInfo) {
    this.all.set(info.id, { info, recs: this.all.get(info.id)?.recs ?? new Map() });
  }
  async create(title: string, recs: readonly Rec[]) {
    const tree = freshTree(title, recs);
    await this.putTree(tree);
    await this.write(tree.id, added(recs));
    return tree;
  }
  async dropTree(id: Id) {
    this.all.delete(id);
  }
  async load(tree: Id) {
    return [...(this.all.get(tree)?.recs.values() ?? [])];
  }
  async write(tree: Id, changes: readonly Change[]) {
    const recs = this.all.get(tree)?.recs;
    for (const c of changes) {
      if (c.after) recs?.set(c.id, c.after);
      else recs?.delete(c.id);
    }
  }
  async getFile(key: string) {
    return this.files.get(key) ?? null;
  }
  async putFile(file: Blob) {
    const key = newId();
    this.files.set(key, file);
    return key;
  }
  async sweep() {}
}

export const openDevice = (): Promise<Storage> => DeviceStorage.open();
export async function openStorage(): Promise<Storage> {
  try {
    return await openDevice();
  } catch {
    return new PageStorage();
  }
}
