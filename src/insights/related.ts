import type { Insight, MapNode } from '../db/schema';
import type { Relation } from './layout';

/**
 * How related two things on the map are (MAP-1, MAP-5), from what's already
 * in the app (nothing new is stored): a link you or Claude made counts 3, each
 * insight that names both counts 2, each entry quoted by both counts 1.
 * Each thing keeps only its strongest few, so the map doesn't turn to string.
 */
export function relations(nodes: Pick<MapNode, 'id' | 'links' | 'evidence'>[], insights: Pick<Insight, 'nodeIds' | 'status'>[], perNode = 4): Relation[] {
  const ids = new Set(nodes.map((n) => n.id));
  const score = new Map<string, number>();
  const add = (a: string, b: string, w: number) => {
    if (a === b || !ids.has(a) || !ids.has(b)) return;
    const k = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
    score.set(k, (score.get(k) ?? 0) + w);
  };
  const linked = new Set<string>();
  for (const n of nodes)
    for (const l of n.links) {
      const k = n.id < l ? `${n.id}\u0000${l}` : `${l}\u0000${n.id}`;
      if (!linked.has(k)) linked.add(k), add(n.id, l, 3);
    }
  for (const i of insights) {
    if (i.status === 'dismissed') continue;
    for (let x = 0; x < i.nodeIds.length; x++) for (let y = x + 1; y < i.nodeIds.length; y++) add(i.nodeIds[x]!, i.nodeIds[y]!, 2);
  }
  const byEntry = new Map<string, Set<string>>();
  for (const n of nodes) for (const e of n.evidence) byEntry.set(e.entryId, (byEntry.get(e.entryId) ?? new Set()).add(n.id));
  for (const set of byEntry.values()) {
    const list = [...set];
    for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) add(list[x]!, list[y]!, 1);
  }
  const all: Relation[] = [...score].map(([k, w]) => {
    const [a, b] = k.split('\u0000') as [string, string];
    return [a, b, w];
  });
  all.sort((p, q) => q[2] - p[2] || p[0].localeCompare(q[0]) || p[1].localeCompare(q[1]));
  // Keep a pair if it's among the strongest few for either end.
  const kept = new Map<string, number>();
  return all.filter(([a, b]) => {
    const ok = (kept.get(a) ?? 0) < perNode || (kept.get(b) ?? 0) < perNode;
    if (ok) {
      kept.set(a, (kept.get(a) ?? 0) + 1);
      kept.set(b, (kept.get(b) ?? 0) + 1);
    }
    return ok;
  });
}
