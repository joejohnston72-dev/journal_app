import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MapNode } from '../db/schema';
import { NODE_TYPES, confidence } from '../insights/map';
import { worldLayout, type Island, type Pill } from '../insights/layout';
import { reducedMotion } from './motion';

/** Screen = world × k + (x, y). */
export interface Camera {
  x: number;
  y: number;
  k: number;
}

const MAX_K = 2.5;
/** Room the overlays take: the top bar, and the dock (or the focus card) at the bottom. */
const TOP = 104;
const BOTTOM = 96;

export const clampK = (k: number, fit: number) => Math.max(fit * 0.7, Math.min(MAX_K, k));

/** The camera that shows a world box (x, y, w, h) centred in a screen region. */
export function frame(box: { x: number; y: number; w: number; h: number }, view: { w: number; top: number; h: number }, maxK = MAX_K): Camera {
  const k = Math.min(maxK, (view.w - 24) / box.w, (view.h - 24) / box.h);
  return { k, x: view.w / 2 - (box.x + box.w / 2) * k, y: view.top + view.h / 2 - (box.y + box.h / 2) * k };
}

const LABEL_MIN_K = 0.62; // below this, labels would be smaller than ~8px: show the shapes only
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

interface Props {
  nodes: MapNode[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** How much of the bottom a focus card covers (px), so the focused node sits above it. */
  sheetHeight: number;
}

/**
 * The map itself (MAP-1): one world of labelled pills grouped by type, full
 * screen, pinch or wheel to zoom, drag to move, tap a group to open it, tap a
 * thing to focus it. Labels never overlap because the layout is fixed and
 * only scaled; when they'd be too small to read they're hidden.
 */
export function MapCanvas({ nodes, selected, onSelect, sheetHeight }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const key = nodes.map((n) => `${n.id}:${n.label}:${n.evidence.length}`).join('|');
  const aspect = size.w && size.h ? size.w / Math.max(1, size.h - TOP - BOTTOM) : 0.6;
  const world = useMemo(
    () => worldLayout(nodes.map((n) => ({ id: n.id, group: n.type, weight: n.evidence.length, label: n.label })), NODE_TYPES.map((t) => t.type), aspect),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, Math.round(aspect * 10)],
  );
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const pillById = useMemo(() => new Map(world.islands.flatMap((i) => i.pills.map((p) => [p.id, p] as const))), [world]);

  const view = { w: size.w, top: TOP, h: Math.max(100, size.h - TOP - BOTTOM) };
  const whole = { x: 0, y: 0, w: world.width, h: world.height };
  const fit = size.w ? frame(whole, view).k : 1;
  const [cam, setCam] = useState<Camera | null>(null);
  const camRef = useRef<Camera | null>(null);
  camRef.current = cam;
  const anim = useRef<number | null>(null);

  // Start (and re-start when the world changes shape) showing the whole map.
  useEffect(() => {
    if (size.w) setCam(frame(whole, view));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h, world]);

  const stop = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };
  const fly = (to: Camera) => {
    stop();
    const from = camRef.current;
    if (!from || reducedMotion() || typeof requestAnimationFrame !== 'function') return setCam(to);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 450);
      const e = ease(t);
      setCam({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, k: from.k + (to.k - from.k) * e });
      anim.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    anim.current = requestAnimationFrame(step);
  };

  // Focusing a thing: bring it into the clear space above the card.
  useEffect(() => {
    const p = selected ? pillById.get(selected) : undefined;
    const c = camRef.current;
    if (!p || !c || !size.w) return;
    const k = Math.max(c.k, 1.1);
    const clearH = size.h - sheetHeight - TOP;
    fly({ k, x: size.w / 2 - p.x * k, y: TOP + clearH * 0.45 - p.y * k });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, sheetHeight]);

  // ---- gestures ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; start: { x: number; y: number }; target: Element | null } | null>(null);
  const lastTap = useRef(0);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoomAt = (c: Camera, pt: { x: number; y: number }, k: number): Camera => {
    const nk = clampK(k, fit);
    return { k: nk, x: pt.x - ((pt.x - c.x) / c.k) * nk, y: pt.y - ((pt.y - c.y) / c.k) * nk };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    stop();
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer: gestures still work */
    }
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 1) gesture.current = { moved: false, start: p, target: (e.target as Element).closest?.('[data-id],[data-group]') ?? null };
    else if (gesture.current) gesture.current.moved = true; // a pinch is never a tap
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    const c = camRef.current;
    if (!prev || !c) return;
    const p = local(e);
    const g = gesture.current;
    if (g && Math.hypot(p.x - g.start.x, p.y - g.start.y) > 6) g.moved = true;
    if (pointers.current.size === 1) {
      setCam({ ...c, x: c.x + p.x - prev.x, y: c.y + p.y - prev.y });
    } else if (pointers.current.size === 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
      const d1 = Math.hypot(p.x - other.x, p.y - other.y);
      const m0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 };
      const m1 = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
      const z = zoomAt(c, m0, c.k * (d0 > 0 ? d1 / d0 : 1));
      setCam({ ...z, x: z.x + m1.x - m0.x, y: z.y + m1.y - m0.y });
    }
    pointers.current.set(e.pointerId, p);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0 || !g) return;
    gesture.current = null;
    if (g.moved) return;
    const target = g.target; // pointer capture retargets the up event, so use where it went down
    const id = target?.getAttribute('data-id');
    const group = target?.getAttribute('data-group');
    if (id) return onSelect(id);
    if (group) {
      const isl = world.islands.find((i) => i.group === group);
      if (isl) {
        onSelect(null);
        fly(frame({ x: isl.x, y: isl.y - 40, w: isl.w, h: isl.h + 40 }, view, 1.4));
      }
      return;
    }
    // Empty space: let go of the focus; a quick second tap zooms in.
    const now = Date.now();
    if (selected) onSelect(null);
    else if (now - lastTap.current < 320 && camRef.current) fly(zoomAt(camRef.current, g.start, camRef.current.k * 1.8));
    lastTap.current = now;
  };
  const onWheel = (e: React.WheelEvent) => {
    const c = camRef.current;
    if (!c) return;
    stop();
    setCam(zoomAt(c, local(e), c.k * Math.exp(-e.deltaY * 0.0025)));
  };

  const c = cam ?? { x: 0, y: 0, k: 1 };
  const showLabels = c.k >= LABEL_MIN_K;
  const now = Date.now();
  const sel = selected ? byId.get(selected) : undefined;
  const near = new Set(sel ? [sel.id, ...sel.links] : []);
  const zoomedIn = cam && cam.k > fit * 1.15;

  return (
    <div className="map-canvas" ref={box}>
      <svg
        width="100%"
        height="100%"
        role="img"
        aria-label={`Your map: ${nodes.length} things in ${world.islands.length} groups. Pinch to zoom, drag to move, tap to focus. The List view shows them all as text.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          gesture.current = null;
        }}
        onWheel={onWheel}
      >
        {cam && (
          <g transform={`translate(${c.x} ${c.y}) scale(${c.k})`}>
            {world.islands.map((isl) => (
              <rect
                key={isl.group}
                data-group={isl.group}
                className={`map-island t-${isl.group}`}
                x={isl.x - 10}
                y={isl.y - 10}
                width={isl.w + 20}
                height={isl.h + 20}
                rx={28}
                style={{ opacity: sel ? 0.4 : 1 }}
              />
            ))}
            {sel &&
              sel.links
                .map((l) => pillById.get(l))
                .filter((p): p is Pill => !!p)
                .map((p) => {
                  const a = pillById.get(sel.id)!;
                  return <line key={p.id} x1={a.x} y1={a.y} x2={p.x} y2={p.y} className="map-edge" style={{ strokeWidth: 1.6 / c.k }} />;
                })}
            {world.islands.flatMap((isl) =>
              isl.pills.map((p) => {
                const n = byId.get(p.id)!;
                const lit = !sel || near.has(p.id);
                return (
                  <g
                    key={p.id}
                    data-id={p.id}
                    className={`map-pill t-${n.type}${selected === p.id ? ' selected' : ''}`}
                    transform={`translate(${p.x} ${p.y})`}
                    style={{ opacity: lit ? 0.45 + confidence(n, now) * 0.55 : 0.14 }}
                    tabIndex={showLabels || selected === p.id ? 0 : -1}
                    role="button"
                    aria-label={n.label}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(p.id)}
                  >
                    <rect x={-p.w / 2} y={-p.h / 2} width={p.w} height={p.h} rx={p.h / 2} />
                    {showLabels && (
                      <text dy="0.35em" textAnchor="middle">
                        {n.label.length > 26 ? `${n.label.slice(0, 25)}…` : n.label}
                      </text>
                    )}
                  </g>
                );
              }),
            )}
          </g>
        )}
        {cam && world.islands.map((isl) => <IslandName key={isl.group} island={isl} cam={c} count={isl.pills.length} />)}
      </svg>
      {cam && !showLabels && !selected && <p className="map-hint muted small">Tap a group, or pinch, to read it.</p>}
      {zoomedIn && (
        <button className="btn btn-quiet small map-fit" onClick={() => (onSelect(null), fly(frame(whole, view)))}>
          Show all
        </button>
      )}
    </div>
  );
}

/** A group's name and count, always the same readable size, just above its island. */
function IslandName({ island, cam, count }: { island: Island; cam: Camera; count: number }) {
  const t = NODE_TYPES.find((n) => n.type === island.group);
  const x = (island.x + island.w / 2) * cam.k + cam.x;
  const y = (island.y - 10) * cam.k + cam.y - 8;
  return (
    <text data-group={island.group} className={`map-island-name t-${island.group}`} x={x} y={y} textAnchor="middle">
      {t?.plural ?? island.group} · {count}
    </text>
  );
}
