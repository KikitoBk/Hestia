import 'maplibre-gl/dist/maplibre-gl.css';
import { gather, happenings, lifeOnMap, line, placeId, schedule, shortPlace, shown, standAt, type GeoPoint, type Happening, type Step, type Stop } from '@hestia/model';
import { AttributionControl, LngLatBounds, Map, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Face } from '../components/Face';
import { lookUp, useAtlas } from '../data/atlas';
import { lifeId, openPage, useStore } from '../state/store';
import { coverOutline, drawLine, GROUNDS, plainStyle, setGround } from './ground';
import { FamilyPanel } from './FamilyPanel';
import { JourneyPanel } from './JourneyPanel';
import { PlacingBar, putHere } from './Placing';
import { JourneyBar, YearBar } from './TimeBar';
import { isPhone, mapUi, useMapUi } from './ui';

setWorkerUrl(workerUrl);

export type Leg = Step | Happening;
export const isStep = (l: Leg): l is Step => 'at' in l;

/** What is followed, with its stops in the order of time. */
export function useJourney() {
  const id = useStore((s) => s.journey);
  const kin = useStore((s) => s.kin);
  return useMemo(() => {
    const life = lifeId(id);
    const journey = kin.journey(id);
    const legs: Leg[] = life ? lifeOnMap(kin, life) : (journey?.steps ?? []);
    const where = (l: Leg): GeoPoint | null => (isStep(l) && l.at) || (kin.place(l.place) ?? null);
    return { id, life, journey, person: kin.person(life ?? journey?.person), legs, where, stops: schedule(legs, where) as Array<Stop<Leg>> };
  }, [id, kin]);
}

/** The family, or a journey, on the map. Loaded only when it is first opened. */
export default function MapView() {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<Map | null>(null);
  const [failed, setFailed] = useState(false);
  const { online, ground } = useAtlas();
  const { kin, focus, here, placing, frame, readonly } = useStore();
  const followed = useJourney();
  const { year, hidden } = useMapUi();

  useEffect(() => {
    let m: Map;
    try {
      m = new Map({
        container: box.current!,
        style: plainStyle(),
        center: [2.6, 46.8],
        zoom: isPhone() ? 4.2 : 5.2,
        minZoom: 1,
        maxZoom: 17,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        locale: { 'AttributionControl.ToggleAttribution': 'Sources de la carte', 'Map.Title': 'Carte' },
      });
    } catch {
      setFailed(true);
      return;
    }
    m.touchZoomRotate.disableRotation();
    m.addControl(new AttributionControl({ compact: true, customAttribution: 'Lieux : IGN, GeoNames (Open-Meteo)' }), isPhone() ? 'top-left' : 'bottom-right');
    m.on('sourcedata', (e) => {
      if (e.sourceId === 'today' && e.coord) coverOutline(m, true);
    });
    m.on('error', (e) => {
      if ((e as { sourceId?: string }).sourceId === 'today' && !navigator.onLine) coverOutline(m, false);
    });
    m.once('style.load', () => setMap(m));
    return () => {
      setMap(null);
      m.remove();
    };
  }, []);

  const laid = useRef(ground);
  useEffect(() => {
    if (!map) return;
    setGround(map, online === true, ground);
    // Old maps only begin at a certain scale: go there, or nothing would change.
    const from = GROUNDS.find((g) => g.id === ground)?.zooms?.[0];
    if (laid.current !== ground && from && map.getZoom() < from - 1) map.easeTo({ zoom: from - 0.9, ...(laid.current === 'today' && map.getZoom() < 4 ? { center: [2.6, 46.8] } : {}), duration: 700 });
    laid.current = ground;
  }, [map, online, ground]);
  useEffect(() => {
    // The credits are read, then make room; the button brings them back.
    if (!map || !isPhone()) return;
    const t = setTimeout(() => map.getContainer().querySelector('.maplibregl-compact-show .maplibregl-ctrl-attrib-button')?.dispatchEvent(new MouseEvent('click', { bubbles: true })), 6000);
    return () => clearTimeout(t);
  }, [map]);

  // ------------------------------------------------ where things are

  const people = useMemo(() => shown(kin, focus, here), [kin, focus, here]);
  const events = useMemo(() => happenings(kin, people), [kin, people]);
  const names = useMemo(() => {
    const all = [...events.map((e) => e.place), ...kin.journeys.flatMap((j) => j.steps.filter((s) => !s.at).map((s) => s.place))];
    return [...new globalThis.Map(all.filter((n) => placeId(n)).map((n) => [placeId(n), n])).values()];
  }, [events, kin]);
  useEffect(() => {
    if (online) lookUp([...followed.legs.filter((l) => !(isStep(l) && l.at)).map((l) => l.place), ...names]);
  }, [online, names, followed.legs]);
  useEffect(() => {
    const back = () => lookUp(names);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [names]);

  // ------------------------------------------------ what is in view

  const inView = followed.id ? followed.stops.map((s) => s.at) : names.flatMap((n) => kin.place(n) ?? []);
  const any = inView.length > 0;
  const fit = useRef(() => undefined as void);
  fit.current = () => {
    if (!map || inView.length === 0) return;
    const bounds = new LngLatBounds();
    for (const [lon, lat] of line(inView)) bounds.extend([lon, lat]);
    map.fitBounds(bounds, { padding: room(), maxZoom: 11, duration: 700 });
  };
  useEffect(() => fit.current(), [map, followed.id, any, frame, focus]);
  // Places come in one after the other: the whole is framed again once they are all there, unless someone moved the map.
  const left = useAtlas((s) => s.left);
  const moved = useRef(false);
  useEffect(() => {
    if (!map) return;
    const on = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moved.current = true;
    };
    map.on('movestart', on);
    return () => void map.off('movestart', on);
  }, [map]);
  const looking = useRef(false);
  useEffect(() => {
    if (left === 0 && looking.current && !moved.current) fit.current();
    looking.current = left > 0;
  }, [left]);
  const look = useMapUi((s) => s.look);
  useEffect(() => {
    if (!map || !look) return;
    moved.current = true;
    map.easeTo({ center: [look.lon, look.lat], zoom: Math.max(map.getZoom(), 8), padding: room(), duration: 600 });
  }, [map, look]);

  // ------------------------------------------------ putting a place by hand

  useEffect(() => {
    if (!map || !placing) return;
    const canvas = map.getCanvas();
    canvas.style.cursor = 'crosshair';
    const onClick = (e: { lngLat: { lat: number; lng: number } }) => putHere({ lat: e.lngLat.lat, lon: ((((e.lngLat.lng + 180) % 360) + 360) % 360) - 180 });
    map.on('click', onClick);
    return () => {
      canvas.style.cursor = '';
      map.off('click', onClick);
    };
  }, [map, placing]);

  const seen = useMemo(() => events.filter((e) => !hidden.has(e.kind) && (year === null || (yearOfEvent(e) ?? Infinity) <= year)), [events, hidden, year]);

  return (
    <div className={`hestia-map absolute inset-0 bg-bg ${placing ? 'is-placing' : ''}`} data-testid="map">
      {/* Its pins pile up among themselves, under the panels. */}
      <div ref={box} className="isolate h-full w-full" />
      {failed && (
        <p role="alert" className="absolute inset-0 grid place-items-center px-8 text-center text-ink-muted sm:pl-[430px]">
          <span className="max-w-[420px]">Ce navigateur ne sait pas dessiner la carte : il lui faut WebGL, parfois coupé dans ses réglages.</span>
        </p>
      )}
      {map && (followed.id ? <JourneyMarks map={map} followed={followed} /> : <FamilyMarks map={map} events={seen} />)}
      {followed.id ? <JourneyPanel key={`panel.${followed.id}`} followed={followed} /> : <FamilyPanel events={events} seen={seen} names={names} />}
      {placing && !readonly ? <PlacingBar /> : followed.id ? <JourneyBar key={`bar.${followed.id}`} stops={followed.stops} /> : <YearBar events={events} />}
    </div>
  );
}

/** What the panel, the bars and the names around the points take. */
const room = () => (isPhone() ? { top: 90, bottom: 190, left: 46, right: 46 } : { top: 100, bottom: 150, left: 460, right: 90 });
const yearOfEvent = (e: Happening) => Number(e.date.match(/\d{4}/)?.[0]) || null;

function Pin({ map, at, z = 1, children }: { map: Map; at: GeoPoint; z?: number; children: ReactNode }) {
  const [marker] = useState(() => new Marker({ element: document.createElement('div') }));
  useEffect(() => {
    marker.setLngLat([at.lon, at.lat]).addTo(map);
    return () => void marker.remove();
  }, [map, marker]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void marker.setLngLat([at.lon, at.lat]), [marker, at.lat, at.lon]);
  useEffect(() => void (marker.getElement().style.zIndex = String(z)), [marker, z]);
  return createPortal(children, marker.getElement());
}

function useZoom(map: Map) {
  const [zoom, setZoom] = useState(() => map.getZoom());
  useEffect(() => {
    const on = () => setZoom(Math.round(map.getZoom() * 4) / 4);
    map.on('zoom', on);
    return () => void map.off('zoom', on);
  }, [map]);
  return zoom;
}

// ---------------------------------------------------------------- the family

function FamilyMarks({ map, events }: { map: Map; events: Happening[] }) {
  const kin = useStore((s) => s.kin);
  const picked = useMapUi((s) => s.picked);
  const zoom = useZoom(map);
  const places = useMemo(() => {
    const by = new globalThis.Map<string, Happening[]>();
    for (const e of events) {
      const id = placeId(e.place);
      by.set(id, [...(by.get(id) ?? []), e]);
    }
    return [...by].flatMap(([id, list]) => {
      const place = kin.place(list[0]!.place);
      return place ? [{ id, name: place.name, list, weight: list.length, lat: place.lat, lon: place.lon }] : [];
    });
  }, [events, kin]);
  const groups = useMemo(() => gather(places, zoom, 54), [places, zoom]);
  return groups.map((g) => {
    const list = g.points.flatMap((p) => p.list);
    const ids = g.points.map((p) => p.id);
    const kinds = ['birth', 'union', 'death', 'fact'].map((k) => list.filter((e) => e.kind === k).length);
    const main = (['birth', 'union', 'death', 'fact'] as const)[kinds.indexOf(Math.max(...kinds))]!;
    const on = ids.some((id) => picked.includes(id));
    const name = shortPlace(g.points[0]!.name);
    const size = Math.min(52, 30 + Math.sqrt(list.length) * 4);
    return (
      <Pin key={g.points[0]!.id} map={map} at={g.at} z={on ? 1000 : 10 + Math.min(900, list.length)}>
        <button
          type="button"
          data-place={name}
          aria-label={`${name}${ids.length > 1 ? ` et ${ids.length - 1} autre${ids.length > 2 ? 's' : ''} lieu${ids.length > 2 ? 'x' : ''}` : ''}, ${list.length} événement${list.length > 1 ? 's' : ''}`}
          onClick={(e) => {
            if (useStore.getState().placing) return;
            e.stopPropagation();
            mapUi({ picked: ids, sheet: true });
            if (ids.length > 1 && zoom < 12) {
              const bounds = new LngLatBounds();
              for (const p of g.points) bounds.extend([p.lon, p.lat]);
              map.fitBounds(bounds, { padding: room(), maxZoom: 13, duration: 600 });
            }
          }}
          className={`pin pin-${main} ${on ? 'is-on' : ''}`}
        >
          <span className="pin-dot" style={{ width: size, height: size }}>
            {list.length}
          </span>
          <span className="pin-name">{name}{ids.length > 1 && <small> +{ids.length - 1}</small>}</span>
        </button>
      </Pin>
    );
  });
}

// ---------------------------------------------------------------- a journey

function JourneyMarks({ map, followed }: { map: Map; followed: ReturnType<typeof useJourney> }) {
  const { stops, person } = followed;
  const day = useMapUi((s) => s.day);
  const playing = useMapUi((s) => s.playing);
  const zoom = useZoom(map);
  const now = standAt(stops, day);
  const at = now?.at;

  useEffect(() => {
    drawLine(map, 'way', line(stops.map((s) => s.at)));
    return () => {
      drawLine(map, 'way', []);
      drawLine(map, 'done', []);
    };
  }, [map, stops]);
  useEffect(() => {
    if (!now) return;
    drawLine(map, 'done', line([...stops.slice(0, now.stop + 1).map((s) => s.at), now.at]));
  }, [map, stops, day]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stays with them while they walk, without moving the map at every step.
  useEffect(() => {
    if (!playing || !at || map.isMoving()) return;
    const p = map.project([at.lon, at.lat]);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const r = room();
    if (p.x < r.left || p.x > w - r.right || p.y < r.top || p.y > h - r.bottom) map.easeTo({ center: [at.lon, at.lat], padding: r, duration: 900 });
  }, [map, playing, at?.lat, at?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  // The same place twice (gone and come back) is one point; names only where there is room.
  const points = useMemo(() => {
    const by = new globalThis.Map<string, { key: string; at: GeoPoint; first: number; stops: Array<Stop<Leg>>; name: string }>();
    stops.forEach((s, i) => {
      const key = `${s.at.lat.toFixed(3)},${s.at.lon.toFixed(3)}`;
      const known = by.get(key);
      if (known) known.stops.push(s);
      else by.set(key, { key, at: s.at, first: i, stops: [s], name: s.step.place });
    });
    return [...by.values()];
  }, [stops]);
  const named = useMemo(() => new Set(gather(points.map((p) => ({ ...p.at, key: p.key, weight: (p.name ? 1000 : 0) + p.stops.length * 10 - p.first / 100 })), zoom, 58).map((g) => g.points[0]!.key)), [points, zoom]);

  return (
    <>
      {points.map((p) => (
        <Pin key={p.key} map={map} at={p.at} z={named.has(p.key) ? 20 : 10}>
          <button
            type="button"
            aria-label={p.name || 'Étape sans nom'}
            data-reached={now !== null && p.first <= now.stop}
            className={`stop ${now !== null && p.first <= now.stop ? 'is-reached' : ''}`}
            onClick={(e) => {
              if (useStore.getState().placing) return;
              e.stopPropagation();
              // Coming back to a place: a second touch goes to the second time.
              const later = p.stops.find((s) => s.arrive > day + 0.01) ?? p.stops[0]!;
              mapUi({ day: later.arrive, playing: false });
            }}
          >
            {named.has(p.key) && p.name && <span className="pin-name">{shortPlace(p.name)}</span>}
          </button>
        </Pin>
      ))}
      {now && person && (
        <Pin map={map} at={now.at} z={2000}>
          <button type="button" data-testid="walker" aria-label={`Ouvrir la fiche de ${person.given || 'cette personne'}`} onClick={() => !useStore.getState().placing && openPage(person.id)} className="walker">
            <Face person={person} size={42} />
          </button>
        </Pin>
      )}
    </>
  );
}
