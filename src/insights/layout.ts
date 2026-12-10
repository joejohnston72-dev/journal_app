/**
 * Calm, deterministic graph layout for the mind map (no packages, no jiggle):
 * a fixed number of force-directed steps from a seeded start, so the same map
 * always lands in the same place.
 */
export interface LayoutNode {
  id: string;
  group: string;
}
export interface Point {
  x: number;
  y: number;
}

function seed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

export function layoutGraph(nodes: LayoutNode[], edges: [string, string][], size = 600, steps = 260): Map<string, Point> {
  const groups = [...new Set(nodes.map((n) => n.group))].sort();
  const pos = new Map<string, Point>();
  const c = size / 2;
  // Start each type in its own sector so types cluster.
  nodes.forEach((n) => {
    const g = groups.indexOf(n.group);
    const a = ((g + seed(n.id) * 0.8) / Math.max(1, groups.length)) * Math.PI * 2;
    const r = size * (0.2 + seed(`${n.id}r`) * 0.2);
    pos.set(n.id, { x: c + Math.cos(a) * r, y: c + Math.sin(a) * r });
  });
  if (nodes.length < 2) {
    if (nodes[0]) pos.set(nodes[0].id, { x: c, y: c });
    return pos;
  }
  const ideal = Math.max(40, size / Math.sqrt(nodes.length) / 1.6);
  const valid = edges.filter(([a, b]) => pos.has(a) && pos.has(b) && a !== b);
  for (let s = 0; s < steps; s++) {
    const t = (1 - s / steps) * ideal * 0.5;
    const d = new Map(nodes.map((n) => [n.id, { x: 0, y: 0 }]));
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = pos.get(nodes[i]!.id)!;
        const b = pos.get(nodes[j]!.id)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.01) {
          dx = 0.01 * (i + 1);
          dy = 0.01;
          dist = Math.hypot(dx, dy);
        }
        const f = (ideal * ideal) / dist;
        const da = d.get(nodes[i]!.id)!;
        const db = d.get(nodes[j]!.id)!;
        da.x += (dx / dist) * f;
        da.y += (dy / dist) * f;
        db.x -= (dx / dist) * f;
        db.y -= (dy / dist) * f;
      }
    }
    for (const [ia, ib] of valid) {
      const a = pos.get(ia)!;
      const b = pos.get(ib)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.max(0.01, Math.hypot(dx, dy));
      const f = (dist * dist) / ideal;
      d.get(ia)!.x -= (dx / dist) * f;
      d.get(ia)!.y -= (dy / dist) * f;
      d.get(ib)!.x += (dx / dist) * f;
      d.get(ib)!.y += (dy / dist) * f;
    }
    for (const n of nodes) {
      const p = pos.get(n.id)!;
      const v = d.get(n.id)!;
      // Gentle pull to the centre keeps loose nodes on screen.
      v.x += (c - p.x) * 0.05 * ideal * 0.1;
      v.y += (c - p.y) * 0.05 * ideal * 0.1;
      const len = Math.max(0.01, Math.hypot(v.x, v.y));
      p.x += (v.x / len) * Math.min(len, t);
      p.y += (v.y / len) * Math.min(len, t);
    }
  }
  // Fit into the box with a margin.
  const pad = Math.round(size * 0.17); // room for labels either side
  const xs = [...pos.values()].map((p) => p.x);
  const ys = [...pos.values()].map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((size - pad * 2) / Math.max(1, maxX - minX), (size - pad * 2) / Math.max(1, maxY - minY));
  for (const p of pos.values()) {
    p.x = pad + (p.x - minX) * scale + (size - pad * 2 - (maxX - minX) * scale) / 2;
    p.y = pad + (p.y - minY) * scale + (size - pad * 2 - (maxY - minY) * scale) / 2;
  }
  return pos;
}

// ---------- Clustered map (MAP-1): readable at 60+ nodes ----------


export interface WeightedNode extends LayoutNode {
  /** Bigger = more evidence. Heaviest sit in the middle of their cluster. */
  weight: number;
}
/** [a, b, strength]: how related two things are (see insights/related.ts). */
export type Relation = [string, string, number];

export interface Dot extends Point {
  id: string;
  group: string;
  /** Radius in world units at zoom 1; grows with mentions. */
  r: number;
  weight: number;
}

/** Dot size from how often a thing comes up: area grows with mentions, so 9 mentions isn't 9 times wider. */
export const dotRadius = (mentions: number) => 5 + 3.2 * Math.sqrt(Math.max(0, mentions));

/**
 * The node network (MAP-1, MAP-5), like Obsidian's graph view: every dot
 * pushes the others away, related dots pull together along their lines
 * (stronger relation = shorter, tighter line), and a gentle pull keeps it on
 * screen, a little more sideways than up and down for a tall phone. A fixed
 * number of steps from a seeded start, so the same map always lands the same
 * way and nothing jiggles. No packages.
 */
export function networkLayout(
  nodes: WeightedNode[],
  related: Relation[],
  groupOrder: string[],
  aspect = 0.6,
  steps = 600,
): { dots: Dot[]; width: number; height: number } {
  const groups = groupOrder.filter((g) => nodes.some((n) => n.group === g));
  const dots: Dot[] = [...nodes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => {
      const a = ((groups.indexOf(n.group) + seed(n.id) * 0.9) / Math.max(1, groups.length)) * Math.PI * 2;
      const d = 80 + seed(`${n.id}d`) * 120;
      return { id: n.id, group: n.group, weight: n.weight, r: dotRadius(n.weight), x: Math.cos(a) * d, y: Math.sin(a) * d * 1.4 };
    });
  if (dots.length === 0) return { dots, width: 200, height: 200 };
  const at = new Map(dots.map((d, i) => [d.id, i]));
  const links = related.flatMap(([a, b, w]) => (at.has(a) && at.has(b) && a !== b ? [[at.get(a)!, at.get(b)!, w] as const] : []));
  const vx = new Float64Array(dots.length);
  const vy = new Float64Array(dots.length);
  const gx = Math.min(0.012, 0.006 / Math.max(0.3, aspect));
  const gy = Math.min(0.012, 0.0035 * Math.max(0.6, aspect / 0.6));
  for (let s = 0; s < steps; s++) {
    const heat = 1 - s / steps;
    for (let i = 0; i < dots.length; i++) {
      const a = dots[i]!;
      for (let j = i + 1; j < dots.length; j++) {
        const b = dots[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = 0.1 * ((i % 3) - 1 || 1);
          dy = 0.1;
          d2 = dx * dx + dy * dy;
        }
        const d = Math.sqrt(d2);
        // Push apart (falls off with distance; capped so two dots that start close can't fling each other off).
        const f = (2600 / Math.max(d2, 400)) * heat;
        vx[i]! -= (dx / d) * f;
        vy[i]! -= (dy / d) * f;
        vx[j]! += (dx / d) * f;
        vy[j]! += (dy / d) * f;
        // Never let two dots touch.
        const min = a.r + b.r + 14;
        if (d < min) {
          const p = (min - d) / 2;
          a.x -= (dx / d) * p;
          a.y -= (dy / d) * p;
          b.x += (dx / d) * p;
          b.y += (dy / d) * p;
        }
      }
    }
    for (const [i, j, w] of links) {
      const a = dots[i]!;
      const b = dots[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const f = (d - (85 - Math.min(6, w) * 5)) * 0.012 * Math.min(3, w) * heat;
      vx[i]! += (dx / d) * f;
      vy[i]! += (dy / d) * f;
      vx[j]! -= (dx / d) * f;
      vy[j]! -= (dy / d) * f;
    }
    dots.forEach((n, i) => {
      vx[i]! -= n.x * gx * heat;
      vy[i]! -= n.y * gy * heat;
      const v = Math.hypot(vx[i]!, vy[i]!);
      const cap = v > 30 ? 30 / v : 1;
      n.x += vx[i]! * cap;
      n.y += vy[i]! * cap;
      vx[i]! *= 0.6;
      vy[i]! *= 0.6;
    });
  }
  // Last pass: make sure no two dots overlap.
  for (let pass = 0; pass < 30; pass++)
    for (let i = 0; i < dots.length; i++)
      for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i]!;
        const b = dots[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r + 6;
        if (d < min) {
          const p = (min - d) / 2;
          a.x -= (dx / d) * p;
          a.y -= (dy / d) * p;
          b.x += (dx / d) * p;
          b.y += (dy / d) * p;
        }
      }
  const pad = 16;
  const minX = Math.min(...dots.map((d) => d.x - d.r)) - pad;
  const minY = Math.min(...dots.map((d) => d.y - d.r)) - pad;
  const maxX = Math.max(...dots.map((d) => d.x + d.r)) + pad;
  const maxY = Math.max(...dots.map((d) => d.y + d.r)) + pad;
  for (const d of dots) {
    d.x -= minX;
    d.y -= minY;
  }
  return { dots, width: maxX - minX, height: maxY - minY };
}

export interface LabelSpot {
  id: string;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  size: number;
}
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Which names to show, and where (GraphMaps' rule): names are a fixed size on
 * screen; the most important go first; each tries below, above, right, left
 * of its dot and is drawn only where it touches no other name (and, when
 * asked, no other dot). Zooming in spreads dots apart, so more names fit.
 * Works in screen pixels.
 */
export function placeLabels(
  items: { id: string; label: string; x: number; y: number; r: number; rank: number; size: number }[],
  view: Box,
  opts: { max?: number; avoidDots?: boolean; /** This many of the most important may sit over a dot rather than go unnamed. */ forceTop?: number } = {},
): LabelSpot[] {
  const placed: Box[] = [];
  const out: LabelSpot[] = [];
  const order = [...items].sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id));
  const hitsDot = (b: Box, self: string) =>
    !!opts.avoidDots && items.some((m) => m.id !== self && m.x + m.r > b.x0 && m.x - m.r < b.x1 && m.y + m.r > b.y0 && m.y - m.r < b.y1);
  for (const [rank, n] of order.entries()) {
    if (out.length >= (opts.max ?? Infinity)) break;
    if (n.x < view.x0 - 40 || n.x > view.x1 + 40 || n.y < view.y0 - 40 || n.y > view.y1 + 40) continue;
    const fs = n.size;
    const w = n.label.length * fs * 0.55;
    const tries: [number, number, LabelSpot['anchor']][] = [
      [0, n.r + fs + 1, 'middle'],
      [0, -n.r - 4, 'middle'],
      [n.r + 4, fs * 0.35, 'start'],
      [-n.r - 4, fs * 0.35, 'end'],
      [n.r * 0.7 + 2, n.r + fs, 'start'],
      [-n.r * 0.7 - 2, n.r + fs, 'end'],
    ];
    for (const dots of rank < (opts.forceTop ?? 0) ? [true, false] : [true]) {
      const spot = tries
        .map(([dx, dy, anchor]) => {
          const x = n.x + dx;
          const y = n.y + dy;
          const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
          return { x, y, anchor, b: { x0: x0 - 2, x1: x0 + w + 2, y0: y - fs, y1: y + 3 } };
        })
        .find(
          ({ b }) =>
            b.x0 >= view.x0 &&
            b.x1 <= view.x1 &&
            b.y0 >= view.y0 &&
            b.y1 <= view.y1 &&
            !placed.some((p) => !(b.x1 < p.x0 || b.x0 > p.x1 || b.y1 < p.y0 || b.y0 > p.y1)) &&
            !(dots && hitsDot(b, n.id)),
        );
      if (spot) {
        placed.push(spot.b);
        out.push({ id: n.id, x: spot.x, y: spot.y, anchor: spot.anchor, size: fs });
        break;
      }
    }
  }
  return out;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export interface Pill extends Point {
  id: string;
  w: number;
  h: number;
}

/** Rough width of a label in the map's 13px UI font. */
export const pillWidth = (label: string) => Math.round(Math.min(label.length, 26) * 6.9 + 26);

/**
 * One cluster up close: every node as a labelled pill, spread from a spiral
 * and nudged apart until no two pills touch. Deterministic. Width is fixed;
 * the height grows to fit.
 */
export function pillLayout(nodes: (WeightedNode & { label: string })[], width = 360, steps = 300): { pills: Pill[]; height: number } {
  const h = 30;
  const gap = 8;
  const sorted = [...nodes].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
  const pills: Pill[] = sorted.map((n, k) => {
    const w = Math.min(width - 16, pillWidth(n.label));
    const rr = 30 * Math.sqrt(k);
    const a = k * GOLDEN;
    return { id: n.id, w, h, x: Math.cos(a) * rr * 1.4, y: Math.sin(a) * rr * 0.8 };
  });
  const clampX = (p: Pill) => (p.x = Math.max(-width / 2 + p.w / 2 + 8, Math.min(width / 2 - p.w / 2 - 8, p.x)));
  for (let s = 0; s < steps; s++) {
    let moved = false;
    for (let i = 0; i < pills.length; i++) {
      for (let j = i + 1; j < pills.length; j++) {
        const a = pills[i]!;
        const b = pills[j]!;
        const ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        // Push apart along the cheaper axis; vertical is preferred on a narrow phone.
        if (ox < oy * 0.6) {
          const d = (ox / 2) * (a.x <= b.x ? -1 : 1);
          a.x += d;
          b.x -= d;
        } else {
          const d = (oy / 2) * (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1);
          a.y += d;
          b.y -= d;
        }
      }
    }
    pills.forEach(clampX);
    if (!moved) break;
  }
  const minY = Math.min(...pills.map((p) => p.y - p.h / 2), 0);
  const maxY = Math.max(...pills.map((p) => p.y + p.h / 2), 0);
  const pad = 16;
  for (const p of pills) {
    p.x += width / 2;
    p.y += pad - minY;
  }
  return { pills, height: Math.round(maxY - minY + pad * 2) };
}

export interface Island {
  group: string;
  /** Top-left corner and size, in world units. */
  x: number;
  y: number;
  w: number;
  h: number;
  pills: Pill[];
}

/**
 * The whole map as one world (MAP-1): each type is an island of labelled
 * pills (no two ever touch), and the islands sit in a grid whose shape suits
 * the screen. The screen zooms and pans over this; nothing is re-laid out.
 */
export function worldLayout(
  nodes: (WeightedNode & { label: string })[],
  groupOrder: string[],
  aspect = 0.6,
  islandWidth = 300,
): { islands: Island[]; width: number; height: number } {
  const groups = groupOrder.filter((g) => nodes.some((n) => n.group === g));
  const built = groups.map((group) => ({ group, ...pillLayout(nodes.filter((n) => n.group === group), islandWidth) }));
  const gapX = 40;
  const gapY = 70; // room for each island's name
  let best: { islands: Island[]; width: number; height: number; score: number } | null = null;
  for (let cols = 1; cols <= Math.max(1, Math.min(4, built.length)); cols++) {
    const islands: Island[] = [];
    let y = gapY;
    for (let row = 0; row * cols < built.length; row++) {
      const items = built.slice(row * cols, row * cols + cols);
      const rowH = Math.max(...items.map((b) => b.height));
      items.forEach((b, i) => {
        const x = gapX / 2 + i * (islandWidth + gapX);
        islands.push({ group: b.group, x, y, w: islandWidth, h: b.height, pills: b.pills.map((p) => ({ ...p, x: p.x + x, y: p.y + y })) });
      });
      y += rowH + gapY;
    }
    const width = Math.min(cols, built.length) * (islandWidth + gapX);
    const height = y - gapY / 2;
    // The zoom at which the whole world fits a screen of this aspect (w / h).
    const score = Math.min(aspect / width, 1 / height);
    if (!best || score > best.score) best = { islands, width, height, score };
  }
  return best ? { islands: best.islands, width: best.width, height: best.height } : { islands: [], width: islandWidth, height: 200 };
}
