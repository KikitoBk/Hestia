import { formatWhen, fullName, isDead, shortWhen, whenPhrase, type ChildLink, type Kin, type Nature, type Person, type Union } from '@hestia/model';

/** Sentences that depend on who they are about. */
const by = (p: Person, f: string, m: string, x = `${m}(e)`) => (p.sex === 'f' ? f : p.sex === 'm' ? m : x);

/** Under a name: "1931 – 2009", "née en 1994", "† 1971". */
export function yearsOf(p: Person): string {
  const born = shortWhen(p.birth.date);
  const died = shortWhen(p.death.date);
  if (isDead(p)) return born && died ? `${born} – ${died}` : died ? `† ${died}` : born ? `${born} – ?` : by(p, 'Décédée', 'Décédé', 'Décédé(e)');
  return born ? `${by(p, 'Née', 'Né', 'Né(e)')} en ${born.replace('~', 'vers ')}`.replace('en vers', 'vers').replace(/en ([<>])/, (_, s) => (s === '<' ? 'avant ' : 'après ')) : '';
}

export function lifeOf(p: Person, year = new Date().getFullYear()): string {
  const at = (place: string) => (place ? ` à ${place.split(',')[0]}` : '');
  const parts: string[] = [];
  if (p.birth.date || p.birth.place) parts.push(`${by(p, 'Née', 'Né', 'Né(e)')} ${whenPhrase(p.birth.date)}${at(p.birth.place)}`.replace(/ +/g, ' '));
  if (isDead(p)) parts.push(`${by(p, 'décédée', 'décédé', 'décédé(e)')} ${whenPhrase(p.death.date)}${at(p.death.place)}`.replace(/ +/g, ' ').trim());
  const a = ageOf(p, year);
  const text = parts.join(', ');
  return a === null ? text && text[0]!.toUpperCase() + text.slice(1) : `${text[0]!.toUpperCase()}${text.slice(1)} (${a} ans)`;
}
function ageOf(p: Person, year: number): number | null {
  const exact = (d: string) => (/^\d{4}(-\d\d){0,2}$/.test(d) ? d : null);
  const from = exact(p.birth.date);
  if (!from || (isDead(p) && !exact(p.death.date))) return null;
  const to = exact(p.death.date) ?? (isDead(p) ? null : new Date().toISOString().slice(0, 10));
  // Without both days, the age is a guess: said only when it cannot be wrong.
  if (!to || from.length < 10 || to.length < 10) return null;
  const age = Number(to.slice(0, 4)) - Number(from.slice(0, 4)) - (to.slice(5) < from.slice(5) ? 1 : 0);
  return age >= 0 && age < 125 && year ? age : null;
}

export const UNION_TYPES = [['marriage', 'Mariage'], ['pacs', 'PACS'], ['couple', 'Union libre']] as const;
export const NATURES: ReadonlyArray<readonly [Nature, string]> = [['birth', 'Naissance'], ['adoption', 'Adoption'], ['foster', 'Accueil'], ['step', 'Beau-parent']];

export function unionTitle(kin: Kin, u: Union): string {
  const names = u.partners.flatMap((p) => kin.person(p) ?? []).map((p) => p.given || p.surname || 'Sans nom');
  return names.length === 2 ? `${names[0]} et ${names[1]}` : names.length === 1 ? `${names[0]} et une personne inconnue` : 'Parents inconnus';
}
export function unionLine(u: Union): string {
  const type = UNION_TYPES.find(([k]) => k === u.type)![1];
  const at = u.start.place ? ` à ${u.start.place.split(',')[0]}` : '';
  const start = u.start.date || u.start.place ? `${type} ${whenPhrase(u.start.date)}${at}`.replace(/ +/g, ' ') : type;
  const end = u.end === 'divorce' ? 'divorce' : u.end === 'separation' ? 'séparation' : '';
  return end ? `${start}, ${end}${u.endDate ? ` ${whenPhrase(u.endDate)}` : ''}` : start;
}
export function linkTitle(kin: Kin, l: ChildLink): string {
  const child = kin.person(l.child);
  const word = child?.sex === 'f' ? 'fille' : child?.sex === 'm' ? 'fils' : 'enfant';
  const parents = kin.union(l.union)?.partners.flatMap((p) => kin.person(p)?.given || []) ?? [];
  return `${child?.given || fullName(child)}, ${word} ${parents.length ? `de ${parents.join(' et ')}` : 'de parents inconnus'}`;
}
export const dateHint = (when: string) => (when.startsWith('"') ? 'Date non reconnue, gardée telle quelle' : '');
export { formatWhen };
