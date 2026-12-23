import { blankStep, formatStay, fullName, inTime, papers, removeJourney, shortPlace, standAt, writeSteps, type Journey, type Step } from '@hestia/model';
import { ChevronLeft, ClipboardCopy, ClipboardPaste, Crosshair, Ellipsis, FileText, FolderInput, Plus, Trash2, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { mainButton, quietButton } from '../components/Dialog';
import { Face } from '../components/Face';
import { DateField, Prose, TextField } from '../components/Fields';
import { Menu, MenuItem } from '../components/Menu';
import { pickFiles } from '../data/files';
import { readTrack, TRACK_FILES } from '../data/tracks';
import { commit, openMap, openPage, patch, patchUi, say, useStore } from '../state/store';
import { Unsure } from './FamilyPanel';
import { isStep, type Leg, type useJourney } from './MapView';
import { AskOnline, Panel, smallButton } from './Panel';
import { PasteSteps } from './PasteSteps';
import { lookAt, mapUi, useMapUi } from './ui';

export function JourneyPanel({ followed }: { followed: ReturnType<typeof useJourney> }) {
  const { journey, life, person, legs, stops, where } = followed;
  const { kin, readonly, pasting } = useStore();
  const day = useMapUi((s) => s.day);
  const locked = readonly || !journey;
  const ordered = useMemo(() => inTime(legs), [legs]);
  const now = standAt(stops, day);
  const reached = new Set(now ? stops.slice(0, now.stop + 1).map((s) => s.step.id) : []);
  const current = now ? stops[now.stop]!.step.id : null;
  const places = useMemo(() => [...new Set([...kin.journeys.flatMap((j) => j.steps.map((s) => s.place)), ...kin.people.flatMap((p) => [p.birth.place, p.death.place])])].filter(Boolean).sort(), [kin]);
  const unsure = [...new Map(legs.flatMap((l) => (isStep(l) && l.at ? [] : (kin.place(l.place) ?? []))).filter((p) => p.unsure).map((p) => [p.id, p])).values()];
  const [fresh, setFresh] = useState<string | null>(null);
  if (!person) return null;
  const docs = journey ? papers(kin, journey.id) : 0;

  const addStep = () => {
    const step = blankStep();
    setFresh(step.id);
    patch<Journey>(journey!.id, { steps: [...journey!.steps, step] });
  };
  const importTrack = async () => {
    const [file] = await pickFiles(TRACK_FILES, false);
    if (!file) return;
    const steps = await readTrack(file).catch(() => []);
    if (steps.length === 0) return say('Aucune étape n’a été trouvée dans ce fichier.');
    addSteps(journey!.id, steps);
  };

  return (
    <Panel label={journey ? 'Parcours' : 'Sa vie sur la carte'} open={`${ordered.length} étape${ordered.length > 1 ? 's' : ''}`}>
      <header>
        <button type="button" onClick={() => openMap()} className="-ml-1 mb-2.5 flex items-center gap-1 text-[13.5px] text-ink-muted hover:text-ink">
          <ChevronLeft size={16} /> La famille sur la carte
        </button>
        <div className="flex items-center gap-3">
          <button type="button" aria-label={`Fiche de ${fullName(person)}`} onClick={() => openPage(person.id)} className="shrink-0">
            <Face person={person} size={50} />
          </button>
          <div className="min-w-0 flex-1">
            {journey ? <TextField label="Nom du parcours" value={journey.title} onSave={(title) => patch<Journey>(journey.id, { title })} placeholder="Nom du parcours" readOnly={locked} list={['Grande Guerre', 'Seconde Guerre mondiale', 'Service militaire', 'Traversée', 'Tour de France']} className="font-display -ml-2.5 !py-0 text-[21px] leading-tight font-bold" /> : <h2 className="font-display text-[21px] leading-tight font-bold">Sa vie</h2>}
            <p className="truncate text-ink-muted">{fullName(person)}</p>
          </div>
          {!locked && (
            <Menu label="Actions du parcours" align="right" width={250} buttonClass="grid size-9 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ink/[0.08] hover:text-ink max-sm:mr-9" button={<Ellipsis size={18} />}>
              {(close) => {
                const go = (f: () => unknown) => () => {
                  close();
                  void f();
                };
                return (
                  <>
                    <MenuItem icon={<FolderInput size={16} />} onClick={go(importTrack)}>Importer un fichier</MenuItem>
                    <MenuItem
                      icon={<ClipboardCopy size={16} />}
                      disabled={ordered.length === 0}
                      onClick={go(() =>
                        navigator.clipboard.writeText(writeSteps(ordered as Step[])).then(
                          () => say('Liste copiée.'),
                          () => say('Le navigateur n’a pas donné accès au presse-papiers.'),
                        ),
                      )}
                    >
                      Copier la liste
                    </MenuItem>
                    <MenuItem
                      danger
                      icon={<Trash2 size={16} />}
                      onClick={go(() => {
                        commit((d) => removeJourney(d, journey.id));
                        openMap();
                        say('Parcours supprimé.', { undo: true });
                      })}
                    >
                      Supprimer le parcours
                    </MenuItem>
                  </>
                );
              }}
            </Menu>
          )}
        </div>
        {journey && (
          <div className="mt-3 flex flex-wrap gap-1">
            {!locked && ordered.length > 0 && (
              <>
                <button type="button" onClick={addStep} className={smallButton}>
                  <Plus size={14} /> Étape
                </button>
                <button type="button" onClick={() => patchUi({ pasting: '' })} className={smallButton}>
                  <ClipboardPaste size={14} /> Coller une liste
                </button>
              </>
            )}
            {(docs > 0 || !locked) && (
              <button type="button" onClick={() => openPage(journey.id)} className={smallButton}>
                <FileText size={14} /> Documents{docs > 0 && ` (${docs})`}
              </button>
            )}
          </div>
        )}
        {life && !readonly && (
          <button type="button" onClick={() => openPage(life)} className={`${smallButton} mt-2 -ml-2`}>
            <UserRound size={14} /> Ces étapes viennent de sa fiche
          </button>
        )}
      </header>

      <AskOnline />
      {unsure.length > 0 && !readonly && (
        <section aria-label="À vérifier">
          <p className="mb-1 text-[13px] text-warning">Plusieurs lieux portent ce nom, ou il s’écrit un peu autrement :</p>
          {unsure.map((p) => (
            <Unsure key={p.id} place={p} />
          ))}
        </section>
      )}

      {ordered.length === 0 ? (
        locked ? <p className="text-ink-muted">Aucun lieu n’est renseigné.</p> : <Start onAdd={addStep} onImport={() => void importTrack()} />
      ) : (
        <ol className="flex flex-col" aria-label="Étapes">
          {ordered.map((leg, i) => (
            <Row
              key={leg.id}
              leg={leg}
              number={i + 1}
              last={i === ordered.length - 1}
              state={leg.id === current ? 'here' : reached.has(leg.id) ? 'past' : 'ahead'}
              placed={where(leg) !== null}
              locked={locked}
              fresh={leg.id === fresh}
              places={places}
              onGo={() => {
                const stop = stops.find((s) => s.step.id === leg.id);
                if (!stop) return;
                mapUi({ day: stop.arrive, playing: false });
                lookAt(stop.at);
              }}
              onChange={(change) => patch<Journey>(journey!.id, { steps: journey!.steps.map((s) => (s.id === leg.id ? { ...s, ...change } : s)) })}
              onDrop={() => {
                patch<Journey>(journey!.id, { steps: journey!.steps.filter((s) => s.id !== leg.id) });
                say('Étape supprimée.', { undo: true });
              }}
              onPlace={() => patchUi({ placing: { name: leg.place, journey: journey?.id, step: leg.id } })}
            />
          ))}
        </ol>
      )}
      {pasting !== null && journey && !readonly && <PasteSteps journey={journey.id} start={pasting} />}
    </Panel>
  );
}

export function addSteps(journey: string, steps: Step[]) {
  commit((d) => {
    const j = d.get(journey) as Journey;
    d.put({ ...j, steps: [...j.steps, ...steps] });
  });
  // The whole way comes into view.
  patchUi({ frame: useStore.getState().frame + 1 });
  say(`${steps.length} étape${steps.length > 1 ? 's' : ''} ajoutée${steps.length > 1 ? 's' : ''}.`, { undo: true });
}

interface RowProps {
  leg: Leg;
  number: number;
  last: boolean;
  state: 'here' | 'past' | 'ahead';
  placed: boolean;
  locked: boolean;
  fresh: boolean;
  places: string[];
  onGo(): void;
  onChange(change: Partial<Step>): void;
  onDrop(): void;
  onPlace(): void;
}
function Row({ leg, number, last, state, placed, locked, fresh, places, onGo, onChange, onDrop, onPlace }: RowProps) {
  const text = isStep(leg) ? leg.text : leg.label;
  const [row, setRow] = useState<HTMLLIElement | null>(null);
  const playing = useMapUi((s) => s.playing);
  useEffect(() => {
    if (state === 'here' && playing) row?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [state, playing, row]);
  return (
    <li ref={setRow} aria-current={state === 'here' ? 'step' : undefined} className="group relative flex gap-2.5 pb-3">
      {!last && <span aria-hidden className={`absolute top-7 bottom-0 left-[13px] border-l-2 ${state === 'past' ? 'border-solid border-amber' : 'border-dotted border-ink-faint'}`} />}
      <button type="button" aria-label={`Aller à l’étape ${number}`} disabled={!placed} onClick={onGo} className={`relative z-[1] grid size-7 shrink-0 place-items-center rounded-full text-[12.5px] font-semibold ${state === 'here' ? 'btn-amber' : state === 'past' ? 'bg-[#5a3c17] text-wax' : 'bg-[#3a2a1c] text-ink-muted'}`}>
        {number}
      </button>
      <div className={`min-w-0 flex-1 rounded-xl ${state === 'here' ? 'bg-surface-2' : ''}`}>
        {locked ? (
          <button type="button" disabled={!placed} onClick={onGo} className="block w-full px-2.5 py-1 text-left">
            <span className="block text-[13px] text-ink-muted">{formatStay(leg.date) || 'Date inconnue'}</span>
            <span className="block font-semibold">{shortPlace(leg.place) || 'Lieu inconnu'}</span>
            {text && <span className="block text-[13.5px] leading-relaxed whitespace-pre-line text-ink-muted">{text}</span>}
          </button>
        ) : (
          <>
            <DateField label={`Date de l’étape ${number}`} stay value={leg.date} onSave={(date) => onChange({ date })} placeholder="Date, ou du 3 au 12 mai 1915" className="!py-0.5 text-[13px] text-ink-muted" />
            <TextField label={`Lieu de l’étape ${number}`} value={leg.place} autoFocus={fresh} onSave={(place) => onChange({ place })} placeholder="Lieu" list={places} className="!py-0.5 pr-8 font-semibold" />
{(text || state === 'here') && <Prose label={`Note de l’étape ${number}`} value={text} onSave={(t) => onChange({ text: t })} placeholder="Ajouter une note" className="!py-0.5 text-[13.5px] text-ink-muted" />}
          </>
        )}
        {!placed && !locked && (
          <button type="button" onClick={onPlace} className={`${smallButton} !text-warning`}>
            <Crosshair size={13} /> Placer sur la carte
          </button>
        )}
      </div>
      {!locked && (
        <div className="absolute top-0 right-0">
          <Menu label={`Actions de l’étape ${number}`} align="right" width={230} buttonClass="grid size-7 place-items-center rounded-lg text-ink-faint hover:text-ink" button={<Ellipsis size={15} />}>
            {(close) => (
              <>
                <MenuItem
                  icon={<Crosshair size={16} />}
                  onClick={() => {
                    close();
                    onPlace();
                  }}
                >
                  {placed ? 'Déplacer sur la carte' : 'Placer sur la carte'}
                </MenuItem>
                <MenuItem
                  danger
                  icon={<Trash2 size={16} />}
                  onClick={() => {
                    close();
                    onDrop();
                  }}
                >
                  Supprimer l’étape
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      )}
    </li>
  );
}

/** Before the first step: how to put some in, and where people find them. */
function Start({ onAdd, onImport }: { onAdd(): void; onImport(): void }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => patchUi({ pasting: '' })} className={mainButton}>
          <ClipboardPaste size={16} /> Coller une liste de dates et de lieux
        </button>
        <div className="flex gap-2">
          <button type="button" onClick={onAdd} className={`${quietButton} flex-1`}>
            <Plus size={16} /> Une étape
          </button>
          <button type="button" onClick={onImport} title="Liste, tableur, ou carte : CSV, GPX, KML, GeoJSON" className={`${quietButton} flex-1`}>
            <FolderInput size={16} /> Un fichier
          </button>
        </div>
      </div>
      <section>
        <h3 className="font-display mb-1.5 text-[17px] font-semibold">Où trouver les étapes d’un soldat</h3>
        <ul className="flex list-disc flex-col gap-1.5 pl-4 leading-relaxed text-ink-muted">
          <li>Sa fiche matricule, aux archives du département où il a été recensé : ses régiments, avec les dates.</li>
          <li>
            Le journal de chaque régiment, jour par jour, sur{' '}
            <a href="https://www.memoiredeshommes.defense.gouv.fr/" target="_blank" rel="noreferrer" className="text-ink underline decoration-line-strong underline-offset-3">
              Mémoire des Hommes
            </a>
            .
          </li>
          <li>
            Des listes déjà faites par régiment, sur{' '}
            <a href="https://fr.geneawiki.com/wiki/R%C3%A9giments_d%27Infanterie_Fran%C3%A7ais_-_Guerre_1914-1918" target="_blank" rel="noreferrer" className="text-ink underline decoration-line-strong underline-offset-3">
              Geneawiki
            </a>
            , à copier et coller ici.
          </li>
        </ul>
      </section>
    </>
  );
}
