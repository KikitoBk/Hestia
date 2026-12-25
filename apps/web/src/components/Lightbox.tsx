import type { Id, Item } from '@hestia/model';
import { BookOpen, ChevronLeft, ChevronRight, Download, ExternalLink, X } from 'lucide-react';
import { useEffect } from 'react';
import { downloadItem, useFileUrl } from '../data/files';
import { cutTitle, openOrigin } from '../research/desk';
import { patchUi, useStore } from '../state/store';

/** A picture or a PDF, on the whole screen. Arrows go through the pictures of the same page. */
export function Lightbox({ id }: { id: Id }) {
  const kin = useStore((s) => s.kin);
  const item = useStore((s) => s.recs.get(id)) as Item | undefined;
  const readonly = useStore((s) => s.readonly);
  const url = useFileUrl(item?.blob);
  const album = item?.type === 'image' ? (item.target ? kin.itemsOf(item.target) : kin.loose).filter((i) => i.type === 'image') : [];
  const at = album.findIndex((i) => i.id === id);
  const go = (step: number) => album.length > 1 && patchUi({ viewing: album[(at + step + album.length) % album.length]!.id });
  const close = () => patchUi({ viewing: null });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.stopImmediatePropagation();
      if (e.key === 'Escape') close();
      else go(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  if (!item) return null;
  // Phones have no PDF reader inside pages.
  const inline = item.type === 'pdf' && navigator.pdfViewerEnabled;
  const round = 'glass-strong grid size-11 place-items-center rounded-full text-ink-muted hover:text-ink';
  return (
    <div role="dialog" aria-modal aria-label={item.title || 'Document'} className="animate-fade-in fixed inset-0 z-[60] flex flex-col bg-[#0a0603]/95">
      <header className="flex items-center gap-2 p-3">
        <p className="min-w-0 flex-1 truncate px-2 font-medium">{item.title}</p>
{item.origin && !readonly && (
          <button type="button" title={cutTitle(item.origin)} onClick={() => openOrigin(item.origin!)} className="glass-strong flex h-11 shrink-0 items-center gap-2 rounded-full px-4 font-semibold text-ink-muted hover:text-ink">
            <BookOpen size={16} /> <span className="max-sm:hidden">Revoir dans le registre</span>
          </button>
        )}
        <button type="button" aria-label="Enregistrer" title="Enregistrer" onClick={() => void downloadItem(item)} className={round}>
          <Download size={17} />
        </button>
        <button type="button" aria-label="Fermer" onClick={close} className={round}>
          <X size={18} />
        </button>
      </header>
      <div className="relative grid min-h-0 flex-1 place-items-center p-3 pt-0" onClick={(e) => e.target === e.currentTarget && close()}>
        {item.type === 'image' && url && <img src={url} alt={item.title} className="max-h-full max-w-full rounded-lg object-contain" />}
        {!url && <p className="max-w-[340px] text-center text-ink-muted">Ce document n’est pas encore sur cet appareil. Il s’ouvrira avec le réseau, une fois envoyé par l’appareil qui l’a ajouté.</p>}
        {inline && url && <iframe src={url} title={item.title || 'PDF'} className="h-full w-full max-w-[1100px] rounded-lg border-0 bg-white" />}
        {item.type === 'pdf' && !inline && url && (
          <a href={url} target="_blank" rel="noreferrer" className="btn-amber flex h-11 items-center gap-2 rounded-xl px-5 font-semibold">
            <ExternalLink size={16} /> Ouvrir le PDF
          </a>
        )}
        {album.length > 1 && (
          <>
            <button type="button" aria-label="Image précédente" onClick={() => go(-1)} className={`${round} absolute left-4`}>
              <ChevronLeft size={20} />
            </button>
            <button type="button" aria-label="Image suivante" onClick={() => go(1)} className={`${round} absolute right-4`}>
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
