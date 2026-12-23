import { choosePlace, placeId, rankPlaces, readPlace, type Candidate, type GeoPoint, type Place } from '@hestia/model';
import { create } from 'zustand';
import { settle, useStore } from '../state/store';

/**
 * What comes from outside for the map: the ground, and where places are. All
 * free and without an account. They receive names of places and the part of
 * the world on screen, never a person's name, and only once someone agreed:
 * until then the map is the outline of the countries that ships with the app.
 */

export type Ground = 'today' | '1950' | 'staff' | 'cassini' | 'front';

interface Atlas {
  /** null: not asked yet on this device. */
  online: boolean | null;
  ground: Ground;
  /** Places still being looked up. */
  left: number;
  /** The last search could not reach the services. */
  cut: boolean;
  /** Looked up since the app was opened, and not found. */
  unknown: ReadonlySet<string>;
}

const KEY = 'hestia.map';
const kept = (): Partial<Atlas> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Atlas>;
  } catch {
    return {};
  }
};
export const useAtlas = create<Atlas>(() => ({ online: null, ground: 'today', ...kept(), left: 0, cut: false, unknown: new Set() }));
export function setAtlas(change: Partial<Pick<Atlas, 'online' | 'ground'>>) {
  useAtlas.setState(change);
  const { online, ground } = useAtlas.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ online, ground }));
  } catch {
    // Asked again next time.
  }
}

// ---------------------------------------------------------------- the services

const ask = async (url: string, values: Record<string, string>): Promise<unknown> => {
  const r = await fetch(`${url}?${new URLSearchParams(values)}`, { signal: AbortSignal.timeout(15_000), referrerPolicy: 'origin' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};

interface IgnAnswer {
  features?: Array<{ geometry: { coordinates: [number, number] }; properties: { toponym?: string; category?: string[]; depcode?: string[]; city?: string[]; extrafields?: { population?: string } } }>;
}
/** France: every town, hamlet, wood, fort… (IGN, Géoplateforme). */
async function inFrance(name: string, towns: boolean): Promise<Candidate[]> {
  const data = (await ask('https://data.geopf.fr/geocodage/search', { q: name, index: 'poi', limit: '15', ...(towns ? { category: 'commune' } : {}) })) as IgnAnswer;
  return (data.features ?? []).flatMap(({ geometry, properties: p }) => {
    const [lon, lat] = geometry.coordinates;
    if (!p.toponym || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const dept = p.depcode?.[0] ?? '';
    const city = p.city?.filter((c) => c !== p.toponym) ?? [];
    return [{ name: p.toponym, dept, country: 'FR', area: city, label: [city[0], dept].filter(Boolean).join(', '), population: Number(p.extrafields?.population) || 0, lat, lon }];
  });
}

interface MeteoAnswer {
  results?: Array<{ name: string; latitude: number; longitude: number; country_code?: string; country?: string; admin1?: string; admin2?: string; admin3?: string; population?: number; feature_code?: string }>;
}
/** The rest of the world (GeoNames, served by Open-Meteo). */
async function inWorld(name: string): Promise<Candidate[]> {
  const data = (await ask('https://geocoding-api.open-meteo.com/v1/search', { name, count: '15', language: 'fr', format: 'json' })) as MeteoAnswer;
  return (data.results ?? []).map((r) => ({
    name: r.name,
    dept: '',
    country: r.country_code ?? '',
    area: [r.admin1, r.admin2, r.admin3].filter((a): a is string => Boolean(a)),
    label: [r.admin2 ?? r.admin1, r.country].filter(Boolean).join(', '),
    population: r.population ?? 0,
    lat: r.latitude,
    lon: r.longitude,
  }));
}

const abroad = (country: string) => country !== '' && country !== 'FR';

/** Where a place is, or null when nobody knows it by that name. */
export async function locate(text: string, near: GeoPoint | null = null): Promise<{ place: Candidate; unsure: boolean } | null> {
  const wanted = readPlace(text);
  if (abroad(wanted.country)) return choosePlace(wanted, await inWorld(wanted.name), near);
  const town = choosePlace(wanted, await inFrance(wanted.name, true), near);
  const exact = (c: { place: Candidate } | null) => c !== null && rankPlaces(wanted, [c.place])[0]?.exact === true;
  if (exact(town)) return town;
  const spot = choosePlace(wanted, await inFrance(wanted.name, false), near);
  if (exact(spot)) return spot;
  const far = wanted.country === '' ? choosePlace(wanted, await inWorld(wanted.name), near) : null;
  if (exact(far)) return far;
  return town ?? spot ?? far;
}

/** Every place of that name, for someone to pick. */
export async function suggest(text: string, near: GeoPoint | null = null): Promise<Candidate[]> {
  const wanted = readPlace(text);
  if (!wanted.name) return [];
  const found = await Promise.all([inFrance(wanted.name, true), inFrance(wanted.name, false), inWorld(wanted.name)].map((p) => p.catch(() => [])));
  const seen = new Set<string>();
  // What the name says may be what is wrong: only the name itself counts here.
  return rankPlaces({ ...wanted, dept: '', country: '', hints: [...wanted.hints] }, found.flat(), near)
    .map((r) => r.place)
    .filter((c) => {
      const key = `${c.lat.toFixed(1)},${c.lon.toFixed(1)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;
export const placeAt = (name: string, at: GeoPoint, unsure = false): Place => ({ id: placeId(name), kind: 'place', name, lat: round(at.lat), lon: round(at.lon), unsure });

// ---------------------------------------------------------------- looking places up

const waiting = new Map<string, string>();
let running = false;

/** Looks these places up, one after the other, and writes down where they are. */
export function lookUp(names: readonly string[], again = false) {
  const { online, unknown } = useAtlas.getState();
  const s = useStore.getState();
  if (!online || s.readonly) return;
  if (again) useAtlas.setState({ unknown: new Set() });
  for (const name of names) {
    const id = placeId(name);
    if (id && !s.kin.place(name) && (again || !unknown.has(id))) waiting.set(id, name);
  }
  if (!running && waiting.size > 0) void run();
}

async function run() {
  running = true;
  const tree = useStore.getState().tree?.id;
  let found: Place[] = [];
  let last: GeoPoint | null = null;
  const save = () => {
    // The tree may have been closed meanwhile: these are not another one's places.
    if (useStore.getState().tree?.id === tree) settle(found.filter((p) => !useStore.getState().recs.has(p.id)));
    found = [];
  };
  useAtlas.setState({ left: waiting.size, cut: false });
  try {
    for (const [id, name] of waiting) {
      if (useStore.getState().tree?.id !== tree) break;
      waiting.delete(id);
      const known = useStore.getState().kin.place(name);
      if (known) {
        last = known;
        continue;
      }
      const hit: Awaited<ReturnType<typeof locate>> = await locate(name, last);
      if (hit) {
        last = hit.place;
        found.push(placeAt(name, hit.place, hit.unsure));
      } else useAtlas.setState({ unknown: new Set([...useAtlas.getState().unknown, id]) });
      useAtlas.setState({ left: waiting.size });
      if (found.length >= 8) save();
    }
  } catch {
    // No network, or a service that rests: the rest waits for the next time.
    useAtlas.setState({ cut: true });
  }
  save();
  waiting.clear();
  running = false;
  useAtlas.setState({ left: 0 });
}
