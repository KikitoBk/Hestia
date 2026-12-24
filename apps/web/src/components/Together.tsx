import { fullName, guessSame, joinTrees, makeSame, makeSource, readKin, searchPeople, tiesOf, type Guess, type Id, type Origin, type Part, type Person } from '@hestia/model';
import { FolderInput, Pencil, Search, Split, TriangleAlert, UserRoundSearch, UsersRound } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { readIncoming } from '../data/exchange';
import { pickFiles } from '../data/files';
import { addTree, arrange, newTree, openIn, openTree, patchUi, say, theStorage, useStore, type Together } from '../state/store';
import { Dialog, mainButton, quietButton } from './Dialog';
import { Face } from './Face';
import { yearsOf } from './text';

/** Several trees seen as one: choosing them, saying who is in both, and what shows it on the board. */

/** One colour a tree, the same on the cards, in the bar and in the pages. */
const COLOURS = ['#7fd1c4', '#c79bf2', '#f2cf5b', '#f08a6b', '#9db8f0'];
export const colourOf = (t: Together, tree: Id): string => COLOURS[t.parts.findIndex((p) => p.tree === tree) % COLOURS.length] ?? '#b9a48d';
export function Dot({ colour, size = 9 }: { colour: string; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: colour }} />;
}

// ---------------------------------------------------------------- choosing the trees

export function JoinTrees() {
  const { trees, tree } = useStore();
  const all = trees.filter((t) => !t.joined);
  const [chosen, setChosen] = useState<Id[]>(tree && !tree.joined ? [tree.id] : []);
  const [counts, setCounts] = useState<ReadonlyMap<Id, number>>(new Map());
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => patchUi({ dialog: null });
  // In the order they were ticked: where two trees disagree, the first one is shown.
  const picked = chosen.flatMap((id) => all.find((t) => t.id === id) ?? []);
  const names = picked.map((t) => t.title || 'Arbre sans nom');
  const likely = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : '';
  const ids = all.map((t) => t.id).join();
  useEffect(() => {
    let on = true;
    void Promise.all(ids.split(',').filter(Boolean).map(async (id) => [id, (await theStorage().load(id)).filter((r) => r.kind === 'person').length] as const)).then(
      (list) => on && setCounts(new Map(list)),
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [ids]);

  const bring = async () => {
    const [file] = await pickFiles('.ged,.gedcom,.gdz,.zip,.hestia', false);
    if (!file) return;
    setBusy(true);
    try {
      const incoming = await readIncoming(theStorage(), file);
      const made = await addTree(incoming.title || 'Arbre importé', incoming.recs);
      setChosen((c) => [...c, made.id]);
    } catch {
      say('Ce fichier n’a pas pu être lu. Il faut un export GEDCOM (.ged), un .zip qui en contient un, ou une sauvegarde Hestia.');
    }
    setBusy(false);
  };
  const join = async () => {
    setBusy(true);
    try {
      const parts: Part[] = [];
      for (const t of picked) parts.push({ tree: t.id, title: t.title, recs: new Map((await theStorage().load(t.id)).map((r) => [r.id, r])) });
      const sure = guessSame(parts, new Map()).filter((g) => g.sure);
      const own = [...parts.map((p, i) => makeSource(p.tree, p.title, i)), ...sure.map((g) => makeSame(g.a.id, g.b.id))];
      const shown = joinTrees(parts, new Map(own.map((r) => [r.id, r] as const))).recs;
      await newTree((title ?? likely).trim() || likely, own, { dialog: 'same', people: [...shown.values()].filter((r) => r.kind === 'person').length });
    } catch {
      setBusy(false);
      say('Ces arbres n’ont pas pu être réunis.');
    }
  };

  return (
    <Dialog title="Réunir des arbres" onClose={close} busy={busy}>
      <p className="mb-4 leading-relaxed text-ink-muted">Hestia les montre ensemble, comme un seul arbre. Chacun reste à part : ce que vous y changez se voit aussi dans la réunion.</p>
      <div role="group" aria-label="Arbres à réunir" className="flex flex-col gap-1">
        {all.map((t) => (
          <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-xl bg-surface px-3 py-2.5 hover:bg-surface-2">
            <input type="checkbox" checked={chosen.includes(t.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, t.id] : chosen.filter((c) => c !== t.id))} className="size-4 accent-[#f59e2b]" />
            <span className="min-w-0 flex-1 truncate font-medium">{t.title || 'Arbre sans nom'}</span>
            {counts.has(t.id) && (
              <span className="shrink-0 text-[13px] text-ink-faint">
                {counts.get(t.id)} personne{counts.get(t.id)! > 1 ? 's' : ''}
              </span>
            )}
          </label>
        ))}
      </div>
      <button type="button" disabled={busy} onClick={() => void bring()} className={`${quietButton} mt-2.5 w-full`}>
        <FolderInput size={16} /> Importer un autre arbre
      </button>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-faint">Un arbre fait ailleurs (MyHeritage, Geneanet…) s’importe par son fichier GEDCOM. Sur MyHeritage : « Arbre », « Gérer les arbres », « Exporter vers GEDCOM ».</p>
      {chosen.length > 1 && (
        <label className="mt-4 block">
          <span className="mb-1 block text-[13px] font-medium text-ink-muted">Nom de la réunion</span>
          <input value={title ?? likely} onChange={(e) => setTitle(e.target.value)} className="field field-box" />
        </label>
      )}
      <div className="mt-5 flex justify-end">
        <button type="button" disabled={busy || chosen.length < 2} onClick={() => void join()} className={mainButton}>
          <UsersRound size={16} /> Réunir
        </button>
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- who is in both

type Found = { person: Person; tree: Id };
const personIn = (t: Together, o: Origin): Person | undefined => {
  const r = t.parts.find((p) => p.tree === o.tree)?.recs.get(o.id);
  return r?.kind === 'person' ? r : undefined;
};

export function SamePeople() {
  const together = useStore((s) => s.together);
  const matching = useStore((s) => s.matching);
  const guesses = useMemo(() => (together ? guessSame(together.parts, together.own) : []), [together]);
  const before = useRef(together?.own);
  if (!together) return null;
  const close = () => {
    // The trees have come together or apart: what was in view is no longer there.
    const moved = together.own !== before.current;
    patchUi({ dialog: null, matching: null, ...(moved && { frame: useStore.getState().frame + 1, whole: false }) });
  };
  const tied = [...together.from.values()].filter((all) => all.length > 1 && tiesOf(together.own, all).length > 0);
  const say2 = (a: Id, b: Id, yes: boolean) => arrange((d) => d.put(makeSame(a, b, yes)));

  return (
    <Dialog title="Qui est dans plusieurs arbres ?" onClose={close} width={720}>
      <p className="mb-5 leading-relaxed text-ink-muted">Reliez les personnes qui sont les mêmes : elles ne font plus qu’une carte, et les arbres se rejoignent par elles.</p>
      {guesses.length > 0 && (
        <Part2 title="À confirmer">
          {guesses.map((g) => (
            <GuessRow key={`${g.a.id} ${g.b.id}`} guess={g} together={together} onSay={(yes) => say2(g.a.id, g.b.id, yes)} />
          ))}
        </Part2>
      )}
      <Part2 title={guesses.length > 0 ? 'Relier quelqu’un d’autre' : 'Relier deux personnes'}>
        <ByHand key={matching} together={together} start={matching} onSay={(a, b) => say2(a, b, true)} />
      </Part2>
      {tied.length > 0 && (
        <Part2 title={`Reliées (${tied.length})`}>
          {tied.map((all) => (
            <div key={all[0]!.id} role="group" aria-label={fullName(personIn(together, all[0]!))} className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
              <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-2">
                {all.map((o) => (
                  <Who key={o.tree + o.id} together={together} origin={o} />
                ))}
              </div>
              <button type="button" onClick={() => arrange((d) => tiesOf(together.own, all).forEach((s) => d.drop(s.id)))} className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-surface-3 hover:text-ink">
                <Split size={14} /> Séparer
              </button>
            </div>
          ))}
        </Part2>
      )}
    </Dialog>
  );
}

function Part2({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mb-6 last:mb-0">
      <h3 className="font-display mb-1.5 text-[17px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Who({ together, origin }: { together: Together; origin: Origin }) {
  const p = personIn(together, origin);
  if (!p) return null;
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Face person={p} size={36} />
      <span className="min-w-0">
        <span className="block truncate leading-tight font-medium">{fullName(p)}</span>
        <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
          <Dot colour={colourOf(together, origin.tree)} size={7} />
          <span className="truncate">{[yearsOf(p), p.birth.place.split(',')[0]].filter(Boolean).join(', ') || together.parts.find((t) => t.tree === origin.tree)?.title}</span>
        </span>
      </span>
    </span>
  );
}

function GuessRow({ guess, together, onSay }: { guess: Guess; together: Together; onSay(yes: boolean): void }) {
  return (
    <div role="group" aria-label={fullName(personIn(together, guess.a))} className="border-t border-line py-2.5 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="grid min-w-[240px] flex-1 gap-1.5 sm:grid-cols-2">
          <Who together={together} origin={guess.a} />
          <Who together={together} origin={guess.b} />
        </div>
        <div className="flex shrink-0 gap-1.5 max-sm:w-full">
          <button type="button" onClick={() => onSay(true)} className="h-9 rounded-xl bg-amber-soft px-3 font-semibold text-amber hover:brightness-125 max-sm:flex-1">
            Même personne
          </button>
          <button type="button" onClick={() => onSay(false)} className="h-9 rounded-xl px-3 font-medium text-ink-muted hover:bg-surface-3 hover:text-ink max-sm:flex-1">
            Non
          </button>
        </div>
      </div>
      <p className="mt-1.5 text-[12.5px] text-ink-faint">{guess.why.join(', ').replace(/^./, (c) => c.toUpperCase())}</p>
    </div>
  );
}

/** Two people found by their names, whatever the trees call them. */
function ByHand({ together, start, onSay }: { together: Together; start: Id | null; onSay(a: Id, b: Id): void }) {
  const from = start ? together.from.get(start)?.[0] : undefined;
  const given = from && personIn(together, from);
  const [one, setOne] = useState<Found | null>(given ? { person: given, tree: from.tree } : null);
  const [two, setTwo] = useState<Found | null>(null);
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Pick label="Une personne" together={together} value={one} except={two?.tree} onPick={setOne} />
      <Pick label="La même, dans un autre arbre" together={together} value={two} except={one?.tree} onPick={setTwo} autoFocus={start !== null} />
      <button
        type="button"
        disabled={!one || !two}
        onClick={() => {
          onSay(one!.person.id, two!.person.id);
          setOne(null);
          setTwo(null);
        }}
        className={`${mainButton} max-sm:w-full`}
      >
        Relier
      </button>
    </div>
  );
}
function Pick({ label, together, value, except, onPick, autoFocus }: { label: string; together: Together; value: Found | null; /** The tree of the other one. */ except: Id | undefined; onPick(f: Found | null): void; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const kins = useMemo(() => together.parts.map((p) => ({ tree: p.tree, kin: readKin(p.recs) })), [together.parts]);
  const found = kins.filter((k) => k.tree !== except).flatMap((k) => searchPeople(k.kin, text, 5).map((person) => ({ person, tree: k.tree })));
  return (
    <div className="min-w-[210px] flex-1">
      {value ? (
        <button type="button" aria-label={`${label} : ${fullName(value.person)}, changer`} onClick={() => onPick(null)} className="flex w-full items-center rounded-xl border border-line-strong bg-surface px-2 py-1 text-left hover:bg-surface-3">
          <Who together={together} origin={{ tree: value.tree, id: value.person.id }} />
        </button>
      ) : (
        <>
          <div className="relative">
            <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-faint" />
            <input aria-label={label} placeholder={label} value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} autoComplete="off" className="field field-box !pl-9" />
          </div>
          {found.length > 0 && (
            <div className="mt-1 flex flex-col">
              {found.map((f) => (
                <button
                  key={f.tree + f.person.id}
                  type="button"
                  onClick={() => {
                    onPick(f);
                    setText('');
                  }}
                  className="rounded-xl p-1.5 text-left hover:bg-surface-2"
                >
                  <Who together={together} origin={{ tree: f.tree, id: f.person.id }} />
                </button>
              ))}
            </div>
          )}
          {text.trim() && found.length === 0 && <p className="px-2 pt-1.5 text-[13px] text-ink-muted">Personne de ce nom.</p>}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- on the board, and in the pages

/** Which colour is which tree, and how many people they share. */
export function JoinBar() {
  const { together, trees } = useStore();
  const guesses = useMemo(() => (together ? guessSame(together.parts, together.own).length : 0), [together]);
  if (!together) return null;
  const shared = [...together.from].filter(([id, all]) => all.length > 1 && useStore.getState().kin.person(id)).length;
  const button = 'flex h-10 min-w-0 items-center gap-2 rounded-full px-3 font-medium text-ink-muted transition-colors hover:bg-ink/[0.08] hover:text-ink max-sm:px-2.5';
  return (
    <div role="group" aria-label="Arbres réunis" className="liquid fixed inset-x-2.5 bottom-5 z-20 mx-auto flex w-fit flex-wrap items-center justify-center gap-0.5 rounded-[24px] p-1 max-sm:bottom-3">
      {together.parts.map((p) => (
        <button key={p.tree} type="button" title={`Ouvrir « ${p.title} »`} onClick={() => void openTree(trees.find((t) => t.id === p.tree)!)} className={`${button} max-w-[220px]`}>
          <Dot colour={colourOf(together, p.tree)} /> <span className="truncate">{p.title || 'Arbre sans nom'}</span>
        </button>
      ))}
      {together.gone.map((s) => (
        <span key={s.id} className="flex h-10 items-center gap-2 px-3 text-warning" title="Cet arbre a été supprimé, ou n’est pas accessible ici">
          <TriangleAlert size={15} /> « {s.title} » est introuvable
        </span>
      ))}
      {together.parts.length > 1 && (
        <button type="button" onClick={() => patchUi({ dialog: 'same' })} className="btn-amber flex h-10 items-center gap-2 rounded-full px-4 font-semibold">
          <UsersRound size={16} /> {shared > 0 || guesses === 0 ? `${shared} en commun` : ''}
          {guesses > 0 && <span className={shared > 0 ? 'font-medium opacity-75' : ''}>{guesses} à confirmer</span>}
        </button>
      )}
    </div>
  );
}

/** In someone's page: where they come from, what the trees disagree on, and the way to change it. */
export function InTrees({ id }: { id: Id }) {
  const { together, kin } = useStore();
  const all = together?.from.get(id);
  if (!together || !all) return null;
  const differences = together.differences.get(id) ?? [];
  const title = (tree: Id) => together.parts.find((p) => p.tree === tree)?.title || 'Arbre sans nom';
  return (
    <section aria-label="Dans les arbres" className="rounded-[16px] bg-surface p-3">
      {all.map((o) => (
        <button key={o.tree + o.id} type="button" onClick={() => openIn(o.tree, o.id, id)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left font-medium hover:bg-surface-3">
          <Dot colour={colourOf(together, o.tree)} />
          <span className="min-w-0 flex-1 truncate">Modifier dans « {title(o.tree)} »</span>
          <Pencil size={14} className="shrink-0 text-ink-faint" />
        </button>
      ))}
      {kin.person(id) && all.length < together.parts.length && (
        <button type="button" onClick={() => patchUi({ dialog: 'same', matching: id })} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-ink-muted hover:bg-surface-3 hover:text-ink">
          <UserRoundSearch size={15} className="-mx-[3px] shrink-0" /> Aussi dans un autre arbre ?
        </button>
      )}
      {differences.length > 0 && (
        <div className="mt-2 border-t border-line px-2 pt-2.5">
          <p className="mb-1 text-[13px] text-warning">Les arbres ne disent pas la même chose</p>
          {differences.map((d) => (
            <p key={d.what} className="flex flex-wrap items-center gap-x-2.5 text-[13.5px] leading-relaxed">
              <span className="text-ink-muted">{d.what}</span>
              {d.said.map((s) => (
                <span key={s.tree + s.text} className="flex items-center gap-1.5">
                  <Dot colour={colourOf(together, s.tree)} size={7} /> {s.text}
                </span>
              ))}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
