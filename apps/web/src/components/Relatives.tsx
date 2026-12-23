import type { Id, Role } from '@hestia/model';
import { ArrowDown, ArrowUp, Eye, Heart, Network, TreePine, UsersRound } from 'lucide-react';
import { patchUi, setFocus, useStore } from '../state/store';
import { MenuGroup, MenuItem } from './Menu';

const ADD: ReadonlyArray<readonly [Role, string, React.ReactNode]> = [
  ['parent', 'Un parent', <ArrowUp size={16} key="p" />],
  ['partner', 'Un conjoint', <Heart size={16} key="c" />],
  ['child', 'Un enfant', <ArrowDown size={16} key="e" />],
  ['sibling', 'Un frère, une sœur', <UsersRound size={16} key="f" />],
];

export function AddItems({ from, close }: { from: Id; close(): void }) {
  return (
    <MenuGroup title="Ajouter">
      {ADD.map(([role, label, icon]) => (
        <MenuItem
          key={role}
          icon={icon}
          onClick={() => {
            close();
            patchUi({ adding: { role, from } });
          }}
        >
          {label}
        </MenuItem>
      ))}
    </MenuGroup>
  );
}

export function FocusItems({ on, close }: { on: Id; close(): void }) {
  const focus = useStore((s) => (s.here === on ? s.focus : 'all'));
  const go = (f: 'near' | 'up' | 'down') => () => {
    close();
    setFocus(f, on);
  };
  return (
    <MenuGroup title="N’afficher que">
      <MenuItem icon={<Eye size={16} />} checked={focus === 'near'} onClick={go('near')}>Ses proches</MenuItem>
      <MenuItem icon={<TreePine size={16} />} checked={focus === 'up'} onClick={go('up')}>Ses ancêtres</MenuItem>
      <MenuItem icon={<Network size={16} />} checked={focus === 'down'} onClick={go('down')}>Ses descendants</MenuItem>
    </MenuGroup>
  );
}
