import { isJoined, type Change, type Id, type Item, type Rec } from '@hestia/model';
import type { Storage, TreeInfo } from './storage';

/**
 * Hestia inside another app of the same site (Alvéa), in a frame. The other
 * app keeps the tree and its files, and shows its own way back; Hestia is the
 * same as alone. This file is the whole contract between the two: the page
 * around puts a HestiaHost on its window before it opens the frame.
 */
export interface HestiaHost {
  /** Bumped when this contract changes in a way the other side must know. */
  version: 2;
  tree: { id: Id; title: string; createdAt: string };
  /** To look at only. */
  locked: boolean;
  /** A tree kept by Hestia itself on this device, to bring in if this one is empty. */
  take: Id | null;
  load(): Promise<Rec[]>;
  /** One step of the person. `now`: what the whole tree comes to after it. */
  write(changes: readonly Change[], now: TreeSummary): Promise<void>;
  /** What others, or other devices, changed. */
  watch(onChange: (changes: Change[]) => void): void;
  /** Null when it is not on this device and cannot be fetched now. */
  getFile(key: string): Promise<Blob | null>;
  putFile(file: Blob, of?: string): Promise<string>;
  rename(title: string): Promise<void>;
  watchStatus(onStatus: (status: HostStatus) => void): void;
  /** Opens what the status is about: the account, or why it does not sync. */
  openStatus(): void;
  leave(): void;

  /** Every tree one can open there, this one included. */
  trees(): Promise<Array<{ id: Id; title: string; createdAt: string; joined: boolean }>>;
  /** Another tree, to look at. */
  loadTree(id: Id): Promise<Rec[]>;
  /** Tells when one of these other trees changes. Replaces what was followed before. */
  follow(trees: readonly Id[], onChange: (tree: Id) => void): void;
  /** Makes a tree next to this one, and gives its id. */
  create(title: string, changes: readonly Change[], now: TreeSummary): Promise<Id>;
  /** Leaves this tree for another one. */
  open(id: Id): void;
}
export interface TreeSummary {
  people: number;
  /** Every file the tree uses. */
  files: string[];
}
export interface HostStatus {
  kind: 'saved' | 'busy' | 'device' | 'problem';
  text: string;
}

export function findHost(): HestiaHost | null {
  try {
    if (window.parent === window) return null;
    const host = (window.parent as { hestiaHost?: HestiaHost }).hestiaHost;
    return host?.version === 2 ? host : null;
  } catch {
    return null; // Another site around: Hestia is on its own.
  }
}

function summary(recs: Iterable<Rec>): TreeSummary {
  let people = 0;
  const files = new Set<string>();
  for (const r of recs) {
    if (r.kind === 'person') people++;
    else if (r.kind === 'item' && r.blob) files.add(r.blob);
  }
  return { people, files: [...files] };
}

/** A file comes back as bare bytes: only what Hestia shows gets a type a browser acts on. */
const safe = (mime: string) => (/^image\/|^application\/pdf$/.test(mime) ? mime : 'application/octet-stream');

export class HostStorage implements Storage {
  readonly lasting = true;
  private readonly recs = new Map<Id, Rec>();
  /** The item each file belongs to, in every tree read here. */
  private readonly files = new Map<string, Item>();
  private title: string;
  constructor(
    private readonly host: HestiaHost,
    onChange: (changes: Change[]) => void,
  ) {
    this.title = host.tree.title;
    host.watch((changes) => {
      this.note(changes);
      onChange(changes);
    });
  }
  private learn(recs: Iterable<Rec>) {
    for (const r of recs) if (r.kind === 'item') for (const key of [r.blob, r.thumb]) if (key) this.files.set(key, r);
  }
  private note(changes: readonly Change[]) {
    this.learn(changes.flatMap((c) => c.after ?? []));
    for (const c of changes) {
      if (c.after) this.recs.set(c.id, c.after);
      else this.recs.delete(c.id);
    }
  }

  async trees(): Promise<TreeInfo[]> {
    const { id, createdAt } = this.host.tree;
    const others = (await this.host.trees().catch(() => [])).filter((t) => t.id !== id);
    return [{ id, createdAt, title: this.title, savedAt: null }, ...others.map((t) => ({ ...t, savedAt: null }))];
  }
  async putTree({ title }: TreeInfo) {
    if (title === this.title) return;
    this.title = title;
    await this.host.rename(title);
  }
  async create(title: string, recs: readonly Rec[], people?: number): Promise<TreeInfo> {
    this.learn(recs);
    const now = summary(recs);
    const id = await this.host.create(title, recs.map((r) => ({ id: r.id, before: null, after: r })), people === undefined ? now : { ...now, people });
    return { id, title, createdAt: new Date().toISOString(), savedAt: null, ...(isJoined(recs) ? { joined: true } : {}) };
  }
  async dropTree() {}
  go(tree: Id) {
    this.host.open(tree);
  }
  follow(trees: readonly Id[], onChange: (tree: Id) => void) {
    this.host.follow(trees, onChange);
  }
  async load(tree: Id) {
    if (tree !== this.host.tree.id) {
      const recs = await this.host.loadTree(tree);
      this.learn(recs);
      return recs;
    }
    this.recs.clear();
    const recs = await this.host.load();
    for (const r of recs) this.recs.set(r.id, r);
    this.learn(recs);
    return recs;
  }
  write(_tree: Id, changes: readonly Change[], people?: number) {
    this.note(changes);
    const now = summary(this.recs.values());
    return this.host.write(changes, people === undefined ? now : { ...now, people });
  }
  async getFile(key: string) {
    const blob = await this.host.getFile(key);
    if (!blob) return null;
    const item = this.files.get(key);
    return new File([blob], item?.file ?? '', { type: item?.thumb === key ? 'image/webp' : safe(item?.mime ?? '') });
  }
  putFile(file: Blob, of?: string) {
    return this.host.putFile(file, of);
  }
  async sweep() {}
}
