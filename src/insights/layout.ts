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
