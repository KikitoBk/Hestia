import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, LayerSpecification, Map, StyleSpecification } from 'maplibre-gl';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import world from 'world-atlas/countries-50m.json';
import type { Ground } from '../data/atlas';

/** The ground of the map: the outline that ships with the app, then what comes from outside, in Hestia's colours. */

const LAND = '#2c1f14';
const WATER = '#11171b';
const FONT = ['Noto Sans Regular'];
const NAME = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];

export const GROUNDS: ReadonlyArray<{ id: Ground; label: string; about: string; layer?: string; style?: string; format?: string; zooms?: [number, number]; bounds?: [number, number, number, number]; credit?: string }> = [
  { id: 'today', label: 'Aujourd’hui', about: 'Le monde entier' },
  { id: '1950', label: 'Vers 1950', about: 'France, carte de l’IGN', layer: 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', style: 'SCAN50_1950', format: 'image/jpeg', zooms: [3, 15], bounds: [-5.3, 41.2, 9.8, 51.2] },
  { id: 'front', label: 'Le front, novembre 1914', about: 'D’Arras à Belfort', layer: 'GEOGRAPHICALGRIDSYSTEMS.1914_11_15_ARRAS_VERDUN_BELFORT_fronts_600K', style: 'normal', format: 'image/png', zooms: [6, 10], bounds: [0.87, 47.33, 8.89, 51.29] },
  { id: 'staff', label: 'État-major, 1820-1866', about: 'France, relevés de l’armée', layer: 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', style: 'normal', format: 'image/jpeg', zooms: [6, 15], bounds: [-6.09, 41.18, 10.97, 51.28] },
  { id: 'cassini', label: 'Cassini, XVIIIe siècle', about: 'France, avant la Révolution', layer: 'BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI', style: 'normal', format: 'image/png', zooms: [6, 14], bounds: [-6.4, 40.93, 9.97, 51.89], credit: '© IGN, BnF' },
];

let outline: FeatureCollection | null = null;
const countries = () => {
  const topology = world as unknown as Topology<{ countries: GeometryCollection }>;
  return (outline ??= feature(topology, topology.objects.countries));
};
const nothing: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Everything that needs no network. */
export const plainStyle = (): StyleSpecification => ({
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    outline: { type: 'geojson', data: countries(), attribution: 'Natural Earth' },
    way: { type: 'geojson', data: nothing },
    done: { type: 'geojson', data: nothing },
  },
  layers: [
    { id: 'sea', type: 'background', paint: { 'background-color': WATER } },
    { id: 'land', type: 'fill', source: 'outline', paint: { 'fill-color': LAND } },
    { id: 'borders', type: 'line', source: 'outline', paint: { 'line-color': '#8a6a45', 'line-width': 0.8, 'line-opacity': 0.7 } },
    { id: 'way-edge', type: 'line', source: 'way', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#140c06', 'line-width': 7, 'line-opacity': 0.45 } },
    { id: 'way', type: 'line', source: 'way', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffe7c2', 'line-width': 3.5, 'line-dasharray': [0, 2.4] } },
    { id: 'done-edge', type: 'line', source: 'done', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#140c06', 'line-width': 8 } },
    { id: 'done', type: 'line', source: 'done', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffb547', 'line-width': 4.5 } },
  ],
});

const today = (): LayerSpecification[] => {
  const base = { source: 'today' } as const;
  const text = (color: string, size: unknown): Partial<LayerSpecification> => ({ paint: { 'text-color': color, 'text-halo-color': '#1a110a', 'text-halo-width': 1.4 }, layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': size, 'text-max-width': 8 } }) as Partial<LayerSpecification>;
  const road = (id: string, classes: string[], minzoom: number, color: string, width: unknown) =>
    ({ id: `today.${id}`, type: 'line', ...base, 'source-layer': 'transportation', minzoom, filter: ['match', ['get', 'class'], classes, true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width } }) as LayerSpecification;
  return [
    { id: 'today.base', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': LAND } },
    { id: 'today.wood', type: 'fill', ...base, 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#2b2816', 'fill-opacity': 0.9 } },
    { id: 'today.town', type: 'fill', ...base, 'source-layer': 'landuse', filter: ['==', ['get', 'class'], 'residential'], paint: { 'fill-color': '#3d2b1c' } },
    { id: 'today.water', type: 'fill', ...base, 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': WATER } },
    { id: 'today.river', type: 'line', ...base, 'source-layer': 'waterway', paint: { 'line-color': '#223038', 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.6, 14, 3] } },
    road('path', ['minor', 'service', 'track', 'path'], 12, '#47331f', ['interpolate', ['linear'], ['zoom'], 12, 0.5, 17, 5]),
    road('road', ['primary', 'secondary', 'tertiary', 'trunk'], 8, '#594027', ['interpolate', ['linear'], ['zoom'], 8, 0.5, 16, 6]),
    road('motorway', ['motorway'], 6, '#6d4c2b', ['interpolate', ['linear'], ['zoom'], 6, 0.6, 16, 7]),
    { id: 'today.building', type: 'fill', ...base, 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#4a3523' } },
    { id: 'today.region', type: 'line', ...base, 'source-layer': 'boundary', minzoom: 5, filter: ['all', ['>=', ['get', 'admin_level'], 3], ['<=', ['get', 'admin_level'], 6], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#8a6a45', 'line-width': 0.7, 'line-opacity': 0.45, 'line-dasharray': [3, 3] } },
    { id: 'today.country', type: 'line', ...base, 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#a8804f', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 10, 2] } },
    { id: 'today.sea-name', type: 'symbol', ...base, 'source-layer': 'water_name', ...text('#5d7683', 12) } as LayerSpecification,
    { id: 'today.village', type: 'symbol', ...base, 'source-layer': 'place', minzoom: 10, filter: ['match', ['get', 'class'], ['village', 'hamlet', 'suburb'], true, false], ...text('#a08c78', 12) } as LayerSpecification,
    { id: 'today.townname', type: 'symbol', ...base, 'source-layer': 'place', minzoom: 7, filter: ['==', ['get', 'class'], 'town'], ...text('#b8a28b', ['interpolate', ['linear'], ['zoom'], 7, 11, 14, 17]) } as LayerSpecification,
    { id: 'today.city', type: 'symbol', ...base, 'source-layer': 'place', minzoom: 4, filter: ['==', ['get', 'class'], 'city'], ...text('#cdb69d', ['interpolate', ['linear'], ['zoom'], 4, 11, 12, 20]) } as LayerSpecification,
    { id: 'today.countryname', type: 'symbol', ...base, 'source-layer': 'place', maxzoom: 7, filter: ['==', ['get', 'class'], 'country'], ...text('#8c7867', ['interpolate', ['linear'], ['zoom'], 2, 10, 6, 17]) } as LayerSpecification,
  ];
};

/** Puts the chosen ground under the journey. */
export function setGround(map: Map, online: boolean, ground: Ground) {
  for (const l of map.getStyle().layers) if (/^(today|old)\b/.test(l.id)) map.removeLayer(l.id);
  for (const id of ['today', 'old']) if (map.getSource(id)) map.removeSource(id);
  const old = GROUNDS.find((g) => g.id === ground);
  const paper = online && old?.layer !== undefined;
  // Pale dots vanish on white paper.
  map.setPaintProperty('way', 'line-color', paper ? '#5b1d08' : '#ffe7c2');
  map.setPaintProperty('way-edge', 'line-color', paper ? '#fff6e6' : '#140c06');
  map.setPaintProperty('way-edge', 'line-opacity', paper ? 0.65 : 0.45);
  map.setPaintProperty('done', 'line-color', paper ? '#d1480c' : '#ffb547');
  map.setPaintProperty('done-edge', 'line-color', paper ? '#fff6e6' : '#140c06');
  if (!online) return;
  map.addSource('today', { type: 'vector', url: 'https://tiles.openfreemap.org/planet' });
  for (const l of today()) map.addLayer(l, 'way-edge');
  if (!old?.layer) return;
  const query = Object.entries({ SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: old.layer, STYLE: old.style!, FORMAT: old.format!, TILEMATRIXSET: `PM_${old.zooms!.join('_')}` }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  map.addSource('old', { type: 'raster', tileSize: 256, tiles: [`https://data.geopf.fr/wmts?${query}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`], minzoom: old.zooms![0], maxzoom: old.zooms![1], bounds: old.bounds!, attribution: old.credit ?? '© IGN' });
  map.addLayer({ id: 'old', type: 'raster', source: 'old', paint: { 'raster-brightness-max': 0.92, 'raster-fade-duration': 150 } }, 'way-edge');
}
/** The finer ground covers the outline once it is really there: without network the outline stays. */
export function coverOutline(map: Map, covered: boolean) {
  if (map.getLayer('today.base')) map.setLayoutProperty('today.base', 'visibility', covered ? 'visible' : 'none');
}

export function drawLine(map: Map, id: 'way' | 'done', points: Array<[number, number]>) {
  map.getSource<GeoJSONSource>(id)?.setData(points.length < 2 ? nothing : { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } });
}
