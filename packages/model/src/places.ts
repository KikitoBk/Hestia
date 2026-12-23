import type { Id, GeoPoint } from './types';

/**
 * Names of places as trees and archives write them: "Poitiers, Vienne, France",
 * "Grugies (02)", "Leernes (Belgique)", "Fort de Vaux". What they say is read
 * here; finding them on Earth is a service's job (apps/web/src/data/atlas.ts),
 * and choosing among its answers is done here too.
 */

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
export const slug = (s: string): string => plain(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The id says the name: two devices that look the same place up write the same record. Empty for no name. */
export const placeId = (name: string): Id => (slug(name) ? `place.${slug(name)}` : '');
/** "Poitiers, Vienne, France" → "Poitiers". */
export const shortPlace = (name: string): string => name.split(/[,(]/)[0]!.trim() || name.trim();

const DEPARTMENTS = '01 Ain|02 Aisne|03 Allier|04 Alpes-de-Haute-Provence|04 Basses-Alpes|05 Hautes-Alpes|06 Alpes-Maritimes|07 Ardèche|08 Ardennes|09 Ariège|10 Aube|11 Aude|12 Aveyron|13 Bouches-du-Rhône|14 Calvados|15 Cantal|16 Charente|17 Charente-Maritime|17 Charente-Inférieure|18 Cher|19 Corrèze|2A Corse-du-Sud|2B Haute-Corse|21 Côte-d’Or|22 Côtes-d’Armor|22 Côtes-du-Nord|23 Creuse|24 Dordogne|25 Doubs|26 Drôme|27 Eure|28 Eure-et-Loir|29 Finistère|30 Gard|31 Haute-Garonne|32 Gers|33 Gironde|34 Hérault|35 Ille-et-Vilaine|36 Indre|37 Indre-et-Loire|38 Isère|39 Jura|40 Landes|41 Loir-et-Cher|42 Loire|43 Haute-Loire|44 Loire-Atlantique|44 Loire-Inférieure|45 Loiret|46 Lot|47 Lot-et-Garonne|48 Lozère|49 Maine-et-Loire|50 Manche|51 Marne|52 Haute-Marne|53 Mayenne|54 Meurthe-et-Moselle|55 Meuse|56 Morbihan|57 Moselle|58 Nièvre|59 Nord|60 Oise|61 Orne|62 Pas-de-Calais|63 Puy-de-Dôme|64 Pyrénées-Atlantiques|64 Basses-Pyrénées|65 Hautes-Pyrénées|66 Pyrénées-Orientales|67 Bas-Rhin|68 Haut-Rhin|69 Rhône|70 Haute-Saône|71 Saône-et-Loire|72 Sarthe|73 Savoie|74 Haute-Savoie|75 Paris|75 Seine|76 Seine-Maritime|76 Seine-Inférieure|77 Seine-et-Marne|78 Yvelines|78 Seine-et-Oise|79 Deux-Sèvres|80 Somme|81 Tarn|82 Tarn-et-Garonne|83 Var|84 Vaucluse|85 Vendée|86 Vienne|87 Haute-Vienne|88 Vosges|89 Yonne|90 Territoire de Belfort|91 Essonne|92 Hauts-de-Seine|93 Seine-Saint-Denis|94 Val-de-Marne|95 Val-d’Oise|971 Guadeloupe|972 Martinique|973 Guyane|974 La Réunion|974 Réunion|976 Mayotte';
/** Two old departments were cut into several: their name does not say which. */
const VAGUE = new Set(['seine', 'seine-et-oise']);
const DEPARTMENT = new Map(DEPARTMENTS.split('|').map((d) => [slug(d.slice(d.indexOf(' ') + 1)), d.slice(0, d.indexOf(' '))]));

const ISO = 'AD AE AF AL AM AO AR AT AU AZ BA BD BE BF BG BH BI BJ BO BR BY CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DO DZ EC EE EG ES ET FI FR GA GB GE GH GM GN GQ GR GT GW HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KM KR KW KZ LA LB LI LK LR LT LU LV LY MA MC MD ME MG MK ML MM MR MT MU MX MY MZ NA NC NE NG NI NL NO NP NZ OM PA PE PF PH PK PL PM PT PY QA RO RS RU RW SA SC SD SE SI SK SN SO SV SY SZ TD TG TH TJ TM TN TR TW TZ UA UG US UY UZ VA VE VN YE ZA ZM ZW';
const OLD: Record<string, string> = { angleterre: 'GB', ecosse: 'GB', 'pays-de-galles': 'GB', 'grande-bretagne': 'GB', hollande: 'NL', usa: 'US', 'etats-unis-d-amerique': 'US', prusse: 'DE', baviere: 'DE', indochine: 'VN', tonkin: 'VN', annam: 'VN', cochinchine: 'VN', dahomey: 'BJ', 'haute-volta': 'BF', 'afrique-du-sud': 'ZA', birmanie: 'MM', perse: 'IR', tchecoslovaquie: 'CZ', boheme: 'CZ', urss: 'RU', belgie: 'BE', deutschland: 'DE', italia: 'IT', espana: 'ES' };
let countries: Map<string, string> | null = null;
function countryOf(word: string): string {
  if (!countries) {
    const names = new Intl.DisplayNames(['fr'], { type: 'region' });
    const english = new Intl.DisplayNames(['en'], { type: 'region' });
    countries = new Map(Object.entries(OLD));
    for (const code of ISO.split(' ')) for (const n of [names, english]) countries.set(slug(n.of(code) ?? code), code);
  }
  return countries.get(word) ?? '';
}

export interface PlaceName {
  /** What to look for. */
  name: string;
  /** Department number, when the name gives it. */
  dept: string;
  /** Two letters, when the name gives it. */
  country: string;
  /** Other words: a town for a place in it, a region… */
  hints: string[];
}

export function readPlace(text: string): PlaceName {
  const [first = '', ...rest] = text.split(/[,()[\]]/).map((s) => s.trim()).filter(Boolean);
  const out: PlaceName = { name: first, dept: '', country: '', hints: [] };
  for (const part of rest) {
    const word = slug(part);
    const code = part.match(/^(?:F-?)?(2[ab]|97\d|\d\d)(?:\d{2,3})?$/i)?.[1]?.toUpperCase();
    if (code) out.dept ||= code;
    else if (DEPARTMENT.has(word) && !VAGUE.has(word)) out.dept ||= DEPARTMENT.get(word)!;
    else if (countryOf(word)) out.country ||= countryOf(word);
    else if (word) out.hints.push(word);
  }
  if (out.dept) out.country = 'FR';
  // "Paris 14e": the town, for want of better.
  const town = first.match(/^(paris|lyon|marseille)\s+\d+\s*(?:e|er|ème|eme)?(?:\s+arr.*)?$/i);
  if (town) out.name = town[1]!;
  return out;
}

/** An answer of a service. */
export interface Candidate extends GeoPoint {
  name: string;
  dept: string;
  country: string;
  /** The towns and regions it is in. */
  area: string[];
  /** Shown to tell it from the others: "Aisne", "Hainaut, Belgique". */
  label: string;
  population: number;
}

export function distance(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const bare = (s: string) => slug(s).replace(/^(?:le|la|les|l)-/, '').replace(/\bst(e?)\b/g, 'saint$1');
/** Best first. Those that contradict what the name says are left out. */
export function rankPlaces(wanted: PlaceName, found: readonly Candidate[], near: GeoPoint | null = null): Array<{ place: Candidate; exact: boolean; score: number }> {
  const name = bare(wanted.name);
  return found
    .flatMap((place) => {
      if (wanted.country && place.country && wanted.country !== place.country) return [];
      if (wanted.dept && place.dept && wanted.dept !== place.dept) return [];
      const other = bare(place.name);
      const exact = other === name;
      if (!exact && !other.includes(name) && !name.includes(other)) return [];
      const area = place.area.map(slug);
      const hinted = wanted.hints.filter((h) => area.some((a) => a.includes(h) || h.includes(a))).length;
      const score = (exact ? 100 : 0) + hinted * 30 + Math.log10(place.population + 1) * 2 - (near ? Math.min(25, distance(near, place) / 20) : 0);
      return [{ place, exact, score }];
    })
    .sort((a, b) => b.score - a.score);
}

/** The place meant, and whether someone should check. */
export function choosePlace(wanted: PlaceName, found: readonly Candidate[], near: GeoPoint | null = null): { place: Candidate; unsure: boolean } | null {
  const ranked = rankPlaces(wanted, found, near);
  const best = ranked[0];
  if (!best) return null;
  const rival = ranked.slice(1).find((r) => r.exact && distance(r.place, best.place) > 15);
  // Between a big town and a hamlet of the same name, people mean the town.
  const clear = !rival || best.score - rival.score > 25 || best.place.population > 50 * (rival.place.population + 20);
  // "Saint-Maixent" is a village, and what everyone calls Saint-Maixent-l'École.
  const name = `${bare(wanted.name)}-`;
  const known = ranked.some((r) => !r.exact && bare(r.place.name).startsWith(name) && distance(r.place, best.place) > 15 && r.place.population > 5 * (best.place.population + 100));
  return { place: best.place, unsure: !best.exact || !clear || known };
}
