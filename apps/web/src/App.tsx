import { FolderInput, Sprout, TreePine, UserPlus, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { onPaste } from './board/add';
import { Board } from './board/Board';
import { AddPerson } from './components/AddPerson';
import { FocusBar, importFile, Logo, Tools, TopBar } from './components/Bars';
import { mainButton, quietButton } from './components/Dialog';
import { Lightbox } from './components/Lightbox';
import { Share } from './components/Share';
import { JoinBar, JoinTrees, SamePeople } from './components/Together';
import { Fiche } from './fiche/Fiche';
import { closeMap, deviceTrees, isBare, openSample, patchUi, redo, say, takeFromDevice, undo, useStore } from './state/store';

const MapView = lazy(() => import('./map/MapView').catch(() => ({ default: NoMap })));
const Research = lazy(() => import('./research/Research').then((m) => ({ default: m.Research }), () => ({ default: NoArchives })));
/** Its files did not come: no network the first time, or a newer version of the site. */
const NoMap = () => <Missing what="La carte n’a pas pu être chargée." />;
const NoArchives = () => <Missing what="Les recherches n’ont pas pu s’ouvrir." out />;
function Missing({ what, out = false }: { what: string; out?: boolean }) {
  return (
    <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-4 bg-bg px-8 text-center text-ink-muted">
      <p>{what} Vérifiez la connexion, puis rechargez la page.</p>
      {out && (
        <button type="button" onClick={closeMap} className={quietButton}>
          Revenir à l’arbre
        </button>
      )}
    </div>
  );
}

export function App() {
  const { ready, readonly, together, recs, kin, open, viewing, adding, dialog, view } = useStore();
  const people = kin.people.length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest('input, textarea')) return;
      const key = e.key.toLowerCase();
      if (key === 'z') (e.shiftKey ? redo : undo)();
      else if (key === 'y') redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  const onMap = view === 'map';
  const away = view !== 'tree';
  useEffect(() => {
    if (!away) return;
    // Back leaves the map, or the archives, unless it only closed a page over it.
    const onBack = () => (history.state as { map?: boolean } | null)?.map || closeMap();
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [away]);

  if (!ready) return <div className="hearth" />;
  return (
    <>
      <div className="hearth" />
      <main className="absolute inset-0" inert={away}>
        <Board />
        {people === 0 && !readonly && <Welcome bare={isBare(recs)} />}
      </main>
      {onMap && (
        <Suspense fallback={<div className="absolute inset-0 bg-bg" />}>
          <MapView />
        </Suspense>
      )}
      {view === 'research' ? (
        <Suspense fallback={<div className="absolute inset-0 bg-bg" />}>
          <Research />
        </Suspense>
      ) : (
        <>
          <TopBar />
          <FocusBar />
        </>
      )}
      {!readonly && !away && <Tools />}
      {together && !away && <JoinBar />}
      {open && <Fiche id={open} />}
      {viewing && <Lightbox id={viewing} />}
      {adding && <AddPerson key={`${adding.role}.${adding.from}`} {...adding} />}
      {dialog === 'share' && <Share />}
      {dialog === 'join' && <JoinTrees />}
      {dialog === 'same' && <SamePeople />}
      <ToastBar />
    </>
  );
}

function Welcome({ bare }: { bare: boolean }) {
  const host = useStore((s) => s.host);
  const [here, setHere] = useState<Awaited<ReturnType<typeof deviceTrees>>>([]);
  const [taking, setTaking] = useState(false);
  useEffect(() => {
    if (host) void deviceTrees().then(setHere);
  }, [host]);
  if (!bare) return null;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center px-5 pb-10">
      <div className="pointer-events-auto max-w-[440px] text-center">
        <div className="mb-5 flex justify-center">
          <Logo size={52} />
        </div>
        <h2 className="font-display text-[34px] leading-tight font-bold max-sm:text-[28px]">Par qui commence l’arbre ?</h2>
        <p className="mx-auto mt-3 max-w-[380px] text-[15px] leading-relaxed text-ink-muted">Ajoutez une première personne, vous par exemple. Ses parents, son conjoint et ses enfants viendront se placer tout seuls autour d’elle.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" onClick={() => patchUi({ adding: { role: 'alone', from: null } })} className={mainButton}>
            <UserPlus size={16} /> Première personne
          </button>
          <button type="button" onClick={() => void importFile()} className={quietButton}>
            <FolderInput size={16} /> Importer un arbre
          </button>
        </div>
        {here.length > 0 && (
          <div className="mx-auto mt-7 max-w-[380px] border-t border-line pt-5">
            <p className="mb-2.5 text-ink-muted">Ou reprendre un arbre commencé dans Hestia sur cet appareil</p>
            {here.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={taking}
                onClick={() => {
                  setTaking(true);
                  void takeFromDevice(t.id).then(
                    () => say('L’arbre est dans Alvéa.'),
                    () => {
                      setTaking(false);
                      say('Cet arbre n’a pas pu être repris. Sauvegardez-le dans un fichier depuis Hestia, puis importez ce fichier ici.');
                    },
                  );
                }}
                className={`${quietButton} mb-2 w-full disabled:opacity-60`}
              >
                <TreePine size={16} /> <span className="truncate">{t.title}</span>
                <span className="shrink-0 font-normal text-ink-faint">
                  {t.people} personne{t.people > 1 ? 's' : ''}
                </span>
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={() => void openSample()} className="mt-5 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-medium text-ink-muted hover:text-ink">
          <Sprout size={15} /> Voir un exemple
        </button>
      </div>
    </div>
  );
}

function ToastBar() {
  const said = useStore((s) => s.toast);
  const update = useStore((s) => s.update);
  // The browser is laid over the page: beside it, over the panel.
  const reading = useStore((s) => s.view === 'research' && !s.open);
  const toast = said ?? (update && { id: 0, text: 'Une nouvelle version de Hestia est prête.', undo: false, action: { label: 'Recharger', run: update } });
  useEffect(() => {
    if (!toast || (toast.action && !toast.undo)) return;
    const t = setTimeout(() => patchUi({ toast: null }), 3500 + toast.text.length * 45);
    return () => clearTimeout(t);
  }, [toast?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!toast) return null;
  return (
    <div role="status" key={toast.id} className={`glass-strong animate-pop fixed z-[80] flex w-max ${reading ? 'right-4 bottom-4 max-w-[324px] portrait:max-w-[min(520px,calc(100vw-32px))] max-md:max-w-[calc(100vw-32px)]' : 'bottom-20 left-1/2 max-w-[min(520px,calc(100vw-24px))] -translate-x-1/2'} items-center gap-3 rounded-2xl py-2.5 pr-2.5 pl-4`}>
      <span className="pr-1.5">{toast.text}</span>
      {toast.action && (
        <button type="button" onClick={() => toast.action!.run()} className="shrink-0 rounded-lg px-2.5 py-1 font-semibold text-amber hover:bg-amber-soft">
          {toast.action.label}
        </button>
      )}
      {toast.undo && (
        <button type="button" onClick={undo} className="shrink-0 rounded-lg px-2.5 py-1 font-semibold text-amber hover:bg-amber-soft">
          Annuler
        </button>
      )}
      {toast.action && !toast.undo && (
        <button type="button" aria-label="Fermer" onClick={() => patchUi(said ? { toast: null } : { update: null })} className="shrink-0 rounded-lg p-1.5 text-ink-faint hover:text-ink">
          <X size={15} />
        </button>
      )}
    </div>
  );
}
