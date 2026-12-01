import type { Evidence, JournalDB, MapNode, MapProposal, NodeType } from '../db/schema';
import { newId } from '../lib/id';

/**
 * Mind map of you (MAP-1..4). Claude proposes, you decide. Nothing here deletes
 * a row: retired and merged nodes stay, and proposals keep their decision.
 * Any change you make locks the node against AI renames, merges and retires.
 */

export const NODE_TYPES: { type: NodeType; label: string; plural: string }[] = [
  { type: 'theme', label: 'Theme', plural: 'Themes' },
  { type: 'value', label: 'Value', plural: 'Values' },
  { type: 'belief', label: 'Belief', plural: 'Beliefs' },
  { type: 'goal', label: 'Goal', plural: 'Goals' },
  { type: 'question', label: 'Question', plural: 'Questions' },
  { type: 'idea', label: 'Your idea', plural: 'Your ideas' },
  { type: 'pattern', label: 'Pattern', plural: 'Patterns' },
  { type: 'framework', label: 'Framework', plural: 'Frameworks' },
  { type: 'person', label: 'Person', plural: 'People' },
];
export const isNodeType = (t: unknown): t is NodeType => NODE_TYPES.some((n) => n.type === t);
export const typeLabel = (t: NodeType) => NODE_TYPES.find((n) => n.type === t)!.label;

const DAY = 86_400_000;

/** 0–1. Rises with evidence and recency; old, unconfirmed nodes fade but never vanish (brief → Mind map). */
export function confidence(node: Pick<MapNode, 'evidence' | 'createdBy'>, now = Date.now()): number {
  let score = node.createdBy === 'you' ? 1 : 0;
  for (const e of node.evidence) {
    const age = Math.max(0, (now - Date.parse(e.date)) / DAY) || 0;
    score += Math.exp(-age / 120);
  }
  return Math.max(0.15, 1 - Math.exp(-score / 1.5));
}

export function lastSeen(node: Pick<MapNode, 'evidence'>): string | null {
  return node.evidence.reduce<string | null>((m, e) => (!m || e.date > m ? e.date : m), null);
}

function dedupeEvidence(list: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  return list.filter((e) => {
    const k = `${e.entryId}|${e.quote.toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function activeNodes(db: JournalDB): Promise<MapNode[]> {
  return db.mapNodes.where('status').equals('active').toArray();
}

/**
 * MAP-4: the compact map the analyst and prompt engine read. `refs` gives
 * each active node a short ref (m1, m2…) so replies stay small.
 */
export function mapSummary(nodes: MapNode[]): { text: string; refs: Record<string, string> } {
  const sorted = [...nodes].sort((a, b) => b.evidence.length - a.evidence.length || a.createdAt - b.createdAt);
  const refs: Record<string, string> = {};
  const byId = new Map<string, string>();
  sorted.forEach((n, i) => {
    refs[`m${i + 1}`] = n.id;
    byId.set(n.id, `m${i + 1}`);
  });
  const lines = sorted.map((n) => {
    const links = n.links.map((l) => byId.get(l)).filter(Boolean);
    const seen = lastSeen(n)?.slice(0, 10) ?? 'never';
    return `${byId.get(n.id)} ${n.type}: ${n.label}${n.note ? ` (${n.note})` : ''} · ${n.evidence.length} quotes, last ${seen}${links.length ? ` · linked ${links.join(' ')}` : ''}${n.locked ? ' · locked' : ''}`;
  });
  return { text: lines.join('\n') || '(empty: this is the first pass)', refs };
}

// ---------- Your edits (MAP-2) ----------

async function edit(db: JournalDB, id: string, what: string, patch: (n: MapNode) => Partial<MapNode>, now = Date.now()) {
  await db.transaction('rw', db.mapNodes, async () => {
    const n = await db.mapNodes.get(id);
    if (!n) throw new Error('That node no longer exists.');
    await db.mapNodes.update(id, { ...patch(n), locked: 1, updatedAt: now, history: [...n.history, { at: now, what }] });
  });
}

export async function addNode(
  db: JournalDB,
  init: { type: NodeType; label: string; note?: string | null; evidence?: Evidence[]; links?: string[] },
  by: 'ai' | 'you' = 'you',
  now = Date.now(),
): Promise<MapNode> {
  const node: MapNode = {
    id: newId(),
    type: init.type,
    label: init.label.trim(),
    note: init.note?.trim() || null,
    evidence: dedupeEvidence(init.evidence ?? []),
    links: [],
    status: 'active',
    mergedInto: null,
    locked: by === 'you' ? 1 : 0,
    createdBy: by,
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, what: by === 'you' ? 'You added it' : 'Added from your entries' }],
  };
  if (!node.label) throw new Error('A node needs a name.');
  await db.transaction('rw', db.mapNodes, async () => {
    await db.mapNodes.add(node);
    for (const l of init.links ?? []) await linkInTx(db, node.id, l);
  });
  return (await db.mapNodes.get(node.id))!;
}

async function linkInTx(db: JournalDB, a: string, b: string) {
  if (a === b) return;
  const [na, nb] = await Promise.all([db.mapNodes.get(a), db.mapNodes.get(b)]);
  if (!na || !nb) return;
  if (!na.links.includes(b)) await db.mapNodes.update(a, { links: [...na.links, b] });
  if (!nb.links.includes(a)) await db.mapNodes.update(b, { links: [...nb.links, a] });
}

export const renameNode = (db: JournalDB, id: string, label: string, now = Date.now()) => {
  const l = label.trim();
  if (!l) throw new Error('A node needs a name.');
  return edit(db, id, `You renamed it to “${l}”`, () => ({ label: l }), now);
};

export const setNote = (db: JournalDB, id: string, note: string, now = Date.now()) =>
  edit(db, id, 'You edited the note', () => ({ note: note.trim() || null }), now);

export const setType = (db: JournalDB, id: string, type: NodeType, now = Date.now()) =>
  edit(db, id, `You made it a ${typeLabel(type).toLowerCase()}`, () => ({ type }), now);

export const retireNode = (db: JournalDB, id: string, now = Date.now()) => edit(db, id, 'You retired it', () => ({ status: 'retired' }), now);

export const restoreNode = (db: JournalDB, id: string, now = Date.now()) =>
  edit(db, id, 'You brought it back', () => ({ status: 'active', mergedInto: null }), now);

export async function linkNodes(db: JournalDB, a: string, b: string): Promise<void> {
  await db.transaction('rw', db.mapNodes, () => linkInTx(db, a, b));
}

export async function unlinkNodes(db: JournalDB, a: string, b: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.mapNodes, async () => {
    await edit(db, a, 'You removed a link', (n) => ({ links: n.links.filter((x) => x !== b) }), now);
    await edit(db, b, 'You removed a link', (n) => ({ links: n.links.filter((x) => x !== a) }), now);
  });
}

/** Folds `from` into `into`: evidence and links move over, `from` is retired and points at `into`. Nothing is lost. */
export async function mergeNodes(db: JournalDB, from: string, into: string, by: 'ai' | 'you' = 'you', now = Date.now()): Promise<void> {
  if (from === into) return;
  await db.transaction('rw', db.mapNodes, async () => {
    const [a, b] = await Promise.all([db.mapNodes.get(from), db.mapNodes.get(into)]);
    if (!a || !b) throw new Error('That node no longer exists.');
    const who = by === 'you' ? 'You' : 'Claude, with your OK,';
    const links = [...new Set([...b.links, ...a.links])].filter((l) => l !== from && l !== into);
    await db.mapNodes.update(into, {
      evidence: dedupeEvidence([...b.evidence, ...a.evidence]),
      links,
      updatedAt: now,
      locked: by === 'you' ? 1 : b.locked,
      history: [...b.history, { at: now, what: `${who} merged “${a.label}” into it` }],
    });
    await db.mapNodes.update(from, {
      status: 'retired',
      mergedInto: into,
      updatedAt: now,
      history: [...a.history, { at: now, what: `${who} merged it into “${b.label}”` }],
    });
    for (const l of a.links) {
      const n = await db.mapNodes.get(l);
      if (!n || l === into) continue;
      await db.mapNodes.update(l, { links: [...new Set(n.links.map((x) => (x === from ? into : x)))].filter((x) => x !== l) });
    }
  });
}

// ---------- Inbox (Claude proposes, you decide) ----------

export async function pendingProposals(db: JournalDB): Promise<MapProposal[]> {
  return db.mapProposals.where('status').equals('pending').sortBy('createdAt');
}

export async function rejectProposal(db: JournalDB, id: string, now = Date.now()): Promise<void> {
  await db.mapProposals.update(id, { status: 'rejected', decidedAt: now });
}

/** Applies one proposal. A proposal that would change a node you locked is turned down instead. */
export async function acceptProposal(db: JournalDB, id: string, now = Date.now()): Promise<{ ok: boolean; reason?: string }> {
  return db.transaction('rw', db.mapProposals, db.mapNodes, async () => {
    const p = await db.mapProposals.get(id);
    if (!p || p.status !== 'pending') return { ok: false, reason: 'Already decided.' };
    const node = p.nodeId ? await db.mapNodes.get(p.nodeId) : undefined;
    const other = p.otherNodeId ? await db.mapNodes.get(p.otherNodeId) : undefined;
    const decline = async (reason: string) => {
      await db.mapProposals.update(id, { status: 'rejected', decidedAt: now });
      return { ok: false, reason };
    };
    switch (p.kind) {
      case 'add': {
        const n = await addNode(db, { type: p.type!, label: p.label!, note: p.note, evidence: p.evidence }, 'ai', now);
        for (const l of p.links ?? []) await linkInTx(db, n.id, l);
        await db.mapProposals.update(id, { nodeId: n.id });
        break;
      }
      case 'evidence': {
        if (!node) return decline('That node no longer exists.');
        await db.mapNodes.update(node.id, {
          evidence: dedupeEvidence([...node.evidence, ...p.evidence]),
          updatedAt: now,
          history: [...node.history, { at: now, what: `New evidence: “${p.evidence[0]?.quote ?? ''}”` }],
        });
        break;
      }
      case 'link':
        if (!node || !other) return decline('That node no longer exists.');
        await linkInTx(db, node.id, other.id);
        break;
      case 'rename':
        if (!node) return decline('That node no longer exists.');
        if (node.locked) return decline('You edited this node, so Claude can’t rename it.');
        await db.mapNodes.update(node.id, {
          label: p.label!,
          updatedAt: now,
          history: [...node.history, { at: now, what: `Renamed from “${node.label}” to “${p.label}”` }],
        });
        break;
      case 'merge':
        if (!node || !other) return decline('That node no longer exists.');
        if (node.locked) return decline('You edited this node, so Claude can’t merge it.');
        await mergeNodes(db, node.id, other.id, 'ai', now);
        break;
      case 'retire':
        if (!node) return decline('That node no longer exists.');
        if (node.locked) return decline('You edited this node, so Claude can’t retire it.');
        await db.mapNodes.update(node.id, { status: 'retired', updatedAt: now, history: [...node.history, { at: now, what: 'Retired' }] });
        break;
    }
    await db.mapProposals.update(id, { status: 'accepted', decidedAt: now });
    return { ok: true };
  });
}
