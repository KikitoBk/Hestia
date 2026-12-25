import { blankItem, type Item, type ItemType } from '@hestia/model';
import { useEffect, useState } from 'react';
import { shell } from './shell';
import type { Storage } from './storage';

/** Pictures, PDFs and other files: turned into items, read back as addresses the page can show. */

let storage: Storage;
export const useFilesFrom = (s: Storage) => {
  storage = s;
};

/** The one-file build opened with no tree in it: a trial inside another page, which may neither save files nor read the clipboard. */
export const TRIAL = Boolean(import.meta.env.VITE_ONE_FILE) && !document.getElementById('hestia-data')?.textContent?.trim();
export const canPaste = !TRIAL && typeof navigator.clipboard?.read === 'function';

const THUMB = 640;

async function shrink(file: Blob, max: number, quality = 0.85): Promise<{ blob: Blob; w: number; h: number } | null> {
  try {
    const picture = await loadPicture(file);
    const { width: w, height: h } = picture;
    if (!w || !h) return null;
    const k = Math.min(1, max / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext('2d')!.drawImage(picture.source, 0, 0, canvas.width, canvas.height);
    picture.close();
    // Screenshots and drawings keep their transparency; photos weigh less as JPEG.
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, quality));
    return blob && { blob, w, h };
  } catch {
    return null; // A format this browser cannot draw (HEIC…): kept as a plain file.
  }
}

async function loadPicture(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close(): void }> {
  if (file.type !== 'image/svg+xml') {
    const b = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: b, width: b.width, height: b.height, close: () => b.close() };
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { source: img, width: img.naturalWidth || 800, height: img.naturalHeight || 600, close: () => URL.revokeObjectURL(url) };
}

const EXTENSIONS: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml', pdf: 'application/pdf',
};
const typeOf = (file: File) => file.type || EXTENSIONS[file.name.split('.').at(-1)?.toLowerCase() ?? ''] || 'application/octet-stream';

/** Keeps a file and describes it. The item still has to be put somewhere. */
export async function takeFile(file: File): Promise<Item> {
  const mime = typeOf(file);
  const kept = file.type === mime ? file : new File([file], file.name, { type: mime });
  const picture = mime.startsWith('image/') ? await shrink(kept, THUMB) : null;
  const type: ItemType = picture ? 'image' : mime === 'application/pdf' ? 'pdf' : 'file';
  const blob = await storage.putFile(kept);
  const thumb = picture && Math.max(picture.w, picture.h) > THUMB ? await storage.putFile(picture.blob, blob) : null;
  // Pasted pictures are all called "image.png": no name is better.
  const title = /^image\.\w+$/i.test(file.name) ? '' : file.name.replace(/\.[^.]+$/, '');
  return blankItem({ type, title, blob, thumb, mime, file: file.name, size: file.size, w: picture?.w ?? 0, h: picture?.h ?? 0 });
}

const urls = new Map<string, Promise<string | null>>();
/** An address for a kept file, the same for as long as the page is open. */
export function fileUrl(key: string): Promise<string | null> {
  let url = urls.get(key);
  if (!url) {
    url = storage.getFile(key).then((b) => {
      // Not on this device yet: asked again next time.
      if (!b) urls.delete(key);
      return b && URL.createObjectURL(b);
    });
    urls.set(key, url);
  }
  return url;
}
export function useFileUrl(key: string | null | undefined): string | null {
  const [found, setFound] = useState<{ key: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    const load = () => void fileUrl(key).then((url) => on && setFound({ key, url }));
    load();
    window.addEventListener('online', load);
    return () => {
      on = false;
      window.removeEventListener('online', load);
    };
  }, [key]);
  return found && found.key === key ? found.url : null;
}

/** For the page sent by mail: pictures at a readable size. */
export async function lighter(file: Blob): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size < 350_000) return file;
  const small = await shrink(file, 1800);
  return small && small.blob.size < file.size ? small.blob : file;
}

export async function download(blob: Blob, name: string) {
  if (shell?.platform === 'android') {
    // There, a page cannot hand over a file by itself.
    const data = await new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok((r.result as string).slice((r.result as string).indexOf(',') + 1));
      r.onerror = () => no(r.error);
      r.readAsDataURL(blob);
    });
    return void (await shell.save(name, blob.type, data));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
export async function downloadItem(item: Item) {
  const blob = item.blob && (await storage.getFile(item.blob));
  if (!blob) return;
  const ext = (item.file || (blob as File).name || '').match(/\.[^.]+$/)?.[0] ?? Object.entries(EXTENSIONS).find(([, m]) => m === item.mime)?.[0].replace(/^/, '.') ?? '';
  await download(blob, `${safeName(item.title || 'document')}${ext}`);
}
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 120) || 'sans titre';

/** Only web addresses are ever opened. */
export function webUrl(s: string): string | null {
  const text = s.trim();
  if (/\s/.test(text) || !text) return null;
  const full = /^https?:\/\//i.test(text) ? text : /^www\.[^\s.]+\.\S+$/i.test(text) ? `https://${text}` : null;
  try {
    return full && new URL(full).href;
  } catch {
    return null;
  }
}
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
export const sizeText = (n: number) => (n > 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1000))} ko`);

export function pickFiles(accept = '', multiple = true): Promise<File[]> {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => ok([...(input.files ?? [])]);
    input.oncancel = () => ok([]);
    input.click();
  });
}
