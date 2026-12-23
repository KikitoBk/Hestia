import { blankStep } from './ids';
import type { Step } from './types';
import { formatStay, parseWhen, writeDay } from './when';

/**
 * Reads a list of dates and places, as copied from a service record, a
 * regiment's war diary or a web page:
 *
 *   22 août 1914 : Leernes (Belgique), premiers combats
 *   du 3 au 12 mai 1915 - Berry-au-Bac (02)
 *
 *   1915                     a year or a month alone holds for what follows
 *   Août
 *   - 23 : Fontaine-Valmont
 *   Décembre 1917 - Grugies (02)
 *
 * and rows copied from a spreadsheet. A line that has no date is a place when
 * it is short, else a note on the step before.
 */

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MONTH = "(?:janv(?:ier)?|fev(?:rier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\\.?";
const MONTHS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec'];
const DATE = `(?:\\d{4}-\\d{1,2}(?:-\\d{1,2})?|\\d{1,2}[/.]\\d{1,2}[/.](?:\\d{4}|\\d{2})|(?:1er|\\d{1,2}) ${MONTH}(?: \\d{4})?|${MONTH}(?: \\d{4})?|1er|\\d{4}|\\d{1,2})(?![\\w/])`;
const LEAD = "(?:(?:a partir du|a partir de|depuis le|depuis|le|en|des le|vers|jusqu'au)\\s+)?";
const RANGE = new RegExp(`^(?:(?:du|de|d'|entre)\\s*)?(?:le )?(${DATE})\\s*(?:au|a|et|-|–|—|jusqu'au|/)\\s*(?:le )?(${DATE})`);
const SINGLE = new RegExp(`^(${LEAD})(?:(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\\s+)?(${DATE})`);

interface Parts {
  y?: number;
  m?: number;
  d?: number;
}
function readParts(s: string): Parts | null {
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return { y: Number(m[1]), m: Number(m[2]), ...(m[3] ? { d: Number(m[3]) } : {}) };
  // Two digits: a list of the wars, not of our time.
  if ((m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/))) return { d: Number(m[1]), m: Number(m[2]), y: m[3]!.length === 2 ? 1900 + Number(m[3]) : Number(m[3]) };
  if ((m = s.match(/^(\d{4})$/))) return { y: Number(m[1]) };
  if ((m = s.match(/^(1er|\d{1,2})$/))) return { d: parseInt(m[1]!) };
  if ((m = s.match(/^(?:(1er|\d{1,2}) )?([a-z]+)\.?(?: (\d{4}))?$/))) {
    const month = MONTHS.findIndex((n) => m![2]!.startsWith(n)) + 1;
    return month ? { ...(m[1] ? { d: parseInt(m[1]) } : {}), m: month, ...(m[3] ? { y: Number(m[3]) } : {}) } : null;
  }
  return null;
}
const write = (p: Parts): string | null => (p.y === undefined || (p.d !== undefined && p.m === undefined) ? null : writeDay(p.y, p.m, p.d));

/** What the headings above, or the line before, already said. */
interface Known {
  y?: number;
  m?: number;
}
function complete(p: Parts, known: Known): Parts {
  if (p.y !== undefined) return p;
  const m = p.m ?? known.m;
  // Months that go back to January: a new year has begun.
  const y = known.y !== undefined && p.m !== undefined && known.m !== undefined && p.m < known.m && known.m - p.m > 5 ? known.y + 1 : known.y;
  return { ...p, ...(m !== undefined ? { m } : {}), ...(y !== undefined ? { y } : {}) };
}

interface Found {
  date: string;
  parts: Parts;
  length: number;
}
function readDate(text: string, known: Known): Found | null {
  const s = plain(text);
  let m = s.match(RANGE);
  if (m) {
    const last = readParts(m[2]!);
    const first = readParts(m[1]!);
    // "12 mars 1915 - 15 rue…" is no range: a lone number needs a month next to it.
    if (first && last && !(m[2]!.length <= 2 && first.m !== undefined && /^\s*[^\s:;,]/.test(s.slice(m[0].length)))) {
      const b = complete({ ...last, ...(last.m === undefined && first.m !== undefined ? { m: first.m } : {}), ...(last.y === undefined && first.y !== undefined ? { y: first.y } : {}) }, known);
      const a = complete({ ...first, ...(first.m === undefined && first.d !== undefined ? { m: b.m } : {}), ...(first.y === undefined ? { y: first.m !== undefined && b.m !== undefined && first.m > b.m && b.y ? b.y - 1 : b.y } : {}) } as Parts, known);
      const [from, to] = [write(a), write(b)];
      if (from && to && from <= to) return { date: from === to ? from : `${from}/${to}`, parts: b, length: m[0].length };
    }
  }
  m = s.match(SINGLE);
  const parts = m && readParts(m[2]!);
  if (!m || !parts) return null;
  // A bare number is a day only when it is followed as one ("22 : Leernes"), or a month is known.
  if (parts.d !== undefined && parts.m === undefined && parts.y === undefined && (known.m === undefined || !/^\s*(?:[:;,\t–—-]|$)/.test(s.slice(m[0].length)))) return null;
  const full = complete(parts, known);
  const date = write(full);
  if (!date) return full.y === undefined && parts.m !== undefined ? { date: '', parts: full, length: m[0].length } : null;
  return { date: /^vers/.test(m[1]!) ? `~${date}` : date, parts: full, length: m[0].length };
}

/** "Berry-au-Bac (02), combats du bois" → the place, and what happened there. */
function splitPlace(body: string): [string, string] {
  const s = body.trim().replace(/^(?:à|au|aux|a)\s+(?=[\p{Lu}])/u, '');
  const cut = (at: number, skip: number): [string, string] => [s.slice(0, at).trim().replace(/[.,;:]$/, ''), s.slice(at + skip).trim()];
  const mark = s.match(/\s+[–—-]\s+|\s*[;\t|]\s*|\s+:\s+|:\s+|\.\s+(?=\p{Lu})/u);
  const bracket = s.match(/^[^(]{2,60}\([^)]{1,40}\)/);
  // A comma, then no capital: what follows is a sentence, not a region.
  const comma = s.match(/,\s+(?=[\p{Ll}\d«"])/u);
  const cuts = [
    mark && ([mark.index!, mark[0].length] as const),
    comma && ([comma.index!, comma[0].length] as const),
    bracket && bracket[0].length < s.length && !/^\s*,\s*\p{Lu}/u.test(s.slice(bracket[0].length)) && ([bracket[0].length, s.slice(bracket[0].length).match(/^[\s.,;:–—-]*/)![0].length] as const),
  ].filter(Boolean) as Array<readonly [number, number]>;
  if (cuts.length === 0) return [s.replace(/[.,;:]$/, ''), ''];
  const [at, skip] = cuts.sort((a, b) => a[0] - b[0])[0]!;
  return cut(at, skip);
}

export function readSteps(text: string): Step[] {
  const out: Step[] = [];
  let known: Known = {};
  /** A date alone on its line, waiting for its place. */
  let waiting = '';
  const add = (date: string, place: string, note: string) => out.push(blankStep({ date, place, text: note }));
  for (const raw of text.normalize('NFC').split(/\r\n|\n|\r/)) {
    const line = raw
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      // What a wiki puts next to its headings.
      .replace(/\[\s*modifier[^\]]*\]/gi, '')
      .replace(/^[\s#>]*(?:[-*•–—·]\s+)?/, '')
      .replace(/\*\*|’/g, (c) => (c === '’' ? "'" : ''))
      .trim();
    if (!line) continue;

    // A row of a spreadsheet: the date may be in any of the first columns.
    const cells = line.split(/\t|;/).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
    if (cells.length > 1) {
      const at = cells.slice(0, 3).findIndex((c) => c && readDate(c, known)?.length === c.length);
      if (at >= 0) {
        const { date, parts } = readDate(cells[at]!, known)!;
        const until = readDate(cells[at + 1] ?? '', { y: parts.y, m: parts.m });
        const range = until && until.length === cells[at + 1]!.length && until.date > date && /^\d/.test(date);
        const rest = cells.filter((c, i) => c && i !== at && !(range && i === at + 1));
        known = { y: parts.y, m: parts.m };
        if (rest.length) add(range ? `${date}/${until.date.split('/').at(-1)}` : date, back(rest[0]!), back(rest.slice(1).join(', ')));
        waiting = '';
        continue;
      }
      // The names of the columns.
      if (out.length === 0 && /^(date|du|debut|lieu|commune|etape)/.test(plain(cells[0]!))) continue;
    }

    const found = readDate(line, known);
    if (found) {
      const rest = line.slice(found.length);
      const body = rest.replace(/^[\s:;,.–—-]+/, '');
      const alone = body === '';
      // "14 juillet, Verdun" but not "2 bataillons à Verdun": something must part the date from the rest.
      if (alone || /^[\s:;,.–—-]/.test(rest)) {
        known = { y: found.parts.y ?? known.y, m: found.parts.m };
        if (alone) {
          waiting = found.parts.d !== undefined || found.date.includes('/') ? found.date : '';
          continue;
        }
        const [place, note] = splitPlace(body);
        add(found.date, back(place), back(note));
        waiting = '';
        continue;
      }
    }
    // The other way round: "Verdun, 21 février 1916", "Verdun (février 1916)".
    const tail = line.match(/^(.{2,60}?)(?:\s*[:,–—-]\s+|\s+\(|\s+(?=(?:du|en|le)\s))([^()]+)\)?$/);
    const date = tail && readDate(tail[2]!, known);
    if (tail && date && date.date && date.length === tail[2]!.trim().length && /\d{4}|\//.test(tail[2]!)) {
      known = { y: date.parts.y, m: date.parts.m };
      add(date.date, back(tail[1]!), '');
      continue;
    }
    const last = out.at(-1);
    if (waiting) {
      const [place, note] = splitPlace(line);
      add(waiting, back(place), back(note));
      waiting = '';
    } else if (last && (line.length > 48 || /^[\p{Ll}«"]/u.test(line) || /[.!?]$/.test(line))) last.text = [last.text, back(line)].filter(Boolean).join('\n');
    else {
      const [place, note] = splitPlace(line);
      add('', back(place), back(note));
    }
  }
  return out;
}
const back = (s: string) => s.replace(/'/g, '’').trim();

/** Writes the list back, so that it can be copied, corrected and read again. */
export const writeSteps = (steps: readonly Step[]): string =>
  steps.map((s) => [[formatStay(s.date), s.place].filter(Boolean).join(' : '), s.text.replace(/\s*\n\s*/g, ' ')].filter(Boolean).join(' — ')).join('\n');

export const readStay = (text: string): string => {
  const found = readDate(text.trim().normalize('NFC').replace(/’/g, "'"), {});
  return found && found.date && found.length === text.trim().length ? found.date : parseWhen(text);
};

