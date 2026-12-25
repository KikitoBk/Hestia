import { placeNames, readPlace, registersOf } from '@hestia/model';
import { ArrowLeft, ArrowRight, BookOpen, ChevronLeft, ClipboardPaste, Columns2, Download, ExternalLink, Globe, PanelRight, Plus, RotateCw, Scissors, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { mainButton, quietButton } from '../components/Dialog';
import { hostOf, webUrl } from '../data/files';
import { shell } from '../data/shell';
import { closeMap, saveTyping, say, undo, useStore } from '../state/store';
import { archivesOf, findSites, SITES, type Site } from './archives';
import { Cutter } from './Cutter';
import { closeTab, cutFrom, deskUi, goTo, listen, newTab, openSite, registerName, showTab, sideBySide, startCut, useDesk, watchPages, type Tab } from './desk';
import { PageBox, RegisterRow, row } from './bits';
import { Side } from './Side';

const iconButton = 'grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent';

/** The reading table: the sites of the archives, and what one finds in them. */
export function Research() {
  const { shown, side, cutting } = useDesk();
  // What is drawn over the page would be hidden by the browser, which is over all of it.
  const covered = useStore((s) => Boolean(s.open || s.viewing || s.adding || s.dialog)) || cutting !== null;
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void listen();
    const t = setInterval(() => void watchPages(), 1200);
    const away = () => void shell?.place([]);
    window.addEventListener('pagehide', away);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', away);
      away();
    };
  }, []);

  // The browser is told where its windows are, each time that changes.
  const tabs = useDesk((s) => s.tabs);
  useEffect(() => {
    if (!shell) return;
    let last = '';
    const put = () => {
      const boxes = covered
        ? []
        : [...root.current!.querySelectorAll<HTMLElement>('[data-site]')].map((el) => {
            const r = el.getBoundingClientRect();
            return { tab: el.dataset.site!, x: r.left, y: r.top, w: r.width, h: r.height };
          });
      const now = JSON.stringify([boxes, window.innerWidth, window.screenY]);
      if (now === last) return;
      last = now;
      void shell!.place(boxes);
    };
    put();
    const watch = new ResizeObserver(put);
    for (const el of root.current!.querySelectorAll('[data-site]')) watch.observe(el);
    window.addEventListener('resize', put);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', put);
    };
  }, [covered, shown, side, tabs]);

  return (
    <section ref={root} aria-label="Recherches" className="absolute inset-0 z-10 flex flex-col bg-bg">
      <Strip />
      <div className="flex min-h-0 flex-1 gap-2 p-2 pt-0 portrait:flex-col max-md:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 gap-2">
          {shown.map((id) => (
            <Pane key={id} tab={tabs.find((t) => t.id === id)!} />
          ))}
        </div>
        {side && <Side />}
      </div>
      {cutting && <Cutter key={cutting.picture} cut={cutting} />}
    </section>
  );
}

/** The tabs, and what stands over all of them. */
function Strip() {
  const { tabs, shown, active, side } = useDesk();
  const recs = useStore((s) => s.recs);
  const undos = useStore((s) => s.undo.length);
  return (
    <header className="flex h-[52px] shrink-0 items-center gap-1 px-2">
      <button
        type="button"
        onClick={() => {
          saveTyping();
          closeMap();
        }}
        title="Revenir à l’arbre"
        className="flex h-9 shrink-0 items-center gap-1 rounded-full pr-3.5 pl-1.5 font-semibold hover:bg-ink/[0.08]"
      >
        <ChevronLeft size={18} /> Arbre
      </button>
      <div role="tablist" aria-label="Onglets" className="mx-1 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
        {tabs.map((t) => {
          const r = t.register ? recs.get(t.register) : undefined;
          const name = r?.kind === 'register' ? registerName(r) : t.title || (t.url ? hostOf(t.url) : 'Nouvel onglet');
          return (
            <div key={t.id} className={`group flex h-9 max-w-[230px] min-w-[110px] shrink items-center rounded-full pr-1 ${t.id === active ? 'ui-active' : shown.includes(t.id) ? 'bg-ink/[0.09]' : 'text-ink-muted hover:bg-ink/[0.06]'}`}>
              <button type="button" role="tab" aria-selected={t.id === active} title={name} onClick={() => showTab(t.id)} className="flex h-full min-w-0 flex-1 items-center gap-2 pl-3 text-left font-medium">
                {r ? <BookOpen size={14} className="shrink-0" /> : <Globe size={14} className="shrink-0 opacity-60" />}
                <span className="truncate text-[13.5px]">{name}</span>
              </button>
              <button type="button" aria-label={`Fermer ${name}`} onClick={() => closeTab(t.id)} className="grid size-7 shrink-0 place-items-center rounded-full opacity-60 hover:bg-ink/[0.12] hover:opacity-100">
                <X size={14} />
              </button>
            </div>
          );
        })}
        <button type="button" aria-label="Nouvel onglet" title="Nouvel onglet" onClick={() => newTab()} className={iconButton}>
          <Plus size={17} />
        </button>
      </div>
      <button type="button" aria-label="Annuler" title="Annuler (Ctrl+Z)" disabled={undos === 0} onClick={undo} className={iconButton}>
        <Undo2 size={17} />
      </button>
      <button type="button" aria-pressed={shown.length === 2} aria-label="Côte à côte" title="Deux onglets côte à côte" onClick={sideBySide} className={`${iconButton} max-sm:hidden ${shown.length === 2 ? '!text-amber' : ''}`}>
        <Columns2 size={17} />
      </button>
      <button type="button" aria-pressed={side} aria-label="Volet" title={side ? 'Replier le volet' : 'Montrer le volet'} onClick={() => deskUi({ side: !side })} className={`${iconButton} ${side ? '!text-amber' : ''}`}>
        <PanelRight size={17} className="portrait:rotate-90" />
      </button>
    </header>
  );
}

function Pane({ tab }: { tab: Tab }) {
  const { active, shown } = useDesk();
  const two = shown.length === 2;
  const own = tab.id === active;
  return (
    <div onPointerDown={() => !own && deskUi({ active: tab.id })} data-testid="pane" className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[16px] border bg-surface ${two && own ? 'border-amber' : 'border-line'}`}>
      <Address key={tab.id} tab={tab} />
      {!tab.url ? (
        <FirstPage />
      ) : !shell ? (
        <Outside tab={tab} />
      ) : tab.error ? (
        <div role="alert" className="grid min-h-0 flex-1 place-items-center p-6 text-center">
          <div className="max-w-[380px]">
            <p className="font-display text-[20px] font-semibold">Ce site ne s’affiche pas</p>
            <p className="mt-2 text-ink-muted">Il est peut-être en panne, ou la connexion est coupée.</p>
            <button type="button" onClick={() => void shell!.go(tab.id, 'reload')} className={`${quietButton} mt-4`}>
              <RotateCw size={15} /> Réessayer
            </button>
          </div>
        </div>
      ) : (
        <div data-site={tab.id} className="min-h-0 flex-1 bg-field" />
      )}
    </div>
  );
}

function Address({ tab }: { tab: Tab }) {
  const [text, setText] = useState<string | null>(null);
  const locked = useStore((s) => s.readonly);
  const send = () => {
    const wanted = text?.trim() ?? '';
    setText(null);
    if (!wanted || wanted === tab.url) return;
    if (/^\S+\.\S+$/.test(wanted) && webUrl(wanted)) return void goTo(tab.id, wanted);
    const [site] = findSites(wanted);
    goTo(tab.id, site?.url ?? `https://duckduckgo.com/?q=${encodeURIComponent(wanted)}`);
  };
  if (!tab.url) return null;
  return (
    <form
      className="flex h-11 shrink-0 items-center gap-0.5 px-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        send();
      }}
    >
      {shell && (
        <>
          <button type="button" aria-label="Page précédente" disabled={!tab.back} onClick={() => void shell!.go(tab.id, 'back')} className={iconButton}>
            <ArrowLeft size={16} />
          </button>
          <button type="button" aria-label="Page suivante" disabled={!tab.forward} onClick={() => void shell!.go(tab.id, 'forward')} className={`${iconButton} max-sm:hidden`}>
            <ArrowRight size={16} />
          </button>
          <button type="button" aria-label={tab.loading ? 'Arrêter' : 'Recharger'} onClick={() => void shell!.go(tab.id, tab.loading ? 'stop' : 'reload')} className={iconButton}>
            {tab.loading ? <X size={16} /> : <RotateCw size={15} />}
          </button>
        </>
      )}
      <input
        aria-label="Adresse"
        value={text ?? hostOf(tab.url)}
        onFocus={(e) => {
          setText(tab.url);
          const input = e.target;
          requestAnimationFrame(() => input.select());
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setText(null)}
        onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
        spellCheck={false}
        autoComplete="off"
        className="field field-box !h-8 min-w-0 flex-1 !rounded-full !px-3.5 !py-0 text-[13.5px]"
      />
      {tab.page !== null && <PageBox tab={tab} />}
      <button type="button" aria-label="Ouvrir dans le navigateur" title="Ouvrir dans le navigateur" onClick={() => window.open(tab.url, '_blank', 'noopener')} className={`${iconButton} max-md:hidden`}>
        <ExternalLink size={15} />
      </button>
      {shell && !locked && (
        <button type="button" title="Garder un morceau de la page dans une fiche" onClick={() => void startCut(tab)} className="btn-amber ml-0.5 flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold">
          <Scissors size={14} /> Découper
        </button>
      )}
    </form>
  );
}

/** Where there is no browser inside: the site is in another window, and pictures come by the clipboard. */
function Outside({ tab }: { tab: Tab }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-[440px] text-center">
        <p className="font-display text-[21px] leading-tight font-semibold">{tab.title || hostOf(tab.url)} est ouvert dans une autre fenêtre</p>
        <p className="mt-2 leading-relaxed text-ink-muted">Copiez-y une capture, puis collez-la ici : elle ira dans la fiche de la personne, avec la page.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.open(tab.url, '_blank', 'noopener')} className={quietButton}>
            <ExternalLink size={16} /> Rouvrir le site
          </button>
          <button type="button" onClick={() => void pasteCut()} className={quietButton}>
            <ClipboardPaste size={16} /> Coller une capture
          </button>
        </div>
      </div>
      <div className="mx-auto mt-8 max-w-[440px]">
        <Install />
      </div>
    </div>
  );
}
async function pasteCut() {
  try {
    for (const c of await navigator.clipboard.read()) {
      const type = c.types.find((t) => t.startsWith('image/'));
      if (type) return cutFrom(await c.getType(type));
    }
    say('Il n’y a pas d’image à coller.');
  } catch {
    say('Le navigateur n’a pas donné accès au presse-papiers. Essayez Ctrl+V.');
  }
}

/** Each at an address that does not change. Alvéa's repository has the key that signs for Android. */
const WINDOWS = 'https://github.com/KikitoBk/Hestia/releases/download/app/Hestia.exe';
const ANDROID = 'https://github.com/KikitoBk/Alvea/releases/download/android/Hestia.apk';
function Install() {
  if (shell) return null;
  const android = /Android/.test(navigator.userAgent);
  return (
    <section aria-label="Application" className="rounded-[18px] bg-amber-soft p-5 text-left">
      <h3 className="font-display text-[18px] font-semibold">Lire les archives dans Hestia</h3>
      <p className="mt-1.5 leading-relaxed text-ink-muted">Les sites d’archives refusent de s’afficher dans une page web. L’application Hestia a son propre navigateur : les registres restent ouverts ici, chacun à sa page.</p>
      <a href={android ? ANDROID : WINDOWS} className={`${mainButton} mt-4`}>
        <Download size={16} /> {android ? 'Application Android' : 'Application Windows'}
      </a>
    </section>
  );
}

/** What a new tab shows: the archives one is most likely to want, and the registers under way. */
function FirstPage() {
  const recs = useStore((s) => s.recs);
  const [text, setText] = useState('');
  const found = findSites(text);
  const registers = registersOf(recs);
  const near = useMemo(() => {
    const count = new Map<string, number>();
    for (const r of recs.values()) for (const name of placeNames(r)) count.set(readPlace(name).dept, (count.get(readPlace(name).dept) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).flatMap(([code]) => archivesOf(code) ?? []).slice(0, 6);
  }, [recs]);
  const address = text.trim();
  const isAddress = /^\S+\.\S{2,}$/.test(address) && webUrl(address);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 max-sm:py-5">
      <div className="mx-auto flex max-w-[620px] flex-col gap-7">
        <div>
          <h2 className="font-display mb-4 text-[30px] leading-tight font-bold max-sm:text-[25px]">Où chercher ?</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (isAddress) openSite(address);
              else if (found[0]) openSite(found[0].url);
              else if (address) openSite(`https://duckduckgo.com/?q=${encodeURIComponent(address)}`);
            }}
          >
            <input autoFocus aria-label="Département ou adresse" value={text} onChange={(e) => setText(e.target.value)} placeholder="Un département, ou l’adresse d’un site" autoComplete="off" spellCheck={false} className="field field-box !h-12 !rounded-2xl !px-4 text-[16px]" />
          </form>
          {address && (
            <div className="mt-2 flex flex-col">
              {found.map((s) => (
                <SiteRow key={s.name} site={s} />
              ))}
              {found.length === 0 && <SiteRow site={{ name: isAddress ? address : `Chercher « ${address} » sur le web`, about: isAddress ? 'Aller à cette adresse' : 'DuckDuckGo', url: isAddress || `https://duckduckgo.com/?q=${encodeURIComponent(address)}` }} />}
            </div>
          )}
        </div>
        {!address && registers.length > 0 && (
          <Block title="Vos registres">
            {registers.map((r) => (
              <RegisterRow key={r.id} id={r.id} />
            ))}
          </Block>
        )}
        {!address && near.length > 0 && (
          <Block title="Les départements de l’arbre">
            {near.map((s) => (
              <SiteRow key={s.name} site={s} />
            ))}
          </Block>
        )}
        {!address && (
          <Block title="Ailleurs">
            {SITES.map((s) => (
              <SiteRow key={s.name} site={s} />
            ))}
          </Block>
        )}
        <Install />
      </div>
    </div>
  );
}
function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="font-display mb-1.5 text-[17px] font-semibold">{title}</h3>
      <div className="-mx-2.5 flex flex-col">{children}</div>
    </section>
  );
}
function SiteRow({ site }: { site: Site }) {
  return (
    <button type="button" onClick={() => openSite(site.url)} className={row}>
      <Globe size={17} className="shrink-0 text-ink-faint" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{site.name}</span>
        <span className="block truncate text-[13px] text-ink-faint">{site.about}</span>
      </span>
    </button>
  );
}
