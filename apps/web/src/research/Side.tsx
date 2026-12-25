import { censusesFor, censusOf, fullName, homeAt, leafAt, leavesOf, parseWhen, readPlace, registersOf, removeRegister, saySearch, searchPeople, shortPlace, yearOf, type Census, type Id, type LeafState, type Person, type Register } from '@hestia/model';
import { BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ExternalLink, Search, Trash2, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Choice, mainButton, quietButton } from '../components/Dialog';
import { Face } from '../components/Face';
import { TextField } from '../components/Fields';
import { yearsOf } from '../components/text';
import { commit, openPage, say, useStore } from '../state/store';
import { archivesOf, socface } from './archives';
import { change, deskUi, follow, mark, newTab, openOrigin, openSite, registerName, registerOf, rename, turnTo, useDesk, write, type Tab } from './desk';
import { PageBox, RegisterRow } from './bits';

/** Beside what is read: the register, page by page, or someone and the censuses they should be in. */
export function Side() {
  const { panel, tabs, active } = useDesk();
  const tab = tabs.find((t) => t.id === active)!;
  return (
    <aside aria-label="Volet des recherches" data-testid="side" className="flex min-h-0 w-[340px] shrink-0 flex-col overflow-hidden rounded-[16px] border border-line bg-surface portrait:h-[38%] portrait:w-full max-md:h-[42%] max-md:w-full">
      <div className="p-3 pb-2">
        <Choice label="Volet" value={panel} options={[['register', 'Registre'], ['person', 'Personne']]} onChange={(v) => deskUi({ panel: v })} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pt-1.5">{panel === 'register' ? <RegisterPanel key={tab.id} tab={tab} /> : <PersonPanel />}</div>
    </aside>
  );
}

const STATES: ReadonlyArray<readonly [LeafState, string, string]> = [
  ['seen', 'Rien', 'bg-ink/[0.16] text-ink'],
  ['again', 'À revoir', 'bg-warning/30 text-ink'],
  ['found', 'Trouvé', 'bg-amber text-[#2a1604]'],
];
const look = (s: LeafState | undefined) => STATES.find(([k]) => k === s)?.[2] ?? 'bg-field text-ink-faint';

function RegisterPanel({ tab }: { tab: Tab }) {
  const recs = useStore((s) => s.recs);
  const locked = useStore((s) => s.readonly);
  const register = registerOf(tab);
  const registers = registersOf(recs);
  if (!register) {
    return (
      <div className="flex flex-col gap-5">
        {tab.url && !locked ? (
          <section>
            <p className="mb-3 leading-relaxed text-ink-muted">Quand un registre est ouvert, suivez-le : Hestia retient les pages déjà lues, ce que vous y avez vu, et où vous en êtes.</p>
            <button type="button" onClick={() => follow(tab)} className={mainButton}>
              <BookOpen size={16} /> Suivre ce registre
            </button>
          </section>
        ) : (
          <p className="leading-relaxed text-ink-muted">Ouvrez un registre à gauche : les pages lues et vos remarques s’afficheront ici.</p>
        )}
        {registers.length > 0 && (
          <section aria-label="Registres suivis">
            <h3 className="font-display mb-1 text-[17px] font-semibold">Registres suivis</h3>
            <div className="-mx-1.5">
              {registers.map((r) => (
                <RegisterRow key={r.id} id={r.id} />
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }
  return <Reading tab={tab} register={register} locked={locked} />;
}

function Reading({ tab, register, locked }: { tab: Tab; register: Register; locked: boolean }) {
  const recs = useStore((s) => s.recs);
  const kin = useStore((s) => s.kin);
  const [told, setTold] = useState(!register.date && !register.place);
  const leaves = leavesOf(recs, register.id);
  const leaf = tab.page !== null ? leafAt(recs, register.id, tab.page) : undefined;
  // Another document was opened in the same tab.
  const strayed = tab.pages !== null && register.pages !== null && tab.pages !== register.pages;
  const places = useMemo(() => [...new Set(kin.people.flatMap((p) => [p.birth.place, p.death.place]).filter(Boolean))], [kin]);
  return (
    <div className="flex flex-col gap-4">
      <section>
        <button type="button" aria-expanded={told} onClick={() => setTold(!told)} className="flex w-full items-start gap-2 text-left">
          <span className="font-display min-w-0 flex-1 text-[19px] leading-tight font-semibold break-words">{registerName(register)}</span>
          <ChevronDown size={16} className={`mt-1 shrink-0 text-ink-faint ${told ? 'rotate-180' : ''}`} />
        </button>
        {told && (
          <div className="mt-2.5 flex flex-col gap-2">
            <Choice label="Genre" value={register.type} options={[['census', 'Recensement'], ['civil', 'Actes'], ['other', 'Autre']]} onChange={(type) => rename(register, { type })} />
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <TextField label="Année" value={register.date.replace('/', '-')} onSave={(v) => rename(register, { date: parseWhen(v) })} placeholder="Année" readOnly={locked} className="field-box" />
              <TextField label="Commune" value={register.place} onSave={(place) => rename(register, { place })} placeholder="Commune" readOnly={locked} list={places} className="field-box" />
            </div>
            <TextField label="Titre du registre" value={register.title} onSave={(title) => rename(register, { title })} placeholder="Titre" readOnly={locked} className="field-box" />
            <div className="flex gap-3 text-[13px]">
              <button type="button" onClick={() => change(tab.id, { register: null })} className="flex items-center gap-1.5 py-1 font-medium text-ink-muted hover:text-ink">
                <Unlink size={14} /> Pas ce registre
              </button>
              {!locked && (
                <button
                  type="button"
                  onClick={() => {
                    commit((d) => removeRegister(d, register.id));
                    say('Registre oublié. Les morceaux découpés restent dans les fiches.', { undo: true });
                  }}
                  className="flex items-center gap-1.5 py-1 font-medium text-ink-muted hover:text-danger"
                >
                  <Trash2 size={14} /> Ne plus suivre
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {strayed && (
        <section role="alert" className="rounded-xl bg-amber-soft p-3 text-[13.5px]">
          <p>Ce document a {tab.pages} pages, celui que vous suiviez en a {register.pages}. Est-ce un autre registre ?</p>
          <div className="mt-2 flex gap-3">
            <button type="button" onClick={() => follow(tab)} className="font-semibold text-amber">
              Suivre celui-ci
            </button>
            <button type="button" onClick={() => rename(register, { pages: tab.pages })} className="font-medium text-ink-muted">
              C’est le même
            </button>
          </div>
        </section>
      )}

      <section aria-label="Cette page">
        <div className="mb-2 flex items-center gap-1">
          <h3 className="font-display flex-1 text-[17px] font-semibold">Page</h3>
          <button type="button" aria-label="Page d’avant" disabled={!tab.page || tab.page < 2} onClick={() => void turnTo(tab, tab.page! - 1)} className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.08] disabled:opacity-30">
            <ChevronLeft size={17} />
          </button>
          <PageBox tab={tab} />
          <button type="button" aria-label="Page d’après" disabled={tab.pages !== null && tab.page === tab.pages} onClick={() => void turnTo(tab, (tab.page ?? 0) + 1)} className="grid size-8 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.08] disabled:opacity-30">
            <ChevronRight size={17} />
          </button>
        </div>
        {tab.page === null ? (
          <p className="text-[13.5px] text-ink-muted">Le numéro de page n’a pas pu être lu sur ce site : écrivez-le ci-dessus.</p>
        ) : (
          <>
            <div role="group" aria-label="Ce qu’il y a sur cette page" className="grid grid-cols-3 gap-1.5">
              {STATES.map(([state, label, tone]) => (
                <button key={state} type="button" disabled={locked} aria-pressed={leaf?.state === state} onClick={() => mark(tab, leaf?.state === state ? null : state)} className={`h-10 rounded-xl font-semibold transition-colors ${leaf?.state === state ? tone : 'bg-field text-ink-muted hover:bg-ink/[0.08] hover:text-ink'}`}>
                  {label}
                </button>
              ))}
            </div>
            <Remark key={`${register.id}.${tab.page}`} value={leaf?.text ?? ''} locked={locked} onSave={(text) => write(tab, text)} />
          </>
        )}
      </section>

      <Pages tab={tab} register={register} />

      {leaves.some((l) => l.text) && (
        <section aria-label="Vos remarques">
          <h3 className="font-display mb-1 text-[17px] font-semibold">Vos remarques</h3>
          {leaves
            .filter((l) => l.text)
            .map((l) => (
              <button key={l.id} type="button" onClick={() => void turnTo(tab, l.page)} className="flex w-full items-start gap-2.5 rounded-lg px-1 py-1.5 text-left hover:bg-ink/[0.06]">
                <span className={`mt-px grid h-6 min-w-8 shrink-0 place-items-center rounded-md px-1.5 text-[12.5px] font-semibold ${look(l.state)}`}>{l.page}</span>
                <span className="min-w-0 flex-1 text-[14px] break-words whitespace-pre-wrap">{l.text}</span>
              </button>
            ))}
        </section>
      )}
    </div>
  );
}

function Remark({ value, locked, onSave }: { value: string; locked: boolean; onSave(v: string): void }) {
  const [text, setText] = useState(value);
  return <textarea aria-label="Remarque sur cette page" value={text} readOnly={locked} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== value && onSave(text.trim())} placeholder="Noms vus, à vérifier…" rows={2} className="field field-box mt-2 resize-none text-[14px]" />;
}

/** Every page of the register, and what was made of it. */
function Pages({ tab, register }: { tab: Tab; register: Register }) {
  const recs = useStore((s) => s.recs);
  const leaves = leavesOf(recs, register.id);
  const total = Math.max(register.pages ?? 0, tab.page ?? 0, leaves.at(-1)?.page ?? 0);
  if (total === 0) return null;
  const by = new Map(leaves.map((l) => [l.page, l]));
  return (
    <section aria-label="Toutes les pages">
      <h3 className="font-display mb-2 text-[17px] font-semibold">
        {leaves.length} page{leaves.length > 1 ? 's' : ''} sur {total}
      </h3>
      <div className="grid max-h-[240px] grid-cols-[repeat(auto-fill,minmax(34px,1fr))] gap-1 overflow-y-auto">
        {Array.from({ length: Math.min(total, 1500) }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" title={by.get(n)?.text || undefined} aria-current={n === tab.page ? 'page' : undefined} aria-label={`Page ${n}${by.get(n) ? `, ${STATES.find(([k]) => k === by.get(n)!.state)![1].toLowerCase()}` : ''}`} onClick={() => void turnTo(tab, n)} className={`h-7 rounded-md text-[12px] font-medium ${look(by.get(n)?.state)} ${n === tab.page ? 'outline-2 -outline-offset-2 outline-amber' : ''}`}>
            {n}
          </button>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- someone

function PersonPanel() {
  const { person: id, tabs, active } = useDesk();
  const here = useStore((s) => s.here);
  const { kin, recs, readonly } = useStore();
  const [stuck, setStuck] = useState(false);
  const person = kin.person(id ?? here);
  const list = useMemo(() => (person ? censusesFor(recs, kin, person.id) : []), [recs, kin, person]);
  if (!person) return <Who onPick={(p) => deskUi({ person: p.id })} label="Qui cherchez-vous ?" />;
  const tab = tabs.find((t) => t.id === active)!;
  const register = registerOf(tab);
  const open = register ? censusOf(register) : null;
  const found = list.filter((c) => c.search?.found).length;
  const departments = [...new Set(list.map((c) => readPlace(c.place).dept).filter(Boolean))].flatMap((d) => archivesOf(d) ?? []);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => openPage(person.id)} title="Ouvrir sa fiche" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left">
          <Face person={person} size={42} />
          <span className="min-w-0">
            <span className="font-display block truncate text-[18px] leading-tight font-semibold">{fullName(person)}</span>
            <span className="block truncate text-[13px] text-ink-faint">{yearsOf(person)}</span>
          </span>
        </button>
        <button type="button" onClick={() => (deskUi({ person: null }), useStore.setState({ here: null }))} className="shrink-0 rounded-lg px-2 py-1 text-[13.5px] font-semibold text-amber hover:bg-amber-soft">
          Changer
        </button>
      </div>

      <section aria-label="Recensements">
        <h3 className="font-display mb-1 text-[17px] font-semibold">Recensements</h3>
        {list.length === 0 ? (
          <p className="text-[14px] leading-relaxed text-ink-muted">Aucun ne correspond à sa vie. Avec une date de naissance, même approximative, Hestia dira dans lesquels la personne devrait être.</p>
        ) : (
          <>
            <p className="mb-2 text-[13.5px] text-ink-muted">{found === 0 ? 'Ceux où cette personne devrait être.' : `${found} trouvé${found > 1 ? 's' : ''} sur ${list.length}.`}</p>
            <ul>
              {list.map((c) => (
                <CensusRow key={c.year} census={c} person={person} current={c.year === open} register={c.year === open ? register! : null} page={tab.page} locked={readonly} />
              ))}
            </ul>
          </>
        )}
      </section>

        <section aria-label="Où chercher">
          <h3 className="font-display mb-2 text-[17px] font-semibold">Où chercher</h3>
          <div className="flex flex-wrap gap-2">
            {departments.map((s) => (
              <button key={s.name} type="button" onClick={() => openSite(s.url)} className={`${quietButton} !h-9 !px-3 text-[14px]`}>
                {s.name}
              </button>
            ))}
            <button type="button" onClick={() => newTab()} className={`${quietButton} !h-9 !px-3 text-[14px]`}>
              {departments.length ? 'Ailleurs' : 'Choisir un département'}
            </button>
          </div>
        </section>

      <section>
        <button type="button" aria-expanded={stuck} onClick={() => setStuck(!stuck)} className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink-faint hover:text-ink">
          <CircleHelp size={15} /> Je suis bloqué
        </button>
        {stuck && (
          <div className="mt-2 rounded-xl bg-field p-3 text-[13.5px] leading-relaxed text-ink-muted">
            <p>SocFace, sur FranceArchives, a fait lire les recensements de 1836 à 1936 par une machine. On y cherche un nom directement. Essayez plusieurs orthographes.</p>
            <button type="button" onClick={() => openSite(socface(person.surname, person.given.split(/[\s,]+/)[0] ?? '', shortPlace(homeAt(kin, person.id, (yearOf(person.birth.date) ?? 1886) + 20))))} className="mt-2 flex items-center gap-1.5 font-semibold text-amber">
              <ExternalLink size={14} /> Chercher {fullName(person)}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function CensusRow({ census: c, person, current, register, page, locked }: { census: Census; person: Person; current: boolean; register: Register | null; page: number | null; locked: boolean }) {
  const recs = useStore((s) => s.recs);
  const where = c.search?.register ? recs.get(c.search.register) : undefined;
  const say_ = (found: boolean) => commit((d) => saySearch(d, person.id, c.year, c.search?.found === found ? null : found, register ? { register: register.id, page: found ? page : null } : null));
  const button = 'grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-60';
  return (
    <li className={`flex items-center gap-2 rounded-xl py-1 pr-1 pl-2.5 ${current ? 'bg-amber-soft' : ''}`}>
      <span className="w-11 shrink-0 text-[15px] font-semibold">{c.year}</span>
      <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink-muted">
        {where?.kind === 'register' && c.search!.found ? (
          <button type="button" onClick={() => openOrigin({ register: where.id, title: where.title, page: c.search!.page, url: (c.search!.page !== null && leafAt(recs, where.id, c.search!.page)?.url) || where.url })} className="max-w-full truncate font-medium text-amber hover:underline">
            {c.search!.page !== null ? `Page ${c.search!.page}` : 'Revoir'}
          </button>
        ) : c.search && !c.search.found ? (
          'Cherché, absent'
        ) : (
          <>
            {shortPlace(c.place) || 'Lieu inconnu'}
            {c.maybe && <span className="text-ink-faint"> (peut-être)</span>}
          </>
        )}
      </span>
      <button type="button" disabled={locked} aria-pressed={c.search?.found === true} aria-label={`${c.year} : trouvé`} title="Trouvé" onClick={() => say_(true)} className={`${button} ${c.search?.found ? 'bg-amber text-[#2a1604]' : 'text-ink-faint hover:bg-ink/[0.08] hover:text-ink'}`}>
        <Check size={16} />
      </button>
      <button type="button" disabled={locked} aria-pressed={c.search?.found === false} aria-label={`${c.year} : absent`} title="Cherché, absent" onClick={() => say_(false)} className={`${button} ${c.search?.found === false ? 'bg-ink/[0.16] text-ink' : 'text-ink-faint hover:bg-ink/[0.08] hover:text-ink'}`}>
        <X size={16} />
      </button>
    </li>
  );
}

/** Finds someone of the tree. */
export function Who({ label, onPick, autoFocus = true, first = [] }: { label: string; onPick(p: Person): void; autoFocus?: boolean; /** Offered before anything is typed. */ first?: Id[] }) {
  const kin = useStore((s) => s.kin);
  const [text, setText] = useState('');
  const found = text.trim() ? searchPeople(kin, text) : first.flatMap((id) => kin.person(id) ?? []);
  return (
    <div>
      <div className="relative">
        <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
        <input aria-label={label} placeholder={label} value={text} autoFocus={autoFocus} autoComplete="off" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && found[0] && (e.preventDefault(), onPick(found[0]))} className="field field-box !pl-9" />
      </div>
      <div className="mt-1.5">
        {found.map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 rounded-xl p-1.5 text-left hover:bg-ink/[0.07]">
            <Face person={p} size={32} />
            <span className="min-w-0 flex-1 truncate font-medium">{fullName(p)}</span>
            <span className="text-[13px] text-ink-faint">{yearsOf(p)}</span>
          </button>
        ))}
        {text.trim() && found.length === 0 && <p className="p-2 text-ink-muted">Personne de ce nom dans l’arbre.</p>}
      </div>
    </div>
  );
}
