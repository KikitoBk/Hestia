import { blankItem, blankPerson, blankUnion, childId, newId } from './ids';
import { contents, readKin } from './kin';
import { inTime } from './itinerary';
import { placeId } from './places';
import { writeSteps } from './steps';
import type { Fact, GeoPoint, Id, Item, Moment, Nature, Person, Place, Rec, Recs, Sex, Union } from './types';
import { fromRepublican, writeDay } from './when';

/** GEDCOM 5.5 / 5.5.1 / 7: the format every genealogy program and site exchanges trees in. */
interface Line {
  tag: string;
  id: string;
  value: string;
  sub: Line[];
}

// ---------------------------------------------------------------- bytes → text

const ANSEL_MARKS: Record<number, string> = {
  0xe0: '\u0309', 0xe1: '\u0300', 0xe2: '\u0301', 0xe3: '\u0302', 0xe4: '\u0303', 0xe5: '\u0304', 0xe6: '\u0306', 0xe7: '\u0307',
  0xe8: '\u0308', 0xe9: '\u030c', 0xea: '\u030a', 0xed: '\u0315', 0xee: '\u030b', 0xf0: '\u0327', 0xf1: '\u0328', 0xf2: '\u0323',
};
const ANSEL_SIGNS: Record<number, string> = {
  0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xaa: '®', 0xab: '±', 0xae: 'ʼ', 0xb0: 'ʻ',
  0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb8: 'ı', 0xb9: '£', 0xba: 'ð', 0xc0: '°', 0xc3: '©', 0xcf: 'ß',
};
/** The library alphabet of old GEDCOM files: accents come before their letter. */
function fromAnsel(bytes: Uint8Array): string {
  let out = '';
  let marks = '';
  for (const b of bytes) {
    if (ANSEL_MARKS[b]) marks += ANSEL_MARKS[b];
    else {
      out += (b < 0x80 ? String.fromCharCode(b) : (ANSEL_SIGNS[b] ?? '?')) + marks;
      marks = '';
    }
  }
  return out.normalize('NFC');
}

export function decodeGedcom(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4000));
  const charset = head.match(/^\s*1 CHAR ([^\r\n]+)/m)?.[1]?.trim().toUpperCase() ?? '';
  try {
    // Files often say one thing and hold another: valid UTF-8 is UTF-8.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return charset === 'ANSEL' ? fromAnsel(bytes) : new TextDecoder(/MAC/.test(charset) ? 'macintosh' : 'windows-1252').decode(bytes);
  }
}

// ---------------------------------------------------------------- text → lines

function parseLines(text: string): Line[] {
  const roots: Line[] = [];
  const stack: Line[] = [];
  for (const raw of text.replace(/^\ufeff/, '').split(/\r\n|\n|\r/)) {
    const m = raw.match(/^\s*(\d+)\s+(?:@([^@]+)@\s+)?(\w+)(?: (.*))?$/);
    if (!m) {
      // Some programs break long notes without a new tag.
      const last = stack.at(-1);
      if (last && raw.trim()) last.value += `\n${raw}`;
      continue;
    }
    const level = Number(m[1]);
    const line: Line = { tag: m[3]!.toUpperCase(), id: m[2] ?? '', value: m[4] ?? '', sub: [] };
    const parent = stack[level - 1];
    if (level > 0 && parent && (line.tag === 'CONT' || line.tag === 'CONC')) {
      parent.value += (line.tag === 'CONT' ? '\n' : '') + line.value;
      continue;
    }
    if (level === 0) roots.push(line);
    else if (parent) parent.sub.push(line);
    else continue;
    stack[level] = line;
    stack.length = level + 1;
  }
  // "@@" stands for a plain "@".
  const plain = (l: Line) => {
    l.value = l.value.replace(/@@/g, '@');
    l.sub.forEach(plain);
  };
  roots.forEach(plain);
  return roots;
}

const get = (l: Line | undefined, tag: string) => l?.sub.find((s) => s.tag === tag);
const all = (l: Line, tag: string) => l.sub.filter((s) => s.tag === tag);
const val = (l: Line | undefined, tag: string) => get(l, tag)?.value.trim() ?? '';
const pointer = (s: string) => s.match(/^@([^@]+)@$/)?.[1] ?? '';

// ---------------------------------------------------------------- dates

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const FRENCH = ['VEND', 'BRUM', 'FRIM', 'NIVO', 'PLUV', 'VENT', 'GERM', 'FLOR', 'PRAI', 'MESS', 'THER', 'FRUC', 'COMP'];

function readDay(s: string): string | null {
  const republican = /@#DFRENCH R@|^FRENCH_R/.test(s);
  const parts = s.replace(/@#D[^@]*@|^(GREGORIAN|JULIAN|FRENCH_R)\b/g, '').trim().split(/\s+/);
  const year = Number(parts.at(-1)?.match(/^(\d{1,4})(\/\d{1,2})?$/)?.[1]);
  if (!year || parts.length > 3) return null;
  const names = republican ? FRENCH : MONTHS;
  const month = parts.length > 1 ? names.indexOf(parts.at(-2)!.slice(0, republican ? 4 : 3)) + 1 : undefined;
  if (month === 0) return null;
  const day = parts.length > 2 ? Number(parts[0]) : undefined;
  if (republican) {
    const at = fromRepublican(year, month ?? 1, day ?? 1);
    return at && (day ? at : month ? at.slice(0, 7) : at.slice(0, 4));
  }
  return writeDay(year, month, day);
}

export function readGedcomDate(value: string): string {
  const s = value.trim().toUpperCase();
  if (!s) return '';
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(?:BET|FROM) (.+?) (?:AND|TO) (.+)$/))) {
    const [a, b] = [readDay(m[1]!), readDay(m[2]!)];
    if (a && b) return `${a}/${b}`;
  }
  if ((m = s.match(/^(ABT|EST|CAL|INT|BEF|AFT|FROM|TO) ([^(]+)/))) {
    const d = readDay(m[2]!.trim());
    if (d) return { BEF: '<', TO: '<', AFT: '>', FROM: '>' }[m[1]!] ? `${{ BEF: '<', TO: '<', AFT: '>', FROM: '>' }[m[1]!]}${d}` : `~${d}`;
  }
  return readDay(s) ?? `"${value.trim().replace(/^\((.*)\)$/, '$1')}`;
}

export function writeGedcomDate(when: string): string {
  if (when.startsWith('"')) return `(${when.slice(1)})`;
  const one = (d: string) => {
    const [y, m, day] = d.split('-');
    return [day && String(Number(day)), m && MONTHS[Number(m) - 1], String(Number(y))].filter(Boolean).join(' ');
  };
  const lead = { '~': 'ABT ', '<': 'BEF ', '>': 'AFT ' }[when[0]!];
  if (lead) return lead + one(when.slice(1));
  const [a, b] = when.split('/');
  return b ? `BET ${one(a!)} AND ${one(b)}` : one(a!);
}

// ---------------------------------------------------------------- import

const FACTS: Record<string, string> = {
  BAPM: 'Baptême', CHR: 'Baptême', BURI: 'Inhumation', CREM: 'Crémation', RESI: 'Résidence', EDUC: 'Études', GRAD: 'Diplôme', TITL: 'Titre',
  NATI: 'Nationalité', RELI: 'Religion', EMIG: 'Émigration', IMMI: 'Immigration', NATU: 'Naturalisation', CENS: 'Recensement', WILL: 'Testament',
  PROB: 'Succession', RETI: 'Retraite', CONF: 'Confirmation', FCOM: 'Première communion', ADOP: 'Adoption', DSCR: 'Description', PROP: 'Biens',
  BARM: 'Bar-mitsva', BASM: 'Bat-mitsva', ORDN: 'Ordination', BLES: 'Bénédiction',
};
const UNION_FACTS: Record<string, string> = { ENGA: 'Fiançailles', MARB: 'Bans', MARC: 'Contrat de mariage', MARL: 'Licence de mariage', CENS: 'Recensement' };
const NATURES: Record<string, Nature> = { birth: 'birth', adopted: 'adoption', foster: 'foster', sealing: 'birth' };

export interface GedcomImport {
  recs: Rec[];
  /** Files the tree refers to, by item: they are not in a .ged. */
  files: Array<{ item: Id; person: Id | null; path: string }>;
  people: number;
  unions: number;
}

export function importGedcom(text: string): GedcomImport {
  const roots = parseLines(text);
  const byId = new Map(roots.filter((r) => r.id).map((r) => [`${r.tag}:${r.id}`, r]));
  const recs: Rec[] = [];
  const files: GedcomImport['files'] = [];
  const people = new Map<string, Person>();
  const places = new Map<Id, Place>();
  let order = 0;

  const moment = (l: Line | undefined): Moment => {
    const place = val(l, 'PLAC').split(',').map((s) => s.trim()).filter(Boolean).join(', ');
    const at = readMap(get(get(l, 'PLAC'), 'MAP'));
    if (at && placeId(place)) places.set(placeId(place), { id: placeId(place), kind: 'place', name: place, ...at, unsure: false });
    return { date: readGedcomDate(val(l, 'DATE')), place };
  };
  const note = (target: Id, title: string, body: string) => {
    if (body.trim()) recs.push(blankItem({ type: 'note', target, title, text: body.trim(), order: order++ }));
  };
  const noteText = (l: Line): string => {
    const to = pointer(l.value);
    return (to ? (byId.get(`NOTE:${to}`) ?? byId.get(`SNOTE:${to}`))?.value : l.value) ?? '';
  };
  const sourceText = (l: Line): string => {
    const to = pointer(l.value);
    const source = to ? byId.get(`SOUR:${to}`) : undefined;
    return [source ? val(source, 'TITL') || val(source, 'ABBR') : l.value.trim(), val(l, 'PAGE'), val(get(l, 'DATA'), 'TEXT')].filter(Boolean).join(', ');
  };
  const about = (l: Line, target: Id, person: Id | null) => {
    for (const n of all(l, 'NOTE').concat(all(l, 'SNOTE'))) note(target, '', noteText(n));
    const events = l.sub.filter((s) => s.sub.length > 0 && !['NOTE', 'SOUR', 'OBJE', 'NAME', 'FAMC', 'FAMS'].includes(s.tag));
    for (const e of events) for (const n of all(e, 'NOTE')) note(target, eventName(e), noteText(n));
    const sources = [...all(l, 'SOUR').map((s) => sourceText(s)), ...events.flatMap((e) => all(e, 'SOUR').map((s) => [eventName(e), sourceText(s)].filter(Boolean).join(' : ')))];
    note(target, 'Sources', [...new Set(sources.filter(Boolean))].join('\n'));
    for (const o of all(l, 'OBJE').concat(events.flatMap((e) => all(e, 'OBJE')))) {
      const obj = pointer(o.value) ? byId.get(`OBJE:${pointer(o.value)}`) : o;
      if (!obj) continue;
      for (const f of all(obj, 'FILE')) {
        const path = f.value.trim();
        if (!path) continue;
        const title = val(obj, 'TITL') || val(f, 'TITL') || decodeURIComponentSafe(path.split(/[\\/]/).at(-1)!);
        if (/^https?:\/\//i.test(path)) recs.push(blankItem({ type: 'link', target, title, url: path, order: order++ }));
        else files.push({ item: newId(), person, path });
      }
    }
  };
  const eventName = (e: Line) => ({ BIRT: 'Naissance', DEAT: 'Décès', MARR: 'Mariage', DIV: 'Divorce', OCCU: 'Métier' })[e.tag] ?? FACTS[e.tag] ?? UNION_FACTS[e.tag] ?? val(e, 'TYPE');

  for (const l of roots) {
    if (l.tag !== 'INDI') continue;
    const [name, ...others] = all(l, 'NAME');
    const full = name?.value.match(/^([^/]*)(?:\/([^/]*)\/?)?(.*)$/);
    const usage = others.find((n) => /married|marié/i.test(val(n, 'TYPE')));
    const facts: Fact[] = [];
    for (const s of l.sub) {
      const label = FACTS[s.tag] ?? (s.tag === 'EVEN' || s.tag === 'FACT' ? val(s, 'TYPE') || 'Événement' : null);
      if (!label) continue;
      const text = s.value.trim() === 'Y' ? '' : s.value.trim();
      const address = get(s, 'ADDR');
      const fact = { id: newId(), label, text: [text, address && [address.value, val(address, 'ADR1'), val(address, 'CITY')].filter(Boolean).join(', ')].filter(Boolean).join(' '), ...moment(s) };
      if (fact.text || fact.date || fact.place) facts.push(fact);
    }
    const nick = val(name, 'NICK');
    if (nick) facts.push({ id: newId(), label: 'Surnom', text: nick, date: '', place: '' });
    const sex = val(l, 'SEX');
    const person = blankPerson({
      given: (val(name, 'GIVN') || full?.[1]?.trim() || '').replace(/\s+/g, ' ').replace(/,\s*/g, ' '),
      surname: [val(name, 'SPFX'), val(name, 'SURN') || full?.[2]?.trim() || ''].filter(Boolean).join(' '),
      usedName: usage?.value.match(/\/([^/]*)\//)?.[1]?.trim() ?? val(name, '_MARNM'),
      sex: (sex === 'F' ? 'f' : sex === 'M' ? 'm' : '') as Sex,
      birth: moment(get(l, 'BIRT')),
      death: moment(get(l, 'DEAT')),
      dead: get(l, 'DEAT') !== undefined || get(l, 'BURI') !== undefined,
      job: [...new Set(all(l, 'OCCU').map((o) => o.value.trim()).filter(Boolean))].join(', '),
      facts,
    });
    people.set(l.id, person);
    recs.push(person);
    about(l, person.id, person.id);
  }

  let unions = 0;
  for (const l of roots) {
    if (l.tag !== 'FAM') continue;
    const partners = ['HUSB', 'WIFE'].flatMap((t) => all(l, t)).flatMap((p) => people.get(pointer(p.value))?.id ?? []);
    const children = all(l, 'CHIL').flatMap((c) => (people.get(pointer(c.value)) ? [{ id: people.get(pointer(c.value))!.id, xref: pointer(c.value) }] : []));
    if (partners.length + children.length < 2) continue;
    const married = get(l, 'MARR');
    const divorce = get(l, 'DIV');
    const type = val(married, 'TYPE');
    const union: Union = blankUnion({
      partners: [...new Set(partners)].slice(0, 2),
      type: /pacs|civil partner/i.test(type) ? 'pacs' : married || get(l, 'DIV') ? 'marriage' : 'couple',
      start: moment(married),
      end: divorce ? 'divorce' : get(l, '_SEPR') || all(l, 'EVEN').some((e) => /s[eé]para/i.test(val(e, 'TYPE'))) ? 'separation' : '',
      endDate: readGedcomDate(val(divorce, 'DATE')),
    });
    unions++;
    recs.push(union);
    const extra = l.sub.filter((s) => UNION_FACTS[s.tag]).map((s) => {
      const m = moment(s);
      return [UNION_FACTS[s.tag], s.value.trim(), m.date && formatRaw(val(s, 'DATE')), m.place].filter(Boolean).join(', ');
    });
    note(union.id, '', extra.join('\n'));
    about(l, union.id, null);
    const seen = new Set<Id>();
    for (const c of children) {
      if (seen.has(c.id) || union.partners.includes(c.id)) continue;
      seen.add(c.id);
      const from = all(byId.get(`INDI:${c.xref}`)!, 'FAMC').find((f) => pointer(f.value) === l.id);
      recs.push({ id: childId(union.id, c.id), kind: 'child', union: union.id, child: c.id, nature: NATURES[val(from, 'PEDI').toLowerCase()] ?? 'birth' });
    }
  }
  return { recs: [...recs, ...places.values()], files, people: people.size, unions };
}
/** "N46.58", "W1.55", or plain signed numbers. */
function readMap(map: Line | undefined): GeoPoint | null {
  const one = (tag: string, minus: RegExp, max: number) => {
    const s = val(map, tag).replace(',', '.');
    const n = Number(s.replace(/^[NSEW]\s*|\s*[NSEW]$/i, '') || NaN) * (minus.test(s) ? -1 : 1);
    return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
  };
  const [lat, lon] = [one('LATI', /S/i, 90), one('LONG', /W/i, 180)];
  // Programs write 0, 0 for a place they do not know.
  return lat === null || lon === null || (lat === 0 && lon === 0) ? null : { lat, lon };
}
const formatRaw = (s: string) => s.trim();
const decodeURIComponentSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Item for a file found next to the .ged, in the place the .ged gives it. */
export const itemForFile = (recs: readonly Rec[], file: GedcomImport['files'][number], init: Partial<Item> & Pick<Item, 'type'>): Item =>
  blankItem({ ...init, id: file.item, target: file.person ?? recs.find((r) => r.kind === 'person')?.id ?? null });

// ---------------------------------------------------------------- export

export function exportGedcom(recs: Recs, title: string): string {
  const kin = readKin(recs);
  const out: string[] = [];
  const line = (level: number, tag: string, value = '') => {
    const [first, ...rest] = value.replace(/@/g, '@@').split('\n');
    const write = (l: number, t: string, v: string) => {
      // 255 characters a line, as the format asks.
      const parts = [...v].length > 200 ? chunks(v, 200) : [v];
      out.push(`${l} ${t}${parts[0] ? ` ${parts[0]}` : ''}`);
      for (const p of parts.slice(1)) out.push(`${l + (t === 'CONT' ? 0 : 1)} CONC ${p}`);
    };
    write(level, tag, first!);
    for (const r of rest) write(level + 1, 'CONT', r);
  };
  const ref = (level: number, tag: string, id: string) => out.push(`${level} ${tag} @${id}@`);
  const moment = (m: Moment) => {
    if (m.date) line(2, 'DATE', writeGedcomDate(m.date));
    if (!m.place) return;
    line(2, 'PLAC', m.place);
    const at = kin.place(m.place);
    if (at) {
      out.push('3 MAP');
      line(4, 'LATI', `${at.lat < 0 ? 'S' : 'N'}${Math.abs(at.lat)}`);
      line(4, 'LONG', `${at.lon < 0 ? 'W' : 'E'}${Math.abs(at.lon)}`);
    }
  };
  const items = (target: Id) => {
    // The format has no folders: what they hold is listed with the rest.
    for (const i of contents(kin, target)) {
      if (i.type === 'note') line(1, 'NOTE', [i.title, i.text].filter(Boolean).join('\n'));
      else if (i.type === 'link') {
        out.push('1 OBJE');
        line(2, 'FILE', i.url);
        line(3, 'FORM', 'url');
        if (i.title) line(2, 'TITL', i.title);
      }
    }
  };
  const indi = new Map(kin.people.map((p, i) => [p.id, `I${i + 1}`]));
  const fam = new Map(kin.unions.map((u, i) => [u.id, `F${i + 1}`]));
  out.push('0 HEAD', '1 SOUR HESTIA', '2 NAME Hestia', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', '1 SUBM @U1@');
  line(1, 'NOTE', title);
  out.push('0 @U1@ SUBM', '1 NAME Hestia');
  const tags = new Map(Object.entries(FACTS).map(([tag, label]) => [label, tag]));
  for (const p of kin.people) {
    out.push(`0 @${indi.get(p.id)}@ INDI`);
    line(1, 'NAME', `${p.given} /${p.surname}/`.trim());
    if (p.given) line(2, 'GIVN', p.given);
    if (p.surname) line(2, 'SURN', p.surname);
    if (p.usedName) {
      line(1, 'NAME', `${p.given} /${p.usedName}/`.trim());
      line(2, 'TYPE', 'married');
    }
    if (p.sex) line(1, 'SEX', p.sex.toUpperCase());
    if (p.birth.date || p.birth.place) {
      out.push('1 BIRT');
      moment(p.birth);
    }
    if (p.dead || p.death.date || p.death.place) {
      out.push(p.death.date || p.death.place ? '1 DEAT' : '1 DEAT Y');
      moment(p.death);
    }
    if (p.job) line(1, 'OCCU', p.job);
    for (const f of p.facts) {
      const tag = tags.get(f.label);
      line(1, tag ?? 'EVEN', f.text);
      if (!tag) line(2, 'TYPE', f.label || 'Autre');
      moment(f);
    }
    items(p.id);
    // No journeys in the format either: a note Hestia can read again.
    for (const j of kin.journeysOf(p.id)) {
      line(1, 'NOTE', [j.title || 'Parcours', writeSteps(inTime(j.steps))].join('\n'));
      items(j.id);
    }
    for (const l of kin.origins(p.id)) {
      ref(1, 'FAMC', fam.get(l.union)!);
      if (l.nature === 'adoption' || l.nature === 'foster') line(2, 'PEDI', l.nature === 'adoption' ? 'adopted' : 'foster');
    }
    for (const u of kin.unionsOf(p.id)) ref(1, 'FAMS', fam.get(u.id)!);
  }
  for (const u of kin.unions) {
    out.push(`0 @${fam.get(u.id)}@ FAM`);
    const partners = u.partners.flatMap((id) => kin.person(id) ?? []);
    if (partners.length === 2 && (partners[0]!.sex === 'f' || partners[1]!.sex === 'm') && partners[0]!.sex !== partners[1]!.sex) partners.reverse();
    partners.forEach((p, i) => ref(1, partners.length === 1 ? (p.sex === 'f' ? 'WIFE' : 'HUSB') : i === 0 ? 'HUSB' : 'WIFE', indi.get(p.id)!));
    for (const l of kin.childrenOf(u.id)) ref(1, 'CHIL', indi.get(l.child)!);
    if (u.type !== 'couple' || u.start.date || u.start.place) {
      out.push('1 MARR');
      if (u.type !== 'marriage') line(2, 'TYPE', u.type === 'pacs' ? 'PACS' : 'Union libre');
      moment(u.start);
    }
    if (u.end === 'divorce') {
      out.push('1 DIV');
      if (u.endDate) line(2, 'DATE', writeGedcomDate(u.endDate));
    } else if (u.end === 'separation') {
      out.push('1 EVEN');
      line(2, 'TYPE', 'Séparation');
      if (u.endDate) line(2, 'DATE', writeGedcomDate(u.endDate));
    }
    items(u.id);
  }
  out.push('0 TRLR');
  return `\ufeff${out.join('\r\n')}\r\n`;
}
function chunks(s: string, size: number): string[] {
  const out: string[] = [];
  let rest = [...s];
  while (rest.length > size) {
    // Never cut at a space: programs trim them.
    let at = size;
    while (at > 1 && (rest[at] === ' ' || rest[at - 1] === ' ')) at--;
    out.push(rest.slice(0, at).join(''));
    rest = rest.slice(at);
  }
  return [...out, rest.join('')];
}
