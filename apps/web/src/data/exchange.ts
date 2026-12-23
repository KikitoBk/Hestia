import {
  decodeGedcom,
  exportGedcom,
  forFamily,
  importGedcom,
  itemForFile,
  type Item,
  type Rec,
  type Recs,
} from '@hestia/model';
import { strFromU8, strToU8, unzip, zip, type Unzipped, type Zippable } from 'fflate';
import { download, lighter, safeName, takeFile } from './files';
import type { Storage } from './storage';

/** Trees that come in and go out: backups, GEDCOM, and the page for the family. */

export interface Incoming {
  title: string;
  recs: Rec[];
  people: number;
  /** Files a GEDCOM names without bringing them. */
  missing: number;
}

const day = () => new Date().toISOString().slice(0, 10);
const zipped = (files: Zippable) => new Promise<Uint8Array>((ok, no) => zip(files, { level: 0 }, (e, d) => (e ? no(e) : ok(d))));
const unzipped = (bytes: Uint8Array) => new Promise<Unzipped>((ok, no) => unzip(bytes, (e, d) => (e ? no(e) : ok(d))));

const keysOf = (recs: Iterable<Rec>) => {
  const keys = new Set<string>();
  for (const r of recs) if (r.kind === 'item') for (const k of [r.blob, r.thumb]) if (k) keys.add(k);
  return keys;
};

/** One file with everything in it, originals included. */
export async function saveBackup(storage: Storage, title: string, recs: Recs) {
  const files: Zippable = {};
  const types: Record<string, { type: string; name: string }> = {};
  for (const key of keysOf(recs.values())) {
    const blob = await storage.getFile(key);
    if (!blob) continue;
    files[`files/${key}`] = new Uint8Array(await blob.arrayBuffer());
    types[key] = { type: blob.type, name: (blob as File).name ?? '' };
  }
  files['tree.json'] = [strToU8(JSON.stringify({ hestia: 1, title, recs: [...recs.values()], types })), { level: 6 }];
  await download(new Blob([(await zipped(files)) as BlobPart], { type: 'application/octet-stream' }), `${safeName(title)} ${day()}.hestia`);
}

export async function saveGedcom(title: string, recs: Recs) {
  await download(new Blob([exportGedcom(recs, title)], { type: 'text/plain' }), `${safeName(title)} ${day()}.ged`);
}

export async function readIncoming(storage: Storage, file: File): Promise<Incoming> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = file.name.replace(/\.[^.]+$/, '');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return fromGedcom(name, bytes, {});
  const files = await unzipped(bytes);
  if (files['tree.json']) return fromBackup(storage, files);
  const ged = Object.keys(files).find((f) => /\.ged$/i.test(f));
  if (!ged) throw new Error('no tree');
  return fromGedcom(name, files[ged]!, files);
}

/** The same records, with their files kept in this storage: each storage names files its own way. */
export async function bringFiles(storage: Storage, recs: readonly Rec[], read: (key: string) => Promise<Blob | null>): Promise<Rec[]> {
  const out: Rec[] = [];
  for (const r of recs) {
    if (r.kind !== 'item' || !r.blob) {
      out.push(r);
      continue;
    }
    const [file, small] = [await read(r.blob), r.thumb ? await read(r.thumb) : null];
    const blob = file && (await storage.putFile(file));
    out.push({ ...r, blob, thumb: blob && small ? await storage.putFile(small, blob) : null, file: r.file || (file as File | null)?.name || '' });
  }
  return out;
}

async function fromBackup(storage: Storage, files: Unzipped): Promise<Incoming> {
  const data = JSON.parse(strFromU8(files['tree.json']!)) as { hestia: number; title: string; recs: Rec[]; types: Record<string, { type: string; name: string }> };
  if (data.hestia !== 1) throw new Error('newer version');
  const recs = await bringFiles(storage, data.recs, async (key) => {
    const bytes = files[`files/${key}`];
    return bytes ? new File([bytes as BlobPart], data.types[key]?.name ?? '', { type: data.types[key]?.type ?? '' }) : null;
  });
  return { title: data.title, recs, people: recs.filter((r) => r.kind === 'person').length, missing: 0 };
}

async function fromGedcom(title: string, bytes: Uint8Array, files: Unzipped): Promise<Incoming> {
  const read = importGedcom(decodeGedcom(bytes));
  if (read.people === 0) throw new Error('no people');
  const base = (path: string) => path.split(/[\\/]/).at(-1)!.toLowerCase();
  const byName = new Map(Object.keys(files).map((f) => [base(f), f]));
  const items: Item[] = [];
  let missing = 0;
  for (const f of read.files) {
    const found = byName.get(base(f.path));
    if (!found || !f.person) {
      missing++;
      continue;
    }
    const item = await takeFile(new File([files[found]! as BlobPart], found.split('/').at(-1)!));
    items.push(itemForFile(read.recs, f, item));
  }
  // The first picture of someone is their portrait.
  const recs = read.recs.map((r) => {
    const portrait = r.kind === 'person' && items.find((i) => i.target === r.id && i.type === 'image');
    return portrait ? { ...r, portrait: portrait.id } : r;
  });
  return { title, recs: [...recs, ...items], people: read.people, missing };
}

// ---------------------------------------------------------------- the page for the family

export interface PageData {
  title: string;
  date: string;
  recs: Rec[];
  files: Record<string, string>;
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

const MARK = '<script type="application/json" id="hestia-data">';

export async function savePage(storage: Storage, title: string, all: Recs, options: { livingDetails: boolean; board: boolean }) {
  const response = await fetch(`${import.meta.env.BASE_URL}viewer.html`);
  const page = response.ok ? await response.text() : '';
  if (!page.includes(MARK)) throw new Error('no viewer');
  const recs = forFamily(all, options);
  const files: Record<string, string> = {};
  for (const r of recs) {
    if (r.kind !== 'item') continue;
    for (const key of [r.blob, r.thumb]) {
      const blob = key && (await storage.getFile(key));
      if (blob) files[key] = await toDataUrl(key === r.blob ? await lighter(blob) : blob);
    }
  }
  const data: PageData = { title, date: new Date().toISOString(), recs, files };
  // "<" written as an escape: nothing in a note can end the script.
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const at = page.indexOf(MARK) + MARK.length;
  const name = title.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const html = (page.slice(0, at) + json + page.slice(at)).replace('<title>Hestia</title>', () => `<title>${name}</title>`);
  const blob = new Blob([html], { type: 'text/html' });
  await download(blob, `${safeName(title)}.html`);
  return blob.size;
}

/** The tree this page was sent with, if it is one of those. */
export function sentTree(): { data: PageData; files: Map<string, Blob> } | null {
  const text = document.getElementById('hestia-data')?.textContent;
  if (!text?.trim()) return null;
  const data = JSON.parse(text) as PageData;
  const files = new Map<string, Blob>();
  for (const [key, url] of Object.entries(data.files)) {
    const [head, body] = url.split(',') as [string, string];
    const raw = atob(body);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    files.set(key, new Blob([bytes], { type: head.match(/^data:([^;,]*)/)?.[1] ?? '' }));
  }
  return { data, files };
}
