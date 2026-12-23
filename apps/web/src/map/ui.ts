import type { EventKind } from '@hestia/model';
import { create } from 'zustand';

/** What the map is showing right now. Not kept: it starts afresh each time. */
interface MapUi {
  /** The day reached in the journey. */
  day: number;
  playing: boolean;
  /** Family map: events up to this year; null = all of them. */
  year: number | null;
  hidden: ReadonlySet<EventKind>;
  /** Places (ids) whose events are listed. */
  picked: readonly string[];
  /** On a phone, the panel is a sheet that opens. */
  sheet: boolean;
  /** Bumped to bring a point into view. */
  look: { lat: number; lon: number; n: number } | null;
}
export const useMapUi = create<MapUi>(() => ({ day: 0, playing: false, year: null, hidden: new Set(), picked: [], sheet: false, look: null }));
export const mapUi = (change: Partial<MapUi>) => useMapUi.setState(change);
export const lookAt = (at: { lat: number; lon: number }) => mapUi({ look: { lat: at.lat, lon: at.lon, n: Date.now() } });
export const isPhone = () => window.innerWidth < 640;
