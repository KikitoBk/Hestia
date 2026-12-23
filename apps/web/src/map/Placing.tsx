import type { Candidate, GeoPoint, Journey } from '@hestia/model';
import { Crosshair, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { placeAt, suggest, useAtlas } from '../data/atlas';
import { commit, patchUi, useStore } from '../state/store';
import { lookAt } from './ui';

/** Writes where the place being placed is. */
export function putHere(at: GeoPoint) {
  const { placing } = useStore.getState();
  if (!placing) return;
  patchUi({ placing: null });
  commit((d) => {
    const j = placing.journey ? (d.get(placing.journey) as Journey | undefined) : undefined;
    const step = j?.steps.find((s) => s.id === placing.step);
    // A step that was put on the map by itself stays so; otherwise it is the place that is known, for everyone.
    if (j && step && (step.at || !placing.name)) d.put({ ...j, steps: j.steps.map((s) => (s === step ? { ...s, at: { lat: at.lat, lon: at.lon } } : s)) });
    else if (placing.name) d.put(placeAt(placing.name, at));
  });
}

/** Says what the next touch will do, and offers the places of that name. */
export function PlacingBar() {
  const placing = useStore((s) => s.placing)!;
  const online = useAtlas((s) => s.online);
  const [found, setFound] = useState<Candidate[]>([]);
  useEffect(() => {
    if (!online || !placing.name) return;
    let on = true;
    void suggest(placing.name).then((f) => on && setFound(f));
    return () => {
      on = false;
    };
  }, [placing.name, online]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && patchUi({ placing: null });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div role="dialog" aria-label="Placer sur la carte" className="glass-strong animate-pop fixed bottom-5 left-1/2 z-30 w-[min(560px,calc(100vw-20px))] -translate-x-1/2 rounded-[22px] p-3 max-sm:bottom-3">
      <div className="flex items-center gap-3 pl-1.5">
        <Crosshair size={18} className="shrink-0 text-amber" />
        <p className="min-w-0 flex-1">
          Touchez la carte là où se trouve <b className="font-semibold">{placing.name || 'cette étape'}</b>
        </p>
        <button type="button" aria-label="Ne rien placer" onClick={() => patchUi({ placing: null })} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.08] hover:text-ink">
          <X size={17} />
        </button>
      </div>
      {found.length > 0 && (
        <div className="mt-2 flex max-h-[30vh] flex-wrap gap-1.5 overflow-y-auto">
          {found.map((c) => (
            <button
              key={`${c.lat},${c.lon}`}
              type="button"
              onClick={() => {
                putHere(c);
                lookAt(c);
              }}
              className="rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-left hover:bg-surface-3"
            >
              <span className="font-medium">{c.name}</span> <span className="text-ink-faint">{c.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
