import type { Change, Id, Item, Rec } from '@hestia/model';
import type { Storage, TreeInfo } from './storage';

/**
 * Hestia inside another app of the same site (Alvéa), in a frame. The other
 * app keeps the tree and its files, and shows its own way back; Hestia is the
 * same as alone. This file is the whole contract between the two: the page
 * around puts a HestiaHost on its window before it opens the frame.
 */
export interface HestiaHost {
  /** Bumped when this contract changes in a way the other side must know. */
  version: 1;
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
    return host?.version === 1 ? host : null;
  } catch {
    return null; // Another site around: Hestia is on its own.
  }
}

/** A file comes back as bare bytes: only what Hestia shows gets a type a browser acts on. */
const safe = (mime: string) => (/^image\/|^application\/pdf$/.test(mime) ? mime : 'application/octet-stream');

export class HostStorage implements Storage {
  readonly lasting = true;
  private readonly recs = new Map<Id, Rec>();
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
  private note(changes: readonly Change[]) {
    for (const c of changes) {
      if (c.after) this.recs.set(c.id, c.after);
      else this.recs.delete(c.id);
    }
  }
  private items = () => [...this.recs.values()].filter((r): r is Item => r.kind === 'item');

  async trees(): Promise<TreeInfo[]> {
    return [{ ...this.host.tree, title: this.title, savedAt: null }];
  }
  async putTree({ title }: TreeInfo) {
    if (title === this.title) return;
    this.title = title;
    await this.host.rename(title);
  }
  async dropTree() {}
  async load() {
    this.recs.clear();
    const recs = await this.host.load();
    for (const r of recs) this.recs.set(r.id, r);
    return recs;
  }
  write(_tree: Id, changes: readonly Change[]) {
    this.note(changes);
    let people = 0;
    for (const r of this.recs.values()) if (r.kind === 'person') people++;
    return this.host.write(changes, { people, files: [...new Set(this.items().flatMap((i) => i.blob ?? []))] });
  }
  async getFile(key: string) {
    const blob = await this.host.getFile(key);
    if (!blob) return null;
    const item = this.items().find((i) => i.blob === key || i.thumb === key);
    return new File([blob], item?.file ?? '', { type: item?.thumb === key ? 'image/webp' : safe(item?.mime ?? '') });
  }
  putFile(file: Blob, of?: string) {
    return this.host.putFile(file, of);
  }
  async sweep() {}
}
