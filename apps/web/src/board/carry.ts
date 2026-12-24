import { branch, fullName, shiftTo, type Id, type Layout, type Point } from '@hestia/model';
import type { useReactFlow } from '@xyflow/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { canArrange, putCards, say, useStore } from '../state/store';

/**
 * Moving someone's card. With a mouse it is dragged; under a finger, a drag
 * moves the board as everywhere else, and a long press picks the card up.
 * React Flow's own dragging cannot tell the two apart, hence this.
 */
export interface Held {
  id: Id;
  shift: Point | null;
}
const HOLD = 350;
const EDGE = 48;

interface Grip {
  id: Id;
  touch: boolean;
  /** Where the pointer went down, then where it is. */
  start: Point;
  now: Point;
  /** From the corner of the card to the pointer, on the board. */
  grab: Point;
  moving: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

export function useCarry(wrapper: RefObject<HTMLDivElement | null>, flow: Pick<ReturnType<typeof useReactFlow>, 'screenToFlowPosition' | 'getViewport' | 'setViewport'>, layouts: RefObject<{ auto: Layout; target: Layout }>): Held | null {
  const [held, setHeld] = useState<Held | null>(null);
  const tools = useRef(flow);
  tools.current = flow;

  useEffect(() => {
    const box = wrapper.current!;
    let grip: Grip | null = null;
    let shift: Point | null = null;
    let frame = 0;
    /** The click that ends a move must not open the page. */
    let quiet = false;

    const follow = () => {
      if (!grip?.moving) return;
      const at = tools.current.screenToFlowPosition(grip.now);
      const { auto, target } = layouts.current!;
      if (!auto.people.has(grip.id)) return drop();
      shift = shiftTo(auto, target.people, grip.id, { x: at.x - grip.grab.x, y: at.y - grip.grab.y });
      setHeld({ id: grip.id, shift });
    };
    /** Near an edge, the board comes along. */
    const slide = () => {
      if (!grip?.moving) return;
      const r = box.getBoundingClientRect();
      const push = (at: number, from: number, to: number) => (at < from + EDGE ? 1 : at > to - EDGE ? -1 : 0) * 9;
      const [dx, dy] = [push(grip.now.x, r.left, r.right), push(grip.now.y, r.top, r.bottom)];
      if (dx || dy) {
        const v = tools.current.getViewport();
        void tools.current.setViewport({ ...v, x: v.x + dx, y: v.y + dy });
        follow();
      }
      frame = requestAnimationFrame(slide);
    };
    const drop = () => {
      clearTimeout(grip?.timer);
      cancelAnimationFrame(frame);
      grip = null;
      setHeld(null);
    };
    const lift = () => {
      if (!grip) return;
      if (useStore.getState().focus !== 'all') {
        // A part of the tree has its own arrangement, that says nothing about the whole.
        say('Les cartes se déplacent quand tout l’arbre est affiché.');
        return drop();
      }
      const at = tools.current.screenToFlowPosition(grip.start);
      const p = layouts.current!.target.people.get(grip.id);
      if (!p) return drop();
      grip.grab = { x: at.x - p.x, y: at.y - p.y };
      grip.moving = true;
      if (grip.touch) navigator.vibrate?.(12);
      follow();
      frame = requestAnimationFrame(slide);
    };

    const onDown = (e: PointerEvent) => {
      quiet = false;
      // A second finger: the board is being zoomed.
      if (grip) return grip.moving ? undefined : drop();
      const on = e.target as HTMLElement;
      const id = on.closest<HTMLElement>('[data-person]')?.dataset.person;
      if (!id || !e.isPrimary || e.button !== 0 || on.closest('.nodrag') || !canArrange()) return;
      const at = { x: e.clientX, y: e.clientY };
      grip = { id, touch: e.pointerType !== 'mouse', start: at, now: at, grab: at, moving: false, timer: undefined };
      if (grip.touch) grip.timer = setTimeout(lift, HOLD);
    };
    const onMove = (e: PointerEvent) => {
      if (!grip || !e.isPrimary) return;
      grip.now = { x: e.clientX, y: e.clientY };
      if (grip.moving) return follow();
      const far = Math.hypot(e.clientX - grip.start.x, e.clientY - grip.start.y);
      if (grip.touch ? far > 9 : far > 4) {
        if (grip.touch) drop();
        else lift();
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!grip || !e.isPrimary) return;
      const { id, moving } = grip;
      drop();
      if (!moving) return;
      quiet = true;
      put(id, shift);
    };
    const onCancel = () => drop();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !grip?.moving) return;
      e.stopPropagation();
      drop();
      quiet = true;
    };
    // What React Flow must not take for a move of the board.
    const onMouseDown = (e: MouseEvent) => grip && !grip.touch && e.stopPropagation();
    const onTouchMove = (e: TouchEvent) => {
      if (!grip?.moving) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onClick = (e: MouseEvent) => {
      if (!quiet) return;
      quiet = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onMenu = (e: Event) => grip?.touch && e.preventDefault();

    box.addEventListener('pointerdown', onDown, true);
    box.addEventListener('mousedown', onMouseDown, true);
    box.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    box.addEventListener('click', onClick, true);
    box.addEventListener('contextmenu', onMenu, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    return () => {
      drop();
      box.removeEventListener('pointerdown', onDown, true);
      box.removeEventListener('mousedown', onMouseDown, true);
      box.removeEventListener('touchmove', onTouchMove, true);
      box.removeEventListener('click', onClick, true);
      box.removeEventListener('contextmenu', onMenu, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [wrapper, layouts]);
  return held;
}

/** Writes where the card was put, and offers to bring along those who hang from it. */
function put(id: Id, shift: Point | null) {
  const { kin } = useStore.getState();
  const person = kin.person(id);
  if (!person) return;
  const by = { x: (shift?.x ?? 0) - (person.shift?.x ?? 0), y: (shift?.y ?? 0) - (person.shift?.y ?? 0) };
  if (by.x === 0 && by.y === 0) return;
  const step = `move.${id}.${Date.now()}`;
  putCards(new Map([[id, shift]]), step);
  const others = [...branch(kin, id)].filter((p) => p !== id);
  const name = person.given || fullName(person);
  const undoable = { undo: true };
  if (others.length === 0) return say(`${name} : carte déplacée.`, undoable);
  say(`${name} : carte déplacée.`, {
    ...undoable,
    action: {
      label: 'Emmener sa branche',
      run: () => {
        const now = useStore.getState().kin;
        putCards(
          new Map(
            others.flatMap((o) => {
              const p = now.person(o);
              const to = p && { x: (p.shift?.x ?? 0) + by.x, y: (p.shift?.y ?? 0) + by.y };
              return to ? [[o, to.x === 0 && to.y === 0 ? null : to] as const] : [];
            }),
          ),
          step,
        );
        say(`${name} et sa branche : ${others.length + 1} cartes déplacées.`, undoable);
      },
    },
  });
}
