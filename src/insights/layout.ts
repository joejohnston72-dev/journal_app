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

export interface Bubble extends Point {
  id: string;
  group: string;
  r: number;
}

/** Bubble size from how often a thing comes up: area grows with mentions, so a big issue looks big. */
export const bubbleRadius = (mentions: number) => Math.round(40 + 16 * Math.sqrt(Math.max(0, mentions)));

/**
 * The bubble map (MAP-1): one bubble per thing, sized by mentions, coloured
 * by type. Each type starts in its own slice of the circle and the biggest
 * start nearest the middle; then bubbles are nudged apart until none touch.
 * Deterministic: the same map always lands in the same place.
 */
export function bubbleLayout(
  nodes: WeightedNode[],
  groupOrder: string[],
  /** Related pairs [a, b, strength]: related bubbles are drawn towards each other. */
  related: Relation[] = [],
  /** Width / height of the screen: the map is stretched to fill it. */
  aspect = 0.6,
  steps = 500,
): { bubbles: Bubble[]; width: number; height: number } {
  const groups = groupOrder.filter((g) => nodes.some((n) => n.group === g));
  const gap = 6;
  const bubbles: Bubble[] = [];
  groups.forEach((group, gi) => {
    const of = nodes.filter((n) => n.group === group).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
    of.forEach((n, k) => {
      const a = ((gi + 0.5 + (seed(n.id) - 0.5) * 0.7) / groups.length) * Math.PI * 2;
      const d = 60 + k * 55;
      bubbles.push({ id: n.id, group, r: bubbleRadius(n.weight), x: Math.cos(a) * d, y: Math.sin(a) * d });
    });
  });
  if (!bubbles.length) return { bubbles, width: 200, height: 200 };
  const byId = new Map(bubbles.map((b) => [b.id, b]));
  for (let s = 0; s < steps; s++) {
    const pull = 0.04 * (1 - s / steps);
    const mid = new Map<string, { x: number; y: number; n: number }>();
    for (const b of bubbles) {
      const m = mid.get(b.group) ?? { x: 0, y: 0, n: 0 };
      m.x += b.x;
      m.y += b.y;
      m.n++;
      mid.set(b.group, m);
    }
    // Pull harder sideways than up and down, so the map fills a tall phone screen.
    const px = pull * Math.min(2.5, Math.max(0.4, 1.2 / aspect));
    const py = pull * Math.min(2.5, Math.max(0.4, aspect));
    for (const b of bubbles) {
      // Towards the middle, and a little towards the rest of its type.
      const m = mid.get(b.group)!;
      b.x += -b.x * px + (m.x / m.n - b.x) * pull * 0.8;
      b.y += -b.y * py + (m.y / m.n - b.y) * pull * 0.8;
    }
    // Related things draw together, more strongly the more they share.
    for (const [ia, ib, w] of related) {
      const a = byId.get(ia);
      const b = byId.get(ib);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const f = Math.min(0.2, 0.02 * w) * (1 - s / steps);
      a.x += dx * f;
      a.y += dy * f;
      b.x -= dx * f;
      b.y -= dy * f;
    }
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < bubbles.length; i++)
        for (let j = i + 1; j < bubbles.length; j++) {
          const a = bubbles[i]!;
          const b = bubbles[j]!;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          const want = a.r + b.r + gap;
          if (d >= want) continue;
          if (d < 0.01) {
            dx = 1;
            dy = (i % 3) - 1;
            d = Math.hypot(dx, dy);
          }
          // Lighter bubbles give way more, so big issues stay central.
          const share = b.r / (a.r + b.r);
          const push = want - d;
          a.x -= (dx / d) * push * (1 - share);
          a.y -= (dy / d) * push * (1 - share);
          b.x += (dx / d) * push * share;
          b.y += (dy / d) * push * share;
        }
  }
  const pad = 24;
  const minX = Math.min(...bubbles.map((b) => b.x - b.r)) - pad;
  const minY = Math.min(...bubbles.map((b) => b.y - b.r)) - pad;
  const maxX = Math.max(...bubbles.map((b) => b.x + b.r)) + pad;
  const maxY = Math.max(...bubbles.map((b) => b.y + b.r)) + pad;
  for (const b of bubbles) {
    b.x -= minX;
    b.y -= minY;
  }
  return { bubbles, width: maxX - minX, height: maxY - minY };
}

/** A bubble's label: font size and up to three lines that fit inside it. */
export function bubbleLabel(label: string, r: number): { size: number; lines: string[] } {
  const size = Math.round(Math.min(15, Math.max(11, r / 4.5)));
  const maxChars = Math.max(4, Math.floor((r * 1.7) / (size * 0.56)));
  const lines: string[] = [];
  let line = '';
  for (const word of label.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length <= maxChars) line = next;
    else {
      if (line) lines.push(line);
      line = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2]!.slice(0, maxChars - 1)}…`;
  }
  return { size, lines };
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
