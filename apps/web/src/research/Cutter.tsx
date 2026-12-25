import { fullName, type Id } from '@hestia/model';
import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { mainButton, quietButton } from '../components/Dialog';
import { Face } from '../components/Face';
import { say, useStore } from '../state/store';
import { cutTitle, deskUi, keepCut, useDesk, type Cut } from './desk';
import { Who } from './Side';

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}
const WHOLE: Frame = { x: 0, y: 0, w: 1, h: 1 };
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** A piece of what is on the screen: drawn with a finger or the mouse, then given to someone. */
export function Cutter({ cut }: { cut: Cut }) {
  const kin = useStore((s) => s.kin);
  const here = useStore((s) => s.here);
  const last = useDesk((s) => s.person);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [person, setPerson] = useState<Id | null>(last ?? here);
  const [title, setTitle] = useState(() => cutTitle(cut.origin));
  const [busy, setBusy] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const someone = kin.person(person);
  const close = () => deskUi({ cutting: null });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const at = (e: React.PointerEvent) => {
    const r = img.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const drag = (e: React.PointerEvent) => {
    if (!from.current) return;
    const p = at(e);
    const f = from.current;
    setFrame({ x: Math.min(f.x, p.x), y: Math.min(f.y, p.y), w: Math.abs(p.x - f.x), h: Math.abs(p.y - f.y) });
  };
  const drop = () => {
    from.current = null;
    // A touch, not a frame.
    setFrame((f) => (f && f.w > 0.02 && f.h > 0.008 ? f : null));
  };

  const keep = async () => {
    if (!person) return;
    setBusy(true);
    try {
      const { x, y, w, h } = frame ?? WHOLE;
      const { naturalWidth: W, naturalHeight: H } = img.current!;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * W));
      canvas.height = Math.max(1, Math.round(h * H));
      canvas.getContext('2d')!.drawImage(img.current!, Math.round(x * W), Math.round(y * H), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.92));
      await keepCut(new File([blob!], 'image.webp', { type: blob!.type }), person, title.trim(), cut.origin);
    } catch {
      setBusy(false);
      say('Ce morceau n’a pas pu être gardé : il n’y a peut-être plus assez de place sur cet appareil.');
    }
  };

  return (
    <div role="dialog" aria-modal aria-label="Découper" className="animate-fade-in fixed inset-0 z-40 flex bg-[#0a0603]/95 portrait:flex-col max-md:flex-col">
      <div className="grid min-h-0 min-w-0 flex-1 place-items-center p-4">
        <div className="relative max-h-full touch-none overflow-hidden select-none" onPointerDown={(e) => (e.preventDefault(), e.currentTarget.setPointerCapture(e.pointerId), (from.current = at(e)), setFrame(null))} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
          <img ref={img} src={cut.picture} alt="La page affichée" draggable={false} data-testid="cut-picture" className="max-h-[calc(100dvh-32px)] max-w-full cursor-crosshair rounded-md object-contain portrait:max-h-[56dvh] max-md:max-h-[50dvh]" />
          {frame && <div data-testid="cut-frame" className="pointer-events-none absolute rounded-sm outline-2 outline-amber" style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.w * 100}%`, height: `${frame.h * 100}%`, boxShadow: '0 0 0 9999px rgb(10 6 3 / 0.55)' }} />}
        </div>
      </div>
      <div className="glass-strong m-3 flex w-[340px] shrink-0 flex-col gap-4 overflow-y-auto rounded-[22px] p-5 portrait:w-auto max-md:w-auto">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-display text-[22px] leading-tight font-bold">{frame ? 'À qui est ce passage ?' : 'Encadrez le passage à garder'}</h2>
          <button type="button" aria-label="Fermer" onClick={close} className="-mt-1 -mr-1.5 rounded-full p-2 text-ink-muted hover:bg-ink/[0.07]">
            <X size={18} />
          </button>
        </div>
        {someone ? (
          <div className="flex items-center gap-3">
            <Face person={someone} size={40} />
            <span className="min-w-0 flex-1 truncate font-semibold">{fullName(someone)}</span>
            <button type="button" onClick={() => setPerson(null)} className="rounded-lg px-2 py-1 text-[13.5px] font-semibold text-amber hover:bg-amber-soft">
              Changer
            </button>
          </div>
        ) : (
          <Who label="Une personne de l’arbre" onPick={(p) => setPerson(p.id)} />
        )}
        <label className="block">
          <span className="mb-1 block text-[13px] text-ink-faint">Légende</span>
          <textarea value={title} onChange={(e) => setTitle(e.target.value)} rows={2} className="field field-box resize-none" />
        </label>
        <div className="flex gap-2">
          <button type="button" disabled={!someone || busy} onClick={() => void keep()} className={`${mainButton} flex-1`}>
            <Check size={16} /> {frame ? 'Garder' : 'Garder toute la page'}
          </button>
          <button type="button" onClick={close} className={quietButton}>
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
}
