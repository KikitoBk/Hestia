import { blankJourney, censusesFor, fullName, isDead, lifeOnMap, newId, outermost, papers, removeChildLink, removePartner, removePerson, type ChildLink, type Fact, type Id, type Item, type Journey, type Kin, type Person, type Sex, type Union, type UnionEnd } from '@hestia/model';
import { BookOpen, Camera, ChevronLeft, Ellipsis, Folder, LocateFixed, Map as MapIcon, Plus, Route, Trash2, Undo2, Unlink, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { addFiles } from '../board/add';
import { Choice } from '../components/Dialog';
import { Face } from '../components/Face';
import { DateField, TextField } from '../components/Fields';
import { Menu, MenuItem } from '../components/Menu';
import { AddItems, FocusItems } from '../components/Relatives';
import { InTrees } from '../components/Together';
import { lifeOf, linkTitle, NATURES, UNION_TYPES, unionLine, unionTitle, yearsOf } from '../components/text';
import { pickFiles } from '../data/files';
import { commit, loosen, openMap, openPage, patch, patchUi, putCards, say, saveTyping, seek, useStore } from '../state/store';
import { researchOn } from '../research/desk';
import { Docs, ItemActions } from './Docs';

/** The page of a person, a union or a child link, over the board. */
export function Fiche({ id }: { id: Id }) {
  const kin = useStore((s) => s.kin);
  const rec = useStore((s) => s.recs.get(id));
  const locked = useStore((s) => s.readonly);
  const panel = useRef<HTMLElement>(null);
  const close = () => {
    // What is being typed is saved as the field is left.
    saveTyping();
    openPage(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (e.key === 'Escape' && !s.viewing && !s.adding && !s.dialog) close();
    };
    window.addEventListener('keydown', onKey);
    // The phone's Back button closes the page rather than leaving the app.
    history.pushState({ fiche: true }, '');
    const onBack = () => {
      saveTyping();
      openPage(null);
    };
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onBack);
      if ((history.state as { fiche?: boolean } | null)?.fiche) history.back();
    };
  }, []);
  useEffect(() => {
    panel.current?.scrollTo({ top: 0 });
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
  }, [id]);

  if (rec?.kind !== 'person' && rec?.kind !== 'union' && rec?.kind !== 'child' && rec?.kind !== 'journey' && !(rec?.kind === 'item' && rec.type === 'folder')) return null;
  const title = rec.kind === 'journey' ? rec.title || 'Parcours' : rec.kind === 'item' ? rec.title || 'Dossier' : rec.kind === 'person' ? fullName(rec) : rec.kind === 'union' ? unionTitle(kin, rec) : linkTitle(kin, rec);
  return (
    <div className="scrim fixed inset-0 z-40 grid grid-cols-[minmax(0,1040px)] items-center justify-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <section
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal
        aria-label={title}
        data-testid="fiche"
        className="glass-strong animate-pop relative max-h-[min(880px,calc(100dvh-48px))] w-full overflow-y-auto overscroll-contain rounded-[24px] outline-none max-sm:h-dvh max-sm:max-h-none max-sm:rounded-none max-sm:border-0"
      >
        <div className="sticky top-0 z-10 float-right flex gap-1 p-3 max-sm:p-2">
          {!locked && rec.kind !== 'journey' && <Actions id={id} rec={rec} />}
          <button type="button" onClick={close} aria-label="Fermer" className="glass-strong grid size-10 place-items-center rounded-full text-ink-muted hover:text-ink">
            <X size={18} />
          </button>
        </div>
        {rec.kind === 'journey' ? <JourneyPage key={id} journey={rec} locked={locked} /> : rec.kind === 'item' ? <FolderPage key={id} folder={rec} locked={locked} /> : rec.kind === 'person' ? <PersonPage key={id} person={rec} locked={locked} /> : rec.kind === 'union' ? <UnionPage key={id} union={rec} locked={locked} /> : <LinkPage key={id} link={rec} locked={locked} />}
      </section>
    </div>
  );
}

function Actions({ id, rec }: { id: Id; rec: Person | Union | ChildLink | Item }) {
  const kin = useStore((s) => s.kin);
  return (
    <Menu label="Autres actions" align="right" width={270} buttonClass="glass-strong grid size-10 place-items-center rounded-full text-ink-muted hover:text-ink" button={<Ellipsis size={18} />}>
      {(close) => (
        <>
          {rec.kind === 'person' && (
            <>
              <AddItems from={id} close={close} />
              <FocusItems on={id} close={close} />
              <MenuItem
                icon={<LocateFixed size={16} />}
                onClick={() => {
                  close();
                  openPage(null);
                  seek(id);
                }}
              >
                Voir dans l’arbre
              </MenuItem>
              {rec.shift && (
                <MenuItem
                  icon={<Undo2 size={16} />}
                  onClick={() => {
                    close();
                    openPage(null);
                    putCards(new Map([[id, null]]));
                    seek(id);
                  }}
                >
                  Remettre à sa place dans l’arbre
                </MenuItem>
              )}
              <MenuItem
                danger
                icon={<Trash2 size={16} />}
                onClick={() => {
                  close();
                  commit((d) => {
                    loosen(d, id);
                    removePerson(d, id);
                  });
                  say(`${fullName(rec)} n’est plus dans l’arbre.`, { undo: true });
                }}
              >
                Supprimer cette personne
              </MenuItem>
            </>
          )}
          {rec.kind === 'item' && <ItemActions item={rec} close={close} />}
          {rec.kind === 'union' &&
            rec.partners.map((p) => (
              <MenuItem
                key={p}
                danger
                icon={<Unlink size={16} />}
                onClick={() => {
                  close();
                  commit((d) => removePartner(d, id, p));
                  say('Personne retirée du couple.', { undo: true });
                }}
              >
                Retirer {kin.person(p)?.given || 'cette personne'} du couple
              </MenuItem>
            ))}
          {rec.kind === 'child' && (
            <MenuItem
              danger
              icon={<Unlink size={16} />}
              onClick={() => {
                close();
                commit((d) => removeChildLink(d, id));
                say('Lien supprimé.', { undo: true });
              }}
            >
              Supprimer ce lien
            </MenuItem>
          )}
        </>
      )}
    </Menu>
  );
}

// ---------------------------------------------------------------- person

const FACT_NAMES = ['Baptême', 'Inhumation', 'Résidence', 'Études', 'Service militaire', 'Diplôme', 'Décoration', 'Nationalité', 'Naturalisation', 'Émigration', 'Langues', 'Surnom'];

function PersonPage({ person: p, locked }: { person: Person; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const set = (change: Partial<Person>) => patch<Person>(p.id, change);
  const setFact = (id: Id, change: Partial<Fact>) => set({ facts: p.facts.map((f) => (f.id === id ? { ...f, ...change } : f)) });
  const dead = isDead(p);
  const unions = kin.unionsOf(p.id);
  const parents = kin.parents(p.id);
  const siblings = kin.siblings(p.id);
  const show = (...values: string[]) => !locked || values.some(Boolean);

  return (
    <>
      <header className="flex items-center gap-5 p-6 pb-4 max-sm:gap-3.5 max-sm:p-4 max-sm:pt-5">
        <div className="group relative shrink-0">
          <button type="button" aria-label="Voir le portrait" disabled={!p.portrait} onClick={() => patchUi({ viewing: p.portrait })} className="block max-sm:hidden">
            <Face person={p} size={112} large />
          </button>
          <span className="sm:hidden">
            <Face person={p} size={76} />
          </span>
          {!locked && (
            <button
              type="button"
              aria-label="Choisir un portrait"
              title="Choisir un portrait"
              onClick={() =>
                void pickFiles('image/*', false).then(async (files) => {
                  if (files.length === 0) return;
                  patch<Person>(p.id, { portrait: null });
                  await addFiles(files, p.id);
                })
              }
              className="glass-strong absolute -right-2 -bottom-2 grid size-9 place-items-center rounded-full text-ink-muted hover:text-ink"
            >
              <Camera size={16} />
            </button>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap max-sm:min-h-[52px] max-sm:pr-[84px] sm:-ml-2.5">
            <TextField label="Prénom" value={p.given} onSave={(given) => set({ given })} placeholder="Prénom" readOnly={locked} className="font-display !w-auto max-w-full text-[32px] leading-tight font-bold max-sm:!px-1 max-sm:!py-0 max-sm:text-[24px]" style={{ fieldSizing: 'content' } as object} />
            <TextField label="Nom de naissance" value={p.surname} onSave={(surname) => set({ surname })} placeholder="Nom de naissance" readOnly={locked} className="font-display !w-auto max-w-full text-[32px] leading-tight font-bold max-sm:!px-1 max-sm:!py-0 max-sm:text-[24px]" style={{ fieldSizing: 'content' } as object} />
          </div>
          <p className="text-ink-muted max-sm:px-1">{lifeOf(p)}</p>
        </div>
      </header>

      <div className="grid gap-x-7 gap-y-6 p-6 pt-2 max-sm:p-4 md:grid-cols-[336px_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <InTrees id={p.id} />
          {show(p.birth.date, p.birth.place, p.death.date, p.death.place, p.job, p.usedName) && (
            <Section title="Repères">
              {show(p.birth.date, p.birth.place) && (
                <Row label="Naissance">
                  <DateField label="Date de naissance" value={p.birth.date} onSave={(date) => set({ birth: { ...p.birth, date } })} readOnly={locked} placeholder="Date" />
                  {show(p.birth.place) && <TextField label="Lieu de naissance" value={p.birth.place} onSave={(place) => set({ birth: { ...p.birth, place } })} placeholder="Lieu" readOnly={locked} />}
                </Row>
              )}
              {(dead || !locked) && (
                <Row label="Décès">
                  {dead ? (
                    <>
                      <DateField label="Date de décès" value={p.death.date} onSave={(date) => set({ death: { ...p.death, date }, dead: true })} readOnly={locked} placeholder="Date inconnue" />
                      {show(p.death.place) && <TextField label="Lieu de décès" value={p.death.place} onSave={(place) => set({ death: { ...p.death, place }, dead: true })} placeholder="Lieu" readOnly={locked} />}
                      {!locked && !p.death.date && !p.death.place && (
                        <button type="button" onClick={() => set({ dead: false })} className="px-2.5 pb-1 text-left text-[13px] text-ink-faint underline-offset-2 hover:text-ink hover:underline">
                          En vie
                        </button>
                      )}
                    </>
                  ) : (
                    <button type="button" onClick={() => set({ dead: true })} className="field text-left text-ink-faint">
                      Renseigner un décès
                    </button>
                  )}
                </Row>
              )}
              {show(p.job) && (
                <Row label="Métier">
                  <TextField label="Métier" value={p.job} onSave={(job) => set({ job })} placeholder="Métier" readOnly={locked} />
                </Row>
              )}
              {show(p.usedName) && (
                <Row label="Nom d’usage">
                  <TextField label="Nom d’usage" value={p.usedName} onSave={(usedName) => set({ usedName })} placeholder="S’il est différent" readOnly={locked} />
                </Row>
              )}
              {!locked && <Choice<Sex> label="Sexe" value={p.sex} onChange={(sex) => set({ sex })} options={[['f', 'Femme'], ['m', 'Homme'], ['', 'Non précisé']]} />}
            </Section>
          )}

          {show(...p.facts.map((f) => f.label)) && (
            <Section
              title="Autres informations"
              action={
                !locked && (
                  <button type="button" onClick={() => set({ facts: [...p.facts, { id: newId(), label: '', text: '', date: '', place: '' }] })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-amber hover:bg-amber-soft">
                    <Plus size={14} /> Ajouter
                  </button>
                )
              }
            >
              {p.facts.map((f) => (
                <div key={f.id} className="group relative rounded-xl bg-surface p-1">
                  <TextField label="Intitulé" value={f.label} onSave={(label) => setFact(f.id, { label })} placeholder="Intitulé (baptême, études…)" list={FACT_NAMES} readOnly={locked} className="!py-1 pr-9 font-semibold" />
                  {show(f.text) && <TextField label="Détail" value={f.text} onSave={(text) => setFact(f.id, { text })} placeholder="Détail" readOnly={locked} className="!py-1" />}
                  {show(f.date, f.place) && (
                    <div className="flex">
                      {show(f.date) && <DateField label="Date" value={f.date} onSave={(date) => setFact(f.id, { date })} placeholder="Date" readOnly={locked} className="!py-1 text-ink-muted" />}
                      {show(f.place) && <TextField label="Lieu" value={f.place} onSave={(place) => setFact(f.id, { place })} placeholder="Lieu" readOnly={locked} className="flex-1 !py-1 text-ink-muted" />}
                    </div>
                  )}
                  {!locked && (
                    <button type="button" aria-label={`Supprimer ${f.label || 'cette information'}`} onClick={() => set({ facts: p.facts.filter((x) => x.id !== f.id) })} className="absolute top-1 right-1 grid size-7 place-items-center rounded-lg text-ink-faint hover:text-danger">
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
            </Section>
          )}

          <Section
            title="Famille"
            action={
              !locked && (
                <Menu label="Ajouter un proche" align="right" width={230} buttonClass="flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-amber hover:bg-amber-soft" button={<><Plus size={14} /> Ajouter</>}>
                  {(close) => <AddItems from={p.id} close={close} />}
                </Menu>
              )
            }
          >
            {parents.length > 0 && <People label="Parents" ids={parents} />}
            {unions.map((u) => {
              const other = u.partners.find((x) => x !== p.id);
              const kids = kin.childrenOf(u.id).map((l) => l.child);
              return (
                <div key={u.id} className="flex flex-col gap-1.5">
                  <button type="button" onClick={() => openPage(u.id)} className="self-start text-left text-[13px] text-ink-muted underline decoration-line-strong underline-offset-3 hover:text-ink">
                    {other ? unionLine(u) : 'Autre parent inconnu'}
                  </button>
                  <People ids={[...(other ? [other] : []), ...kids]} childrenFrom={other ? 1 : 0} />
                </div>
              );
            })}
            {siblings.length > 0 && <People label="Frères et sœurs" ids={siblings} />}
            {parents.length + unions.length + siblings.length === 0 && <p className="text-ink-faint">Personne n’est encore relié.</p>}
          </Section>

          <OnMap person={p} locked={locked} />
          {!locked && <InRegisters person={p} />}
        </div>
        <Docs target={p.id} locked={locked} />
      </div>
    </>
  );
}

/** The censuses they should be in, and how many were found. */
function InRegisters({ person: p }: { person: Person }) {
  const kin = useStore((s) => s.kin);
  const recs = useStore((s) => s.recs);
  const all = censusesFor(recs, kin, p.id);
  if (all.length === 0) return null;
  const found = all.filter((c) => c.search?.found).length;
  return (
    <Section title="Recherches">
      <button type="button" onClick={() => researchOn(p.id)} className="flex items-center gap-3 rounded-xl p-1.5 pr-3 text-left hover:bg-surface-2">
        <span className="grid size-[34px] shrink-0 place-items-center rounded-[11px] bg-amber-soft text-amber">
          <BookOpen size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Recensements</span>
          <span className="block text-[13px] text-ink-faint">{found ? `${found} trouvé${found > 1 ? 's' : ''} sur ${all.length}` : `${all.length} où chercher`}</span>
        </span>
      </button>
    </Section>
  );
}

/** Their life, and their journeys, on the map. */
function OnMap({ person: p, locked }: { person: Person; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const journeys = kin.journeysOf(p.id);
  const life = lifeOnMap(kin, p.id).length;
  if (locked && journeys.length + life === 0) return null;
  const row = 'flex items-center gap-3 rounded-xl p-1.5 pr-3 text-left hover:bg-surface-2';
  const badge = 'grid size-[34px] shrink-0 place-items-center rounded-[11px] bg-amber-soft text-amber';
  return (
    <Section
      title="Sur la carte"
      action={
        !locked && (
          <button
            type="button"
            onClick={() => {
              const made = blankJourney({ person: p.id });
              commit((d) => d.put(made));
              openMap(made.id);
            }}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-amber hover:bg-amber-soft"
          >
            <Plus size={14} /> Parcours
          </button>
        )
      }
    >
      <div className="flex flex-col gap-1">
        {life > 0 && (
          <button type="button" onClick={() => openMap(`life.${p.id}`)} className={row}>
            <span className={badge}>
              <MapIcon size={17} />
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">Sa vie</span>
            <span className="shrink-0 text-[12.5px] text-ink-faint">
              {life} lieu{life > 1 ? 'x' : ''}
            </span>
          </button>
        )}
        {journeys.map((j) => (
          <button key={j.id} type="button" onClick={() => openMap(j.id)} className={row}>
            <span className={badge}>
              <Route size={17} />
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{j.title || 'Parcours'}</span>
            <span className="shrink-0 text-[12.5px] text-ink-faint">
              {j.steps.length} étape{j.steps.length > 1 ? 's' : ''}
            </span>
          </button>
        ))}
        {life + journeys.length === 0 && <p className="text-ink-faint">Une guerre, une traversée… étape par étape.</p>}
      </div>
    </Section>
  );
}

function People({ ids, label, childrenFrom }: { ids: Id[]; label?: string; childrenFrom?: number }) {
  const kin = useStore((s) => s.kin);
  return (
    <div>
      {label && <p className="mb-1.5 text-[13px] text-ink-muted">{label}</p>}
      <div className="flex flex-col gap-1">
        {ids.map((id, i) => {
          const p = kin.person(id);
          return (
            p && (
              <button key={id} type="button" onClick={() => openPage(id)} className={`flex items-center gap-2.5 rounded-xl p-1 pr-3 text-left hover:bg-surface-2 ${childrenFrom !== undefined && i >= childrenFrom ? 'ml-6' : ''}`}>
                <Face person={p} size={34} />
                <span className="min-w-0 flex-1 truncate font-medium">{fullName(p)}</span>
                <span className="shrink-0 text-[12.5px] text-ink-faint">{yearsOf(p)}</span>
              </button>
            )
          );
        })}
      </div>
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex min-h-7 items-center justify-between">
        <h3 className="font-display text-[17px] font-semibold">{title}</h3>
        {action}
      </div>
      <div className="flex flex-col gap-2.5">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-start">
      <p className="py-[7px] text-[13px] text-ink-muted">{label}</p>
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- folder

/** Whose page or folder an item is in, by name; null on the board. */
function holderName(kin: Kin, id: Id | null): string | null {
  const link = kin.unions.flatMap((u) => kin.childrenOf(u.id)).find((l) => l.id === id);
  if (kin.item(id)) return kin.item(id)!.title || 'Dossier';
  if (kin.person(id)) return fullName(kin.person(id));
  if (kin.union(id)) return unionTitle(kin, kin.union(id)!);
  if (kin.journey(id)) return kin.journey(id)!.title || 'Parcours';
  return link ? linkTitle(kin, link) : null;
}

function FolderPage({ folder: f, locked }: { folder: Item; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const holder = holderName(kin, f.target);
  const whose = kin.item(f.target) ? holderName(kin, outermost(kin, f).target) : null;
  const n = papers(kin, f.id);
  return (
    <>
      <header className="flex items-center gap-4 p-6 pb-3 max-sm:p-4 max-sm:pt-5">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-amber-soft text-amber max-sm:size-13">
          <Folder size={28} />
        </span>
        <div className="min-w-0 flex-1">
          {holder && (
            <button type="button" onClick={() => openPage(f.target)} className="mb-0.5 flex max-w-full items-center gap-1 pr-24 text-[13.5px] text-ink-muted hover:text-ink">
              <ChevronLeft size={15} className="shrink-0" />
              <span className="truncate">{whose ? `${whose}, ${holder}` : holder}</span>
            </button>
          )}
          <TextField label="Nom du dossier" autoFocus={!locked && !f.title} value={f.title} onSave={(title) => patch<Item>(f.id, { title })} placeholder={locked ? 'Dossier' : 'Nom du dossier'} readOnly={locked} className="font-display -ml-2.5 !w-[calc(100%-84px)] text-[28px] leading-tight font-bold max-sm:!w-full max-sm:text-[22px]" />
          <p className="text-ink-muted">{n === 0 ? 'Vide' : `${n} élément${n > 1 ? 's' : ''}`}</p>
        </div>
      </header>
      <div className="p-6 pt-2 max-sm:p-4">
        <Docs target={f.id} locked={locked} />
      </div>
    </>
  );
}

/** The documents of a journey: pages of a war diary, letters… Its steps are on the map. */
function JourneyPage({ journey: j, locked }: { journey: Journey; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const p = kin.person(j.person);
  return (
    <>
      <header className="flex items-center gap-4 p-6 pb-3 max-sm:p-4 max-sm:pt-5">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-amber-soft text-amber max-sm:size-13">
          <Route size={28} />
        </span>
        <div className="min-w-0 flex-1 pr-14">
          <button type="button" onClick={() => openPage(j.person)} className="mb-0.5 flex max-w-full items-center gap-1 text-[13.5px] text-ink-muted hover:text-ink">
            <ChevronLeft size={15} className="shrink-0" />
            <span className="truncate">{fullName(p)}</span>
          </button>
          <TextField label="Nom du parcours" value={j.title} onSave={(title) => patch<Journey>(j.id, { title })} placeholder={locked ? 'Parcours' : 'Nom du parcours'} readOnly={locked} className="font-display -ml-2.5 text-[28px] leading-tight font-bold max-sm:text-[22px]" />
          <button type="button" onClick={() => openMap(j.id)} className="flex items-center gap-1.5 font-medium text-amber hover:underline">
            <MapIcon size={15} /> Voir sur la carte
          </button>
        </div>
      </header>
      <div className="p-6 pt-2 max-sm:p-4">
        <Docs target={j.id} locked={locked} />
      </div>
    </>
  );
}

// ---------------------------------------------------------------- links

function UnionPage({ union: u, locked }: { union: Union; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const set = (change: Partial<Union>) => patch<Union>(u.id, change);
  const kids = kin.childrenOf(u.id).map((l) => l.child);
  return (
    <>
      <LinkHeader title={unionTitle(kin, u)} line={u.partners.length ? unionLine(u) : 'Frères et sœurs dont les parents ne sont pas renseignés'} people={u.partners} />
      <div className="grid gap-x-7 gap-y-6 p-6 pt-2 max-sm:p-4 md:grid-cols-[336px_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <InTrees id={u.id} />
          {u.partners.length > 0 && !locked && (
            <Section title="Union">
              <Choice label="Type d’union" value={u.type} options={UNION_TYPES} onChange={(type) => set({ type })} />
              <Row label={u.type === 'marriage' ? 'Mariage' : 'Début'}>
                <DateField label="Date de l’union" value={u.start.date} onSave={(date) => set({ start: { ...u.start, date } })} placeholder="Date" />
                <TextField label="Lieu de l’union" value={u.start.place} onSave={(place) => set({ start: { ...u.start, place } })} placeholder="Lieu" />
              </Row>
              <Row label="Fin">
                <select aria-label="Fin de l’union" value={u.end} onChange={(e) => set({ end: e.target.value as UnionEnd, ...(e.target.value ? {} : { endDate: '' }) })} className="field">
                  <option value="">Aucune</option>
                  <option value="divorce">Divorce</option>
                  <option value="separation">Séparation</option>
                </select>
                {u.end && <DateField label="Date de fin" value={u.endDate} onSave={(endDate) => set({ endDate })} placeholder="Date" />}
              </Row>
            </Section>
          )}
          <Section
            title="Famille"
            action={
              !locked &&
              u.partners[0] && (
                <button type="button" onClick={() => patchUi({ adding: { role: 'child', from: u.partners[0]! } })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] font-medium text-amber hover:bg-amber-soft">
                  <Plus size={14} /> Enfant
                </button>
              )
            }
          >
            {u.partners.length > 0 && <People ids={u.partners} />}
            {kids.length > 0 && <People label={u.partners.length ? 'Enfants' : undefined} ids={kids} />}
          </Section>
        </div>
        <Docs target={u.id} locked={locked} />
      </div>
    </>
  );
}

function LinkPage({ link: l, locked }: { link: ChildLink; locked: boolean }) {
  const kin = useStore((s) => s.kin);
  const nature = NATURES.find(([n]) => n === l.nature)![1];
  return (
    <>
      <LinkHeader title={linkTitle(kin, l)} line={nature} people={[l.child]} />
      <div className="grid gap-x-7 gap-y-6 p-6 pt-2 max-sm:p-4 md:grid-cols-[336px_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          {!locked && (
            <Section title="Nature du lien">
              <Choice label="Nature du lien" value={l.nature} options={NATURES} onChange={(n) => patch<ChildLink>(l.id, { nature: n })} />
            </Section>
          )}
          <Section title="Famille">
            <People label={kin.person(l.child)?.sex === 'f' ? 'Fille' : kin.person(l.child)?.sex === 'm' ? 'Fils' : 'Enfant'} ids={[l.child]} />
            {(kin.union(l.union)?.partners.length ?? 0) > 0 && <People label="Parents" ids={kin.union(l.union)!.partners} />}
          </Section>
        </div>
        <Docs target={l.id} locked={locked} />
      </div>
    </>
  );
}

function LinkHeader({ title, line, people }: { title: string; line: string; people: Id[] }) {
  const kin = useStore((s) => s.kin);
  return (
    <header className="flex items-center gap-5 p-6 pb-4 max-sm:gap-3.5 max-sm:p-4 max-sm:pt-5">
      <div className="flex shrink-0 -space-x-4">{people.map((id) => kin.person(id) && <Face key={id} person={kin.person(id)!} size={64} />)}</div>
      <div className="min-w-0 max-sm:pr-[84px]">
        <h2 className="font-display text-[28px] leading-tight font-bold max-sm:text-[21px]">{title}</h2>
        <p className="mt-1 text-ink-muted">{line}</p>
      </div>
    </header>
  );
}
