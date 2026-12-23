import { formatWhen, fullName, placeId, whenKey, type EventKind, type Happening, type Place } from '@hestia/model';
import { Check, Crosshair, MapPin, RotateCw } from 'lucide-react';
import { Face } from '../components/Face';
import { lookUp, useAtlas } from '../data/atlas';
import { openMap, openPage, patch, patchUi, useStore } from '../state/store';
import { AskOnline, Heading, Panel, smallButton } from './Panel';
import { lookAt, mapUi, useMapUi } from './ui';

const KINDS: ReadonlyArray<readonly [EventKind, string]> = [['birth', 'Naissances'], ['union', 'Mariages'], ['death', 'Décès'], ['fact', 'Autres']];

export function FamilyPanel({ events, seen, names }: { events: Happening[]; seen: Happening[]; names: string[] }) {
  const { kin, readonly, focus, here } = useStore();
  const { hidden, picked } = useMapUi();
  const { left, cut, online } = useAtlas();
  const lost = names.filter((n) => !kin.place(n));
  const unsure = names.flatMap((n) => kin.place(n) ?? []).filter((p) => p.unsure);
  const who = focus === 'all' ? undefined : kin.person(here);
  const chosen = picked.flatMap((id) => {
    const list = seen.filter((e) => placeId(e.place) === id).sort((a, b) => (whenKey(a.date) < whenKey(b.date) ? -1 : 1));
    return list.length ? [{ id, name: list[0]!.place, list }] : [];
  });

  return (
    <Panel label="La famille sur la carte" open={chosen.length ? 'Ce lieu' : 'Lieux et parcours'}>
      <header className="max-sm:pr-10">
        <h2 className="font-display text-[23px] leading-tight font-bold">{who ? `Autour de ${who.given || fullName(who)}` : 'La famille sur la carte'}</h2>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {KINDS.map(([kind, label]) => {
            const n = events.filter((e) => e.kind === kind).length;
            const on = !hidden.has(kind);
            return (
              n > 0 && (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const next = new Set(hidden);
                    if (on) next.add(kind);
                    else next.delete(kind);
                    mapUi({ hidden: next });
                  }}
                  className={`flex h-8 items-center gap-2 rounded-full border px-3 text-[13px] font-medium transition-opacity ${on ? 'border-line-strong' : 'border-line opacity-45'}`}
                >
                  <span className={`pin-${kind} size-2.5 rounded-full`} style={{ background: 'var(--pin)' }} /> {label} <span className="text-ink-faint">{n}</span>
                </button>
              )
            );
          })}
        </div>
      </header>

      <AskOnline />

      {chosen.map((c) => (
        <PlaceEvents key={c.id} {...c} />
      ))}

      <section>
        <Heading>Parcours</Heading>
        {kin.journeys.length === 0 ? (
          <p className="leading-relaxed text-ink-muted">Une guerre, une traversée, un tour de France : ajoutez un parcours depuis la fiche de la personne, et suivez-la ici jour après jour.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {kin.journeys.map((j) => {
              const p = kin.person(j.person)!;
              return (
                <button key={j.id} type="button" onClick={() => openMap(j.id)} className="-mx-1.5 flex items-center gap-3 rounded-xl p-1.5 pr-3 text-left hover:bg-surface-2">
                  <Face person={p} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{j.title || 'Parcours'}</span>
                    <span className="block truncate text-[13px] text-ink-muted">{fullName(p)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {unsure.length > 0 && !readonly && (
        <section>
          <Heading>À vérifier</Heading>
          <p className="mb-2 text-ink-muted">Plusieurs lieux portent ce nom, ou il s’écrit un peu autrement.</p>
          {unsure.map((p) => (
            <Unsure key={p.id} place={p} />
          ))}
        </section>
      )}

      {lost.length > 0 && (
        <section>
          <Heading
            action={
              online && !readonly && left === 0 && (
                <button type="button" onClick={() => lookUp(lost, true)} className={smallButton}>
                  <RotateCw size={13} /> Chercher à nouveau
                </button>
              )
            }
          >
            À placer
          </Heading>
          {left > 0 ? (
            <p role="status" className="text-ink-muted">
              Recherche des lieux, encore {left}…
            </p>
          ) : (
            <>
              <p className="mb-2 text-ink-muted">{cut ? 'La recherche n’a pas abouti : vérifiez la connexion.' : online ? 'Introuvables sous ce nom.' : 'Leur position n’est pas connue.'}</p>
              {lost.map((name) => (
                <div key={placeId(name)} className="flex items-center gap-2 border-t border-line py-1.5">
                  <MapPin size={15} className="shrink-0 text-ink-faint" />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {!readonly && (
                    <button type="button" aria-label={`Placer ${name}`} onClick={() => patchUi({ placing: { name } })} className={smallButton}>
                      Placer
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
        </section>
      )}
    </Panel>
  );
}

export function Unsure({ place: p }: { place: Place }) {
  return (
    <div className="flex items-center gap-1 border-t border-line py-1.5">
      <button type="button" onClick={() => lookAt(p)} className="min-w-0 flex-1 truncate text-left font-medium hover:underline">
        {p.name}
      </button>
      <button type="button" aria-label={`${p.name} est au bon endroit`} onClick={() => patch<Place>(p.id, { unsure: false })} className={smallButton}>
        <Check size={14} /> C’est là
      </button>
      <button type="button" aria-label={`Déplacer ${p.name}`} onClick={() => patchUi({ placing: { name: p.name } })} className={smallButton}>
        Déplacer
      </button>
    </div>
  );
}

function PlaceEvents({ name, list }: { name: string; list: Happening[] }) {
  const { kin, readonly } = useStore();
  return (
    <section aria-label={name}>
      <Heading
        action={
          !readonly && (
            <button type="button" onClick={() => patchUi({ placing: { name } })} className={smallButton}>
              <Crosshair size={13} /> Déplacer
            </button>
          )
        }
      >
        {name}
      </Heading>
      <div className="flex flex-col gap-0.5">
        {list.map((e) => {
          const people = e.people.flatMap((id) => kin.person(id) ?? []);
          return (
            <button key={e.id} type="button" onClick={() => openPage(e.page)} className="-mx-1.5 flex items-center gap-3 rounded-xl p-1.5 pr-3 text-left hover:bg-surface-2">
              <span className="flex shrink-0 -space-x-2.5">{people.map((p) => <Face key={p.id} person={p} size={34} />)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{people.map((p) => (people.length > 1 ? p.given || p.surname : fullName(p))).join(' et ')}</span>
                <span className="block truncate text-[13px] text-ink-muted">
                  {e.label}
                  {e.date && `, ${formatWhen(e.date)}`}
                </span>
              </span>
              <span className={`pin-${e.kind} size-2.5 shrink-0 rounded-full`} style={{ background: 'var(--pin)' }} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
