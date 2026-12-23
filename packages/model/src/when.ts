/**
 * Dates as archives give them: a day, a month, a year, "about 1890", "before",
 * "between". Kept as text:
 *   1892-03-12 · 1892-03 · 1892      as precise as known
 *   ~1890 · <1890 · >1890            about, before, after
 *   1890/1895                        between
 *   "some words                      anything else, kept as written
 */
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MONTHS_PLAIN = MONTHS.map(plain);

export const REPUBLICAN = ['vendemiaire', 'brumaire', 'frimaire', 'nivose', 'pluviose', 'ventose', 'germinal', 'floreal', 'prairial', 'messidor', 'thermidor', 'fructidor', 'jours complementaires'];
/** Day of September on which each year I to XIV began. */
const YEAR_ONE_DAYS = [22, 22, 22, 23, 22, 22, 22, 23, 23, 23, 23, 24, 23, 23];

const pad = (n: number, size = 2) => String(n).padStart(size, '0');

export function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate();
}

export function writeDay(year: number, month?: number, day?: number): string | null {
  if (year < 1 || year > 9999) return null;
  if (month === undefined) return pad(year, 4);
  if (month < 1 || month > 12) return null;
  if (day === undefined) return `${pad(year, 4)}-${pad(month)}`;
  if (day < 1 || day > daysIn(year, month)) return null;
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** A day of the French Republican calendar (1792–1805), in ours. */
export function fromRepublican(year: number, month: number, day: number): string | null {
  const first = YEAR_ONE_DAYS[year - 1];
  if (first === undefined || month < 1 || month > 13 || day < 1 || day > (month === 13 ? 6 : 30)) return null;
  const at = new Date(Date.UTC(1791 + year, 8, first + (month - 1) * 30 + day - 1));
  return at.toISOString().slice(0, 10);
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10 };
function roman(s: string): number | null {
  if (/^\d+$/.test(s)) return Number(s);
  if (!/^[ivx]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const n = ROMAN[s[i]!]!;
    total += n < (ROMAN[s[i + 1] ?? ''] ?? 0) ? -n : n;
  }
  return total;
}

const byName = (names: string[], s: string): number | null => {
  if (s.length < 3) return null;
  const found = names.flatMap((n, i) => (n.startsWith(s) ? [i + 1] : []));
  return found.length === 1 ? found[0]! : null;
};

/** One date with no qualifier, as typed in French. */
function parseOne(input: string): string | null {
  const s = input.trim().replace(/\s+/g, ' ').replace(/\b1er\b/, '1');
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{3,4})$/))) return writeDay(Number(m[1]));
  if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return writeDay(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined);
  if ((m = s.match(/^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{3,4})$/))) return writeDay(Number(m[3]), Number(m[2]), Number(m[1]));
  if ((m = s.match(/^(\d{1,2})[/.\- ](\d{3,4})$/))) return writeDay(Number(m[2]), Number(m[1]));
  if ((m = s.match(/^(\d{1,2}) ([a-z]+)\.? (?:de l')?an ([ivx]+|\d{1,2})$/))) {
    const month = byName(REPUBLICAN, m[2]!);
    const year = roman(m[3]!);
    return month && year ? fromRepublican(year, month, Number(m[1])) : null;
  }
  if ((m = s.match(/^(?:(\d{1,2}) )?([a-z]+)\.? (\d{3,4})$/))) {
    const month = byName(MONTHS_PLAIN, m[2]!);
    return month ? writeDay(Number(m[3]), month, m[1] ? Number(m[1]) : undefined) : null;
  }
  return null;
}

/** Reads what a person types. Unreadable text is kept as written, never lost. */
export function parseWhen(input: string): string {
  const raw = input.trim();
  if (!raw) return '';
  const s = plain(raw).replace(/^(le|en) /, '');
  let m: RegExpMatchArray | null;
  const about = s.match(/^(?:vers|environ|env\.?|ca\.?|circa|~)\s*(.+)$/);
  const before = s.match(/^(?:avant|av\.?|<)\s*(.+)$/);
  const after = s.match(/^(?:apres|ap\.?|>)\s*(.+)$/);
  for (const [found, sign] of [[about, '~'], [before, '<'], [after, '>']] as const) {
    const d = found && parseOne(found[1]!);
    if (d) return sign + d;
  }
  if ((m = s.match(/^(?:entre|du|de|d') ?(.+?) (?:et|au|a|jusqu'au|jusqu'en) (.+)$/) ?? s.match(/^(\d{4})\s*[-/–]\s*(\d{4})$/))) {
    const a = parseOne(m[1]!);
    const b = parseOne(m[2]!);
    if (a && b) return a <= b ? `${a}/${b}` : `${b}/${a}`;
  }
  return parseOne(s) ?? `"${raw}`;
}

const formatOne = (d: string): string => {
  const [y, m, day] = d.split('-').map(Number) as [number, number?, number?];
  if (!m) return String(y);
  const month = MONTHS[m - 1];
  return day ? `${day === 1 ? '1er' : day} ${month} ${y}` : `${month} ${y}`;
};

export function formatWhen(when: string): string {
  if (!when) return '';
  if (when.startsWith('"')) return when.slice(1);
  const lead = { '~': 'vers ', '<': 'avant ', '>': 'après ' }[when[0]!];
  if (lead) return lead + formatOne(when.slice(1));
  const [a, b] = when.split('/');
  return b ? `entre ${formatOne(a!)} et ${formatOne(b)}` : formatOne(a!);
}

/** "le 12 mars 1892", "en 1892", "vers 1890": the date inside a sentence. */
export function whenPhrase(when: string): string {
  const text = formatWhen(when);
  if (!text || !/^\d/.test(when)) return text;
  if (when.includes('/')) return text;
  return when.split('-').length === 3 ? `le ${text}` : `en ${text}`;
}

export function yearOf(when: string): number | null {
  const m = when.match(when.startsWith('"') ? /\b(\d{4})\b/ : /(\d{4})/);
  return m ? Number(m[1]) : null;
}

/** "1892", "~1890": what fits on a card. */
export function shortWhen(when: string): string {
  const y = yearOf(when);
  if (y === null) return '';
  return /^[~<>]/.test(when) ? `${when[0]}${y}` : when.includes('/') ? `~${y}` : String(y);
}

/** Orders dates; unknown ones go last. */
export function whenKey(when: string): string {
  if (!when) return '9999';
  if (when.startsWith('"')) return String(yearOf(when) ?? 9998);
  const d = when.replace(/^[~<>]/, '').split('/')[0]!;
  return when.startsWith('<') ? `${d}-` : when.startsWith('>') ? `${d}-99` : d;
}

/** Days since 1970, whatever the year. */
export function dayNumber(year: number, month = 1, day = 1): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  return Math.round(d.getTime() / 86_400_000);
}
export function dayText(n: number): string {
  const d = new Date(Math.round(n) * 86_400_000);
  return writeDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) ?? '';
}
/** First and last day a date may stand for; null when it says nothing. */
export function whenSpan(when: string): [number, number] | null {
  if (when.startsWith('"') || !when) {
    const y = yearOf(when);
    return y ? [dayNumber(y), dayNumber(y, 12, 31)] : null;
  }
  const one = (d: string): [number, number] => {
    const [y, m, day] = d.split('-').map(Number) as [number, number?, number?];
    return [dayNumber(y, m ?? 1, day ?? 1), dayNumber(y, m ?? 12, day ?? daysIn(y, m ?? 12))];
  };
  const [a, b] = when.replace(/^[~<>]/, '').split('/');
  const from = one(a!);
  if (when.startsWith('<')) return [from[0], from[0]];
  if (when.startsWith('>')) return [from[1], from[1]];
  return b ? [from[0], one(b)[1]] : from;
}

/** For a stay: "du 3 au 12 mai 1915" where formatWhen says "entre… et…". */
export function formatStay(when: string): string {
  const [a, b] = /^\d/.test(when) ? when.split('/') : [];
  if (!a || !b) return formatWhen(when);
  const full = (d: string) => d.split('-').length === 3;
  const [from, to] = [formatOne(a), formatOne(b)];
  if (!full(a) || !full(b)) return `de ${from} à ${to}`;
  const short = a.slice(0, 7) === b.slice(0, 7) ? from.split(' ')[0]! : a.slice(0, 4) === b.slice(0, 4) ? from.replace(/ \d+$/, '') : from;
  return `du ${short} au ${to}`;
}
