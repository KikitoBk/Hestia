import {
  ancestors,
  between,
  CARD_H,
  CARD_W,
  descendants,
  layoutTree,
  moveItem,
  nearest,
  papers,
  placeItems,
  shown,
  withShifts,
  type Id,
  type Item,
  type Kin,
  type Layout,
  type Rect,
} from '@hestia/model';
import { ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, ViewportPortal } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { colourOf } from '../components/Together';
import { board, commit, openPage, patchUi, putOnBoard, say, useStore } from '../state/store';
import { addAnything, newNote } from './add';
import { useCarry, type Held } from './carry';
import { ItemCard, type ItemNode } from './ItemCard';
import { Links } from './Links';
import { PersonCard, type PersonNode } from './PersonCard';

type BoardNode = PersonNode | ItemNode;
const nodeTypes = { person: PersonCard, item: ItemCard };
const MOVE = 420;

const shift = (l: Layout, dx: number, dy: number): Layout => {
  const p = <T extends { x: number; y: number }>(o: T): T => ({ ...o, x: o.x + dx, y: o.y + dy });
  return {
    people: new Map([...l.people].map(([id, at]) => [id, p(at)])),
    unions: new Map(
      [...l.unions].map(([id, u]) => [id, { ...p(u), under: u.under === null ? null : u.under + dy, lanes: u.lanes.map((n) => ({ ...n, y: n.y + dy, from: p(n.from), pass: n.pass && p(n.pass) })) }]),
    ),
    bounds: p(l.bounds),
  };
};

/** The placement for these people. Whoever the board turns around stays where they were; the others make room. */
function usePlacement(kin: Kin, held: Held | null): { auto: Layout; target: Layout; drawn: Layout } {
  const focus = useStore((s) => s.focus);
  const here = useStore((s) => s.here);
  const tree = useStore((s) => s.tree?.id);
  const centre = focus === 'all' ? null : here;
  const last = useRef<{ layout: Layout; tree: string | undefined } | null>(null);
  // Notes and documents change the records too, but not where people stand.
  const shape = useMemo(() => {
    const parts: string[] = [];
    for (const p of kin.people) parts.push(p.id, p.sex, p.birth.date);
    for (const u of kin.unions) parts.push(u.id, u.partners.join(), u.start.date, kin.childrenOf(u.id).map((c) => c.child + c.nature).join());
    return parts.join('|');
  }, [kin]);
  const auto = useMemo(() => {
    let layout = layoutTree(kin, shown(kin, focus, centre));
    const before = last.current;
    if (before && before.tree === tree) {
      const anchor = here && before.layout.people.has(here) && layout.people.has(here) ? here : [...layout.people.keys()].find((id) => before.layout.people.has(id));
      if (anchor) {
        const [a, b] = [before.layout.people.get(anchor)!, layout.people.get(anchor)!];
        layout = shift(layout, a.x - b.x, a.y - b.y);
      }
    }
    last.current = { layout, tree };
    return layout;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `here` only says who stays put.
  }, [shape, focus, centre, tree]);
  // Cards moved by hand, in the whole tree only: a part of it is arranged for itself.
  const shifts = useMemo(() => kin.people.map((p) => (p.shift ? `${p.id}:${p.shift.x},${p.shift.y}` : '')).join(''), [kin]);
  const target = useMemo(
    () => (focus === 'all' ? withShifts(kin, auto, held) : auto),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rest of the records does not move anyone.
    [auto, shifts, held],
  );

  const [drawn, setDrawn] = useState(target);
  const from = useRef(target);
  const drawnTree = useRef(tree);
  useEffect(() => {
    const still = drawnTree.current !== tree || target.people.size > 500 || matchMedia('(prefers-reduced-motion: reduce)').matches;
    drawnTree.current = tree;
    if (still || held || from.current === target) {
      from.current = target;
      setDrawn(target);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / MOVE);
      const at = t === 1 ? target : between(origin, target, 1 - (1 - t) ** 3);
      from.current = at;
      setDrawn(at);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, tree]); // eslint-disable-line react-hooks/exhaustive-deps
  // While a move is under way, people who just left have no place any more.
  return { auto, target, drawn: useMemo(() => prune(drawn, kin), [drawn, kin]) };
}
const prune = (l: Layout, kin: Kin): Layout =>
  [...l.people.keys()].every((id) => kin.person(id)) && [...l.unions.keys()].every((id) => kin.union(id))
    ? l
    : { ...l, people: new Map([...l.people].filter(([id]) => kin.person(id))), unions: new Map([...l.unions].filter(([id]) => kin.union(id))) };

export function Board() {
  return (
    <ReactFlowProvider>
      <Surface />
    </ReactFlowProvider>
  );
}

function Surface() {
  const kin = useStore((s) => s.kin);
  const here = useStore((s) => s.here);
  const locked = useStore((s) => s.readonly);
  const together = useStore((s) => s.together);
  const writing = useStore((s) => s.writing);
  const frame = useStore((s) => s.frame);
  const seeking = useStore((s) => s.seek);
  const flow = useReactFlow<BoardNode>();
  const wrapper = useRef<HTMLDivElement>(null);
  const layouts = useRef<{ auto: Layout; target: Layout }>({ auto: board.layout, target: board.layout });
  const held = useCarry(wrapper, flow, layouts);
  const { auto, target, drawn } = usePlacement(kin, held);
  layouts.current = { auto, target };
  board.layout = target;
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<Id | null>(null);
  const [over, setOver] = useState<Id | null>(null);

  board.middle = () => {
    const r = wrapper.current!.getBoundingClientRect();
    return flow.screenToFlowPosition(pointer.current ?? { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };

  /** Ancestors and descendants of the person under the pointer, and the links between them. */
  const lineage = useMemo(() => {
    if (!hover || !kin.person(hover)) return null;
    const up = ancestors(kin, hover).add(hover);
    const down = descendants(kin, hover).add(hover);
    const links = new Set<Id>();
    for (const id of up) for (const l of kin.origins(id)) links.add(l.id).add(l.union);
    for (const id of down) for (const u of kin.unionsOf(id)) for (const l of kin.childrenOf(u.id)) links.add(l.id).add(u.id);
    return { people: new Set([...up, ...down]), links };
  }, [kin, hover]);

  const boxes = useMemo(() => placeItems(kin.loose, target), [kin, target]);
  const onResized = useCallback((id: Id, box: Rect) => {
    const item = useStore.getState().recs.get(id);
    if (item?.kind === 'item') putOnBoard(item, box);
  }, []);

  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNode>([]);
  useEffect(() => {
    setNodes((before) => {
      const old = new Map(before.map((n) => [n.id, n]));
      const people = [...drawn.people].flatMap(([id, at]): PersonNode[] => {
        const person = kin.person(id);
        if (!person) return [];
        const data = { held: held?.id === id, person, papers: papers(kin, id), here: id === here, kin: lineage?.people.has(id) ?? false, target: over === id, locked, from: together ? [...new Set((together.from.get(id) ?? []).map((o) => colourOf(together, o.tree)))].join(' ') : '' };
        // The same node when nothing about it changed: React Flow then leaves it alone.
        const now = old.get(id);
        if (now?.type === 'person' && now.position === at && Object.entries(data).every(([k, v]) => now.data[k as keyof typeof data] === v)) return [now];
        return [
          {
            id,
            type: 'person',
            position: at,
            width: CARD_W,
            height: CARD_H,
            draggable: false,
            selectable: false,
            zIndex: held?.id === id ? 10 : 1,
            data,
          },
        ];
      });
      const items = kin.loose.flatMap((item): ItemNode[] => {
        const box = boxes.get(item.id);
        if (!box) return [];
        const now = old.get(item.id);
        return [
          {
            id: item.id,
            type: 'item',
            position: now?.dragging ? now.position : { x: box.x, y: box.y },
            ...(now?.dragging ? { dragging: true } : {}),
            width: box.w,
            height: box.h,
            draggable: !locked && writing !== item.id,
            selectable: false,
            zIndex: 2,
            data: { item, locked, target: over === item.id, onResized },
          },
        ];
      });
      return [...people, ...items];
    });
  }, [drawn, kin, boxes, here, lineage, over, locked, writing, onResized, setNodes, held?.id, together]);

  // --- camera ---
  const area = useCallback(
    (extra: Iterable<Rect> = []) => {
      const all = [...[...target.people.values()].map((p) => ({ ...p, w: CARD_W, h: CARD_H })), ...extra];
      const x = Math.min(...all.map((r) => r.x));
      const y = Math.min(...all.map((r) => r.y));
      return { x, y, width: Math.max(...all.map((r) => r.x + r.w)) - x, height: Math.max(...all.map((r) => r.y + r.h)) - y, any: all.length > 0 };
    },
    [target],
  );
  const framed = useRef(-1);
  useEffect(() => {
    if (framed.current === frame) return;
    const { any, ...bounds } = area(boxes.values());
    if (!any) return;
    const first = framed.current === -1;
    framed.current = frame;
    const narrow = window.innerWidth < 768;
    const go = () => {
      const { width, height } = wrapper.current!.getBoundingClientRect();
      if (!width || !height) return void requestAnimationFrame(go);
      const fit = Math.min((width - (narrow ? 32 : 120)) / bounds.width, (height - (narrow ? 190 : 200)) / bounds.height, 1);
      const s = useStore.getState();
      // Too large to read at once: start readable, on the person it turns around or whoever is in the middle.
      const zoom = s.whole ? fit : Math.max(fit, narrow ? 0.45 : 0.4);
      const centre = target.people.get(s.here ?? '') ?? target.people.get(nearest(target, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }) ?? '');
      const c = zoom > fit && centre ? { x: centre.x + CARD_W / 2, y: centre.y + CARD_H / 2 } : { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      void flow.setCenter(c.x, c.y + (narrow ? 10 : 4) / zoom, { zoom, duration: first ? 0 : 500 });
    };
    go();
  }, [frame, area, boxes, flow, target]);

  const sought = useRef(0);
  useEffect(() => {
    if (sought.current === seeking) return;
    const at = here && target.people.get(here);
    if (!at) return;
    sought.current = seeking;
    const { x, y, zoom } = flow.getViewport();
    const box = wrapper.current!.getBoundingClientRect();
    const left = at.x * zoom + x;
    const top = at.y * zoom + y;
    const inside = left > 20 && top > 80 && left + CARD_W * zoom < box.width - 20 && top + CARD_H * zoom < box.height - 100;
    if (!inside || zoom < 0.4) void flow.setCenter(at.x + CARD_W / 2, at.y + CARD_H / 2, { zoom: Math.max(zoom, 0.7), duration: 500 });
  }, [seeking, here, target, flow]);

  // --- putting things down ---
  const personAt = (clientX: number, clientY: number): Id | null => {
    const at = flow.screenToFlowPosition({ x: clientX, y: clientY });
    for (const [id, p] of target.people) if (at.x >= p.x && at.x <= p.x + CARD_W && at.y >= p.y && at.y <= p.y + CARD_H) return id;
    return null;
  };
  /** Where something let go of here goes: a folder of the board, someone's page, or nowhere in particular. */
  const holderAt = (clientX: number, clientY: number, moving?: Id): Id | null => {
    const at = flow.screenToFlowPosition({ x: clientX, y: clientY });
    const folder = kin.loose.find((i) => {
      const b = i.type === 'folder' && i.id !== moving && boxes.get(i.id);
      return b && at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h;
    });
    return folder?.id ?? personAt(clientX, clientY);
  };
  const nameOf = (id: Id) => {
    const folder = kin.item(id);
    return folder ? `le dossier${folder.title ? ` « ${folder.title} »` : ''}` : `la fiche de ${kin.person(id)?.given || 'cette personne'}`;
  };
  const pointOf = (e: MouseEvent | TouchEvent | React.MouseEvent) => ('changedTouches' in e ? e.changedTouches[0]! : (e as MouseEvent));

  return (
    <div
      ref={wrapper}
      className="absolute inset-0"
      data-testid="board"
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse') pointer.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerLeave={() => (pointer.current = null)}
      onDoubleClick={(e) => {
        if (!locked && (e.target as HTMLElement).classList.contains('react-flow__pane')) newNote(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
      }}
      onDragOver={(e) => {
        if (locked) return;
        e.preventDefault();
        setOver(holderAt(e.clientX, e.clientY));
      }}
      onDragLeave={() => setOver(null)}
      onDrop={(e) => {
        if (locked) return;
        e.preventDefault();
        setOver(null);
        const holder = holderAt(e.clientX, e.clientY);
        void addAnything(e.dataTransfer, holder, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })).then((n) => {
          if (n && holder) say(`Ajouté dans ${nameOf(holder)}.`, { undo: true });
        });
      }}
    >
      <ReactFlow<BoardNode>
        nodes={nodes}
        edges={NO_EDGES}
        onNodesChange={onNodesChange}
        nodeTypes={nodeTypes}
        minZoom={0.02}
        maxZoom={2.5}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        nodesConnectable={false}
        elementsSelectable={false}
        nodeDragThreshold={4}
        onlyRenderVisibleElements={drawn.people.size > 150}
        onNodeClick={(_, n) => n.type === 'person' && openPage(n.id)}
        onNodeMouseEnter={(_, n) => n.type === 'person' && setHover(n.id)}
        onNodeMouseLeave={() => setHover(null)}
        onNodeDrag={(e, n) => {
          const p = pointOf(e);
          setOver(holderAt(p.clientX, p.clientY, n.id));
        }}
        onNodeDragStop={(e, n) => {
          const p = pointOf(e);
          const holder = holderAt(p.clientX, p.clientY, n.id);
          setOver(null);
          const item = useStore.getState().recs.get(n.id) as Item | undefined;
          if (!item) return;
          if (holder) {
            commit((d) => moveItem(d, item.id, holder));
            say(`Rangé dans ${nameOf(holder)}.`, { undo: true });
          } else putOnBoard(item, { x: n.position.x, y: n.position.y, w: n.width ?? 200, h: n.height ?? 100 });
        }}
        onPaneClick={() => patchUi({ writing: null })}
      >
        <ViewportPortal>
          <Links kin={kin} layout={drawn} lit={lineage?.links ?? null} />
        </ViewportPortal>
      </ReactFlow>
    </div>
  );
}
const NO_EDGES: never[] = [];
