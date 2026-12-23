import { dayText, filmDay, filmShare, formatStay, formatWhen, shortPlace, standAt, type Happening, type Stop } from '@hestia/model';
import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { Leg } from './MapView';
import { mapUi, useMapUi } from './ui';

const bar = 'glass-strong fixed z-10 flex items-center gap-3 rounded-[24px] p-2.5 pr-5 sm:bottom-9 sm:right-4 sm:left-[416px] max-sm:inset-x-2.5 max-sm:bottom-3';

/** Moves through a journey, by hand or like a film. */
export function JourneyBar({ stops }: { stops: Array<Stop<Leg>> }) {
  const { day, playing } = useMapUi();
  const first = stops[0]?.arrive ?? 0;
  const last = Math.max(stops.at(-1)?.arrive ?? 0, first);
  const live = useRef(stops);
  live.current = stops;
  // A journey opens at its first day: the way ahead is still dotted. It stays
  // there while its places are being found, until someone moves in time.
  const start = useRef<number | null>(null);
  useEffect(() => {
    if (stops.length === 0) {
      start.current = null;
      return;
    }
    const now = useMapUi.getState().day;
    if (start.current === null || now === start.current) mapUi({ day: first });
    else if (now < first || now > last) mapUi({ day: Math.min(last, Math.max(first, now)) });
    start.current = first;
  }, [first, last, stops.length]);
  useEffect(() => {
    mapUi({ playing: false });
    return () => mapUi({ playing: false });
  }, []);

  useEffect(() => {
    if (!playing) return;
    let share = filmShare(live.current, useMapUi.getState().day);
    if (share >= 1) share = 0;
    let before = performance.now();
    let frame = 0;
    const tick = (t: number) => {
      const legs = Math.max(1, live.current.length - 1);
      const length = Math.min(90_000, Math.max(5000, legs * 1500));
      share = Math.min(1, share + Math.min(100, Math.max(0, t - before)) / length);
      before = t;
      mapUi({ day: filmDay(live.current, share), ...(share >= 1 ? { playing: false } : {}) });
      if (share < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  if (stops.length === 0) return null;
  const now = standAt(stops, day)!;
  const here = stops[now.stop]!;
  const next = stops[now.stop + 1];
  const dated = stops.some((s) => s.step.date);
  const guessed = here.guessed || (now.part > 0 && next!.guessed);
  // A day that was only worked out to draw the way is not told as a date.
  const label = !dated ? `Étape ${now.stop + 1} sur ${stops.length}` : guessed ? 'Date inconnue' : day <= here.leave + 0.5 ? formatStay(here.step.date) : formatWhen(dayText(day));
  const place = now.part > 0.02 && next ? `vers ${shortPlace(next.step.place) || 'l’étape suivante'}` : shortPlace(here.step.place);
  return (
    <div role="group" aria-label="Barre du temps" className={bar}>
      <PlayButton playing={playing} disabled={stops.length < 2} onClick={() => mapUi({ playing: !playing })} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline gap-2.5 truncate">
          <b data-testid="day" className="font-display text-[17px] font-semibold whitespace-nowrap">{label}</b>
          <span data-testid="whereabouts" className="truncate text-ink-muted">{place}</span>
        </p>
        <Slider label="Date" min={first} max={Math.max(last, first + 0.001)} step="any" value={day} text={`${label}, ${place}`} marks={stops.map((s) => s.arrive)} onChange={(v) => mapUi({ day: v, playing: false })} />
      </div>
    </div>
  );
}

/** Lets the family's places appear year after year. */
export function YearBar({ events }: { events: Happening[] }) {
  const { year, playing } = useMapUi();
  const years = useMemo(() => events.flatMap((e) => Number(e.date.match(/\d{4}/)?.[0]) || []).sort((a, b) => a - b), [events]);
  const [first, last] = [years[0] ?? 0, years.at(-1) ?? 0];
  useEffect(() => () => mapUi({ playing: false, year: null }), []);
  useEffect(() => {
    if (!playing) return;
    const from = useMapUi.getState().year;
    let at = from === null || from >= last ? first : from;
    mapUi({ year: at });
    const every = Math.max(60, Math.min(260, 14_000 / Math.max(1, last - first)));
    const t = setInterval(() => {
      at++;
      if (at >= last) mapUi({ year: null, playing: false });
      else mapUi({ year: at });
    }, every);
    return () => clearInterval(t);
  }, [playing, first, last]);
  if (last <= first) return null;
  return (
    <div role="group" aria-label="Barre des années" className={bar}>
      <PlayButton playing={playing} onClick={() => mapUi({ playing: !playing })} />
      <div className="min-w-0 flex-1">
        <p className="truncate">
          <b className="font-display text-[17px] font-semibold">{year === null ? `De ${first} à ${last}` : `Jusqu’en ${year}`}</b>
        </p>
        <Slider label="Année" min={first} max={last} step={1} value={year ?? last} text={year === null ? 'Toutes les années' : String(year)} marks={[]} onChange={(v) => mapUi({ year: v >= last ? null : v, playing: false })} />
      </div>
    </div>
  );
}

function PlayButton({ playing, disabled, onClick }: { playing: boolean; disabled?: boolean; onClick(): void }) {
  return (
    <button type="button" aria-label={playing ? 'Pause' : 'Lecture'} title={playing ? 'Pause' : 'Lecture'} disabled={disabled} onClick={onClick} className="btn-amber grid size-13 shrink-0 place-items-center rounded-full disabled:opacity-40">
      {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="translate-x-px" />}
    </button>
  );
}

function Slider({ label, min, max, step, value, text, marks, onChange }: { label: string; min: number; max: number; step: number | 'any'; value: number; text: string; marks: number[]; onChange(v: number): void }) {
  const share = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  return (
    <div className="time relative" style={{ '--at': share(Math.min(max, Math.max(min, value))) } as React.CSSProperties}>
      <span aria-hidden className="time-line" />
      {marks.map((m, i) => (
        <i key={i} aria-hidden className={m <= value + 1e-6 ? 'is-past' : ''} style={{ left: share(m) }} />
      ))}
      <input
        type="range"
        aria-label={label}
        aria-valuetext={text}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={(e) => {
          // From one step to the next, rather than day by day.
          const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
          if (!way || marks.length === 0) return;
          e.preventDefault();
          const to = way > 0 ? marks.find((m) => m > value + 1e-6) : marks.findLast((m) => m < value - 1e-6);
          if (to !== undefined) onChange(to);
        }}
      />
    </div>
  );
}
