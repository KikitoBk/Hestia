import { blankPerson, canJoin, fullName, halfUnion, join, openOrigin, parseWhen, searchPeople, type Id, type Person, type Role, type Sex, type UnionType } from '@hestia/model';
import { useMemo, useRef, useState } from 'react';
import { commit, patchUi, say, seek, useStore } from '../state/store';
import { Choice, Dialog, mainButton, quietButton } from './Dialog';
import { Face } from './Face';
import { UNION_TYPES, unionTitle, yearsOf } from './text';

const TITLES: Record<Role, string> = { alone: 'Nouvelle personne', parent: 'Parent', partner: 'Conjoint ou conjointe', child: 'Enfant', sibling: 'Frère ou sœur' };

/** Adding someone next to someone else: a new person, or one who is already in the tree. */
export function AddPerson({ role, from }: { role: Role; from: Id | null }) {
  const kin = useStore((s) => s.kin);
  const base = kin.person(from);
  const close = () => patchUi({ adding: null });

  const unions = base ? kin.unionsOf(base.id) : [];
  const origin = base && openOrigin(kin, base.id);
  const firstParent = origin && kin.person(origin.partners[0]);
  const half = role === 'partner' && base ? halfUnion(kin, base.id) : undefined;
  const halfKids = half ? kin.childrenOf(half.id).map((l) => kin.person(l.child)!) : [];
  const secondSet = role === 'parent' && base !== undefined && !origin && kin.origins(base.id).length > 0;

  /** What is most likely: a child takes the father's name, or whoever's name the family carries. */
  const [union, setUnion] = useState<Id | null>(unions.at(-1)?.id ?? null);
  const likelyName = () => {
    if (!base) return '';
    if (role === 'sibling') return base.surname;
    if (role === 'child') {
      const parents = kin.union(union)?.partners.map((p) => kin.person(p)) ?? [base];
      return (parents.find((p) => p?.sex === 'm') ?? base).surname;
    }
    if (role === 'parent' && firstParent?.sex !== 'm' && !secondSet) return firstParent && firstParent.surname === base.surname ? '' : base.surname;
    return '';
  };
  const likelySex = (): Sex => {
    const other = role === 'partner' ? base : role === 'parent' ? firstParent : undefined;
    return other?.sex === 'f' ? 'm' : other?.sex === 'm' ? 'f' : '';
  };
  const [given, setGiven] = useState('');
  const [typedName, setSurname] = useState<string | null>(null);
  const surname = typedName ?? likelyName();
  const [sex, setSex] = useState<Sex>(likelySex);
  const [birth, setBirth] = useState('');
  const [type, setType] = useState<UnionType>('marriage');
  const [date, setDate] = useState('');
  const [alsoParent, setAlsoParent] = useState(true);
  const [added, setAdded] = useState<string[]>([]);
  const first = useRef<HTMLInputElement>(null);

  const existing = useMemo(
    () => (role === 'alone' ? [] : searchPeople(kin, `${given} ${typedName ?? ''}`, 30).filter((p) => canJoin(kin, p.id, role, from)).slice(0, 4)),
    [kin, given, typedName, role, from],
  );

  const add = (person: Person, again = false) => {
    commit((d) => join(d, person, role, from, { union, details: { type, start: { date: parseWhen(date), place: '' } }, adoptChildren: alsoParent && halfKids.length > 0 }));
    seek(person.id);
    if (again) {
      setAdded([...added, person.given || 'Sans nom']);
      setGiven('');
      setBirth('');
      first.current?.focus();
    } else {
      close();
      say(`${fullName(person)} est dans l’arbre.`, { undo: true });
    }
  };
  const create = (again = false) => {
    if (!given.trim() && !surname.trim()) return first.current?.focus();
    add(blankPerson({ given: given.trim(), surname: surname.trim(), sex, birth: { date: parseWhen(birth), place: '' } }), again);
  };

  return (
    <Dialog title={base ? `${TITLES[role]} de ${base.given || fullName(base)}` : TITLES[role]} onClose={close} width={460}>
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
      >
        {added.length > 0 && <p className="text-ink-muted">Ajoutés : {added.join(', ')}</p>}
        <div className="grid grid-cols-2 gap-2.5">
          <Labelled label="Prénom">
            <input ref={first} autoFocus value={given} onChange={(e) => setGiven(e.target.value)} autoComplete="off" spellCheck={false} className="field field-box" />
          </Labelled>
          <Labelled label="Nom de naissance">
            <input value={surname} onChange={(e) => setSurname(e.target.value)} autoComplete="off" spellCheck={false} className="field field-box" />
          </Labelled>
        </div>
        {existing.length > 0 && (
          <div>
            <p className="mb-1.5 text-[13px] text-ink-muted">Déjà dans l’arbre ? Reliez la personne au lieu de la recréer.</p>
            <div className="flex flex-wrap gap-1.5">
              {existing.map((p) => (
                <button key={p.id} type="button" onClick={() => add(p)} className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface py-1 pr-3 pl-1 text-left hover:bg-surface-3">
                  <Face person={p} size={30} />
                  <span>
                    <span className="block text-[13px] leading-tight font-medium">{fullName(p)}</span>
                    <span className="block text-[12px] leading-tight text-ink-faint">{yearsOf(p)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        <Choice<Sex> label="Sexe" value={sex} onChange={setSex} options={[['f', 'Femme'], ['m', 'Homme'], ['', 'Non précisé']]} />
        <Labelled label="Naissance">
          <input value={birth} onChange={(e) => setBirth(e.target.value)} placeholder="12/03/1892, mars 1892, vers 1890…" autoComplete="off" className="field field-box" />
        </Labelled>

        {role === 'child' && unions.length > 0 && (
          <Labelled label="Autre parent">
            <select value={union ?? ''} onChange={(e) => setUnion(e.target.value || null)} className="field field-box">
              {unions.map((u) => {
                const other = kin.person(u.partners.find((p) => p !== from));
                return (
                  <option key={u.id} value={u.id}>
                    {other ? fullName(other) : 'Inconnu'}
                  </option>
                );
              })}
              {unions.every((u) => u.partners.length === 2) && <option value="">Inconnu, ou une autre personne</option>}
            </select>
          </Labelled>
        )}
        {role === 'partner' && (
          <>
            <Choice<UnionType> label="Lien" value={type} onChange={setType} options={UNION_TYPES} />
            <Labelled label={type === 'marriage' ? 'Date du mariage' : 'Depuis'}>
              <input value={date} onChange={(e) => setDate(e.target.value)} placeholder="16/06/1990, 1990…" autoComplete="off" className="field field-box" />
            </Labelled>
            {halfKids.length > 0 && (
              <label className="flex items-start gap-2.5">
                <input type="checkbox" checked={alsoParent} onChange={(e) => setAlsoParent(e.target.checked)} className="mt-0.5 size-4 accent-[#f59e2b]" />
                <span>Aussi parent de {halfKids.map((k) => k.given || fullName(k)).join(', ')}</span>
              </label>
            )}
          </>
        )}
        {secondSet && <p className="text-[13px] text-ink-muted">{base!.given} a déjà deux parents ({unionTitle(kin, kin.union(kin.origins(base!.id)[0]!.union)!)}). Ce sera un parent adoptif ; la nature du lien se change en cliquant dessus.</p>}

        <div className="mt-1 flex flex-wrap justify-end gap-2">
          {(role === 'child' || role === 'sibling') && (
            <button type="button" onClick={() => create(true)} className={quietButton}>
              Ajouter et continuer
            </button>
          )}
          <button type="submit" className={mainButton}>
            Ajouter
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[13px] font-medium text-ink-muted">{label}</span>
      {children}
    </label>
  );
}
