import { blankStep, readStay, readSteps, type Step } from '@hestia/model';
import { strFromU8, unzipSync } from 'fflate';

/** Journeys made elsewhere: a list, a spreadsheet, or a file from a map (GPX, KML, KMZ, GeoJSON). */
export const TRACK_FILES = '.csv,.tsv,.txt,.gpx,.kml,.kmz,.geojson,.json';

const MANY = 300;

export async function readTrack(file: File): Promise<Step[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith('.kmz')) {
    const files = unzipSync(bytes);
    const kml = Object.keys(files).find((f) => f.toLowerCase().endsWith('.kml'));
    return kml ? fromXml(strFromU8(files[kml]!)) : [];
  }
  const text = decode(bytes);
  if (/^\s*[{[]/.test(text) && /json$/.test(name)) return fromGeoJson(text);
  if (/^\s*(?:\ufeff)?</.test(text)) return fromXml(text);
  // A comma parts the columns only when nothing better does.
  return readSteps(/\.csv$/.test(name) && !/[;\t]/.test(text) ? text.replace(/,(?=(?:[^"\n]*"[^"\n]*")*[^"\n]*$)/gm, ';') : text);
}
const decode = (bytes: Uint8Array) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\ufeff/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
};

const isoDay = (s: string | null | undefined): string => {
  const m = s?.trim().match(/^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?/);
  return m ? [m[1], m[2], m[3]].filter(Boolean).join('-') : '';
};
const at = (lat: unknown, lon: unknown) => {
  const p = { lat: Number(lat), lon: Number(lon) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? p : null;
};

function fromXml(text: string): Step[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) return [];
  const all = (root: Document | Element, tag: string) => [...root.getElementsByTagNameNS('*', tag)];
  const said = (e: Element, tag: string) => all(e, tag)[0]?.textContent?.trim() ?? '';
  const steps: Step[] = [];

  // GPX: named points, or the points of the route, or of the track.
  const points = [all(doc, 'wpt'), all(doc, 'rtept'), all(doc, 'trkpt')].find((l) => l.length > 0) ?? [];
  for (const p of points) {
    const where = at(p.getAttribute('lat'), p.getAttribute('lon'));
    if (where) steps.push(blankStep({ at: where, place: said(p, 'name'), date: isoDay(said(p, 'time')), text: said(p, 'desc') || said(p, 'cmt') }));
  }
  // KML: placemarks, as Google My Maps and Google Earth write them.
  for (const mark of all(doc, 'Placemark')) {
    const from = isoDay(said(mark, 'begin') || said(mark, 'when'));
    const to = isoDay(said(mark, 'end'));
    const name = said(mark, 'name');
    const note = plainText(said(mark, 'description'));
    const inside = readSteps(name)[0];
    const date = from && to && to > from ? `${from}/${to}` : from || inside?.date || dateIn(note);
    const place = !from && inside?.date ? inside.place : name;
    const point = all(mark, 'Point')[0];
    const lines = point ? [said(point, 'coordinates')] : said(mark, 'coordinates').split(/\s+/);
    lines.filter(Boolean).forEach((c, i) => {
      const [lon, lat] = c.trim().split(',');
      const where = at(lat, lon);
      if (where) steps.push(blankStep({ at: where, ...(i === 0 ? { place, date, text: note } : {}) }));
    });
  }
  return thin(steps);
}
const plainText = (html: string) => (html ? (new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent ?? '').trim() : '');
/** The note starts with a date, alone or followed by something. */
const dateIn = (note: string) => {
  const first = note.split('\n')[0]!.trim();
  const alone = readStay(first);
  return first && !alone.startsWith('"') ? alone : (readSteps(first)[0]?.date ?? '');
};

interface Feature {
  geometry?: { type: string; coordinates: unknown } | null;
  properties?: Record<string, unknown> | null;
}
function fromGeoJson(text: string): Step[] {
  const data = JSON.parse(text) as Feature & { features?: Feature[] };
  const steps: Step[] = [];
  for (const f of data.features ?? [data]) {
    const p = f.properties ?? {};
    const word = (...keys: string[]) => {
      const key = Object.keys(p).find((k) => keys.includes(k.toLowerCase()));
      return key ? String(p[key] ?? '') : '';
    };
    const about = { place: word('place', 'lieu', 'name', 'nom', 'title'), date: isoDay(word('date', 'when', 'time', 'start', 'debut')) || dateIn(word('date', 'when')), text: word('text', 'note', 'description', 'desc') };
    const c = f.geometry?.coordinates;
    const list = f.geometry?.type === 'Point' ? [c] : f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiPoint' ? (c as unknown[]) : [];
    list.forEach((xy, i) => {
      const where = Array.isArray(xy) ? at(xy[1], xy[0]) : null;
      if (where) steps.push(blankStep({ at: where, ...(i === 0 ? about : {}) }));
    });
  }
  return thin(steps);
}

/** A track recorded every second is not a list of steps: what has a name stays, the rest is spaced out. */
function thin(steps: Step[]): Step[] {
  if (steps.length <= MANY) return steps;
  const every = Math.ceil(steps.length / MANY);
  return steps.filter((s, i) => i % every === 0 || i === steps.length - 1 || s.place || s.text);
}
