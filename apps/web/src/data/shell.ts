/**
 * Hestia installed as an app (apps/desktop, apps/android) has a browser of its
 * own, laid over this page: the sites of the archives do not let themselves be
 * shown inside another one. This is the whole contract with it. On the web
 * there is none, and what needs it says how to get it.
 */
export type ShellEvent =
  | { kind: 'tab'; tab: string; url: string; title: string; loading: boolean; back: boolean; forward: boolean; error: string | null }
  /** A page asked for another window. */
  | { kind: 'popup'; tab: string; url: string };

export interface Box {
  tab: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Port {
  version: 1;
  platform: 'windows' | 'android';
  call(method: string, args?: unknown): Promise<unknown>;
  listen(tell: (event: ShellEvent) => void): void;
}
declare global {
  interface Window {
    hestiaShell?: Port;
    /** Android can only hand over a channel of texts. */
    hestiaPort?: { postMessage(text: string): void; onmessage: ((e: MessageEvent<string>) => void) | null };
  }
}

/** Android's channel, made to look like the desktop's. */
function overPort(port: NonNullable<Window['hestiaPort']>): Port {
  const waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
  let tell: (event: ShellEvent) => void = () => undefined;
  let last = 0;
  port.onmessage = (e) => {
    const m = JSON.parse(e.data) as { id?: number; result?: unknown; error?: string; event?: ShellEvent };
    if (m.event) return tell(m.event);
    const call = waiting.get(m.id!);
    waiting.delete(m.id!);
    if (m.error) call?.no(new Error(m.error));
    else call?.ok(m.result);
  };
  return {
    version: 1,
    platform: 'android',
    call: (method, args) =>
      new Promise((ok, no) => {
        waiting.set(++last, { ok, no });
        port.postMessage(JSON.stringify({ id: last, method, args: args ?? {} }));
      }),
    listen: (f) => void (tell = f),
  };
}

const port: Port | null = window.hestiaShell?.version === 1 ? window.hestiaShell : window.hestiaPort ? overPort(window.hestiaPort) : null;

/** Hestia may itself be in a frame of Alvéa: where that frame is in the window. */
function offset(): { x: number; y: number } {
  let [x, y] = [0, 0];
  try {
    for (let w: Window = window; w !== w.parent; w = w.parent) {
      const r = w.frameElement?.getBoundingClientRect();
      x += r?.left ?? 0;
      y += r?.top ?? 0;
    }
  } catch {
    // In a frame of another site: there is no browser there anyway.
  }
  return { x, y };
}

export const shell = port && {
  platform: port.platform,
  listen: port.listen,
  open: (tab: string, url: string) => port.call('open', { tab, url }),
  /** The tabs that were left open; each then says where it stands. */
  tabs: () => port.call('tabs') as Promise<string[]>,
  close: (tab: string) => port.call('close', { tab }),
  place: (boxes: readonly Box[]) => {
    const { x, y } = offset();
    return port.call('place', { tabs: boxes.map((b) => ({ ...b, x: b.x + x, y: b.y + y })) });
  },
  go: (tab: string, to: 'back' | 'forward' | 'reload' | 'stop') => port.call('go', { tab, to }),
  look: (tab: string) => port.call('look', { tab }) as Promise<string>,
  /** Types in the field that has the keyboard, then Enter. */
  type: (tab: string, text: string) => port.call('type', { tab, text }),
  /** Android only: asks where to put a file the page made (base64). */
  save: (name: string, type: string, data: string) => port.call('save', { name, type, data }),
  run: (tab: string, script: string) => port.call('run', { tab, script }),
};
