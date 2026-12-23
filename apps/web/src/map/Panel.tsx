import { GROUNDS } from './ground';
import { Layers, List, Map as MapIcon, Wifi, WifiOff, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { mainButton } from '../components/Dialog';
import { Menu, MenuGroup, MenuItem } from '../components/Menu';
import { setAtlas, useAtlas } from '../data/atlas';
import { useStore } from '../state/store';
import { mapUi, useMapUi } from './ui';

/** Beside the map; on a phone, a sheet over its lower half. */
export function Panel({ label, open, children }: { label: string; open: string; children: ReactNode }) {
  const sheet = useMapUi((s) => s.sheet);
  const placing = useStore((s) => s.placing);
  return (
    <>
      <Grounds />
      {!placing && (
        <button type="button" onClick={() => mapUi({ sheet: true })} className="glass-strong fixed bottom-[104px] left-3 z-10 flex h-10 items-center gap-2 rounded-full px-4 font-semibold sm:hidden">
          <List size={16} /> {open}
        </button>
      )}
      <aside
        aria-label={label}
        data-testid="map-panel"
        className={`glass-strong fixed z-20 flex flex-col overflow-hidden rounded-[22px] sm:top-20 sm:bottom-9 sm:left-4 sm:w-[380px] max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:max-h-[72dvh] max-sm:rounded-b-none ${sheet && !placing ? '' : 'max-sm:hidden'} ${placing ? 'sm:opacity-60' : ''}`}
      >
        <button type="button" aria-label="Fermer la liste" onClick={() => mapUi({ sheet: false })} className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full bg-surface-3 text-ink-muted sm:hidden">
          <X size={17} />
        </button>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5 max-sm:p-4">{children}</div>
      </aside>
    </>
  );
}

/** Asked once: what leaves the device, and to whom. */
export function AskOnline() {
  const online = useAtlas((s) => s.online);
  if (online !== null) return null;
  return (
    <section aria-label="Cartes en ligne" className="rounded-[16px] bg-amber-soft p-4">
      <h3 className="font-display text-[17px] font-semibold">Afficher les cartes détaillées ?</h3>
      <p className="mt-1.5 leading-relaxed text-ink-muted">Le fond de carte et la recherche des lieux viennent de services gratuits (OpenFreeMap, IGN, Open-Meteo). Ils reçoivent les noms de lieux et la zone affichée, jamais les noms des personnes.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setAtlas({ online: true })} className={mainButton}>
          Afficher
        </button>
        <button type="button" onClick={() => setAtlas({ online: false })} className="h-10 rounded-xl px-3 font-medium text-ink-muted hover:text-ink">
          Rester hors ligne
        </button>
      </div>
    </section>
  );
}

function Grounds() {
  const { online, ground } = useAtlas();
  return (
    <div className="fixed top-20 right-4 z-10 max-sm:top-[68px] max-sm:right-2.5">
      <Menu label="Fond de carte" align="right" width={310} buttonClass="glass-strong grid size-11 place-items-center rounded-full text-ink-muted hover:text-ink" button={<Layers size={18} />}>
        {(close) => (
          <>
            <MenuGroup title="Fond de carte">
              {GROUNDS.map((g) => (
                <MenuItem
                  key={g.id}
                  icon={<MapIcon size={16} />}
                  checked={online === true && g.id === ground}
                  onClick={() => {
                    close();
                    setAtlas({ ground: g.id, online: true });
                  }}
                >
                  {g.label} <span className="font-normal text-ink-faint">{g.about}</span>
                </MenuItem>
              ))}
            </MenuGroup>
            <MenuItem
              icon={online ? <WifiOff size={16} /> : <Wifi size={16} />}
              onClick={() => {
                close();
                setAtlas({ online: !online });
              }}
            >
              {online ? 'Ne plus rien demander en ligne' : 'Afficher les cartes en ligne'}
            </MenuItem>
          </>
        )}
      </Menu>
    </div>
  );
}

export function Heading({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1.5 flex min-h-7 items-center justify-between gap-2">
      <h3 className="font-display text-[17px] font-semibold">{children}</h3>
      {action}
    </div>
  );
}
export const smallButton = 'flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-amber hover:bg-amber-soft disabled:opacity-40';
