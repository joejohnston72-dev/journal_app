import type { AnalysisRun, Entry, Evidence, Insight, InsightKind, JournalDB, MapProposal } from '../db/schema';
import { newId } from '../lib/id';
import { isDividerLine } from '../lib/sessions';
import { importPrompts, localDay } from '../prompts/library';
import { addDays } from '../prompts/schedule';
import { ANALYST_VERSION } from './analyst';
import { activeNodes, isNodeType, mapSummary } from './map';

/**
 * The insights loop (LOOP-1, brief → The feedback loop):
 *   write → analyse → map proposals (you approve) + insights + prompt candidates
 *   → prompts join the library and calendar → today's prompt → write again.
 *
 * Step 1 `buildRequest` packs new entries and the compact map with short refs
 * and keeps the ref table locally. Step 2 is Claude (pasted today; a server
 * job later). Step 3 `applyReply` checks every quote word for word against the
 * entry it names, drops anything it can't verify, and files the rest.
 * Every entry written or edited since the last update is sent in full, private ones
 * included (Joe's choice, 2026-12-01). Binned entries are not sent.
 */

const PENDING_KEY = 'insights.pendingRequest';

export interface PendingRequest {
  id: string;
  createdAt: number;
  entries: Record<string, { id: string; revisionId: string | null; date: string }>;
  nodes: Record<string, string>;
  mapSummary: string;
}

export interface AnalysisRequest {
  format: 'journal-analysis-request';
  analyst: string;
  today: string;
  entries: { ref: string; date: string; prompt: string | null; text: string }[];
  map: string;
  promptRatings: { text: string; rating: 1 | -1 | null; skips: number; note: string | null }[];
  queued: string[];
  /** The next 14 days with no prompt planned, for Claude to plan onto (analyst v2). */
  freeDays: string[];
}

function cleanBody(body: string): string {
  return body
    .split('\n')
    .filter((l) => !isDividerLine(l))
    .join('\n')
    .trim();
}

/** Entries written or edited since they were last analysed. Oldest first, so the map catches up in order. */
export async function entriesToAnalyse(db: JournalDB): Promise<Entry[]> {
  const runs = await db.analysisRuns.toArray();
  const done = new Map<string, string | null>();
  for (const r of runs.sort((a, b) => a.createdAt - b.createdAt)) for (const [id, rev] of Object.entries(r.entries)) done.set(id, rev);
  const all = await db.entries.orderBy('originalDate').toArray();
  return all.filter((e) => !e.deletedAt && cleanBody(e.body) && (!done.has(e.id) || done.get(e.id) !== e.headRevisionId));
}

export async function buildRequest(db: JournalDB, now = new Date()): Promise<{ request: AnalysisRequest; pending: PendingRequest }> {
  const entries = await entriesToAnalyse(db);
  const nodes = await activeNodes(db);
  const summary = mapSummary(nodes);
  const prompts = await db.prompts.orderBy('order').toArray();
  const byId = new Map(prompts.map((p) => [p.id, p]));

  const pending: PendingRequest = { id: newId(), createdAt: now.getTime(), entries: {}, nodes: summary.refs, mapSummary: summary.text };
  const reqEntries = entries.map((e, i) => {
    const ref = `e${i + 1}`;
    pending.entries[ref] = { id: e.id, revisionId: e.headRevisionId, date: e.originalDate };
    return {
      ref,
      date: e.originalDate.slice(0, 10),
      prompt: e.promptId ? (byId.get(e.promptId)?.text ?? null) : null,
      text: cleanBody(e.body),
    };
  });
  const request: AnalysisRequest = {
    format: 'journal-analysis-request',
    analyst: ANALYST_VERSION,
    today: localDay(now),
    entries: reqEntries,
    map: summary.text,
    promptRatings: prompts
      .filter((p) => p.rating !== null || p.skipCount > 0 || p.feedback)
      .slice(-30)
      .map((p) => ({ text: p.text, rating: p.rating, skips: p.skipCount, note: p.feedback })),
    queued: prompts.filter((p) => p.status === 'queued').map((p) => p.text),
    freeDays: freeDays(prompts, localDay(now)),
  };
  await db.meta.put({ key: PENDING_KEY, value: pending });
  return { request, pending };
}

function freeDays(prompts: { scheduledFor?: string | null; status: string }[], today: string, count = 14): string[] {
  const taken = new Set(prompts.filter((p) => p.scheduledFor && p.status !== 'archived').map((p) => p.scheduledFor!));
  const out: string[] = [];
  for (let d = today; out.length < count; d = addDays(d, 1)) if (!taken.has(d)) out.push(d);
  return out;
}

export async function getPendingRequest(db: JournalDB): Promise<PendingRequest | null> {
  return ((await db.meta.get(PENDING_KEY))?.value as PendingRequest | undefined) ?? null;
}

// ---------- Step 3: check and file the reply ----------

/** Folds typography and spacing so a faithful quote matches even if quotes or dashes were retyped. */
export function normaliseForMatch(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/…/g, '...')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Brief → AI design: a quote not found word for word in its source is rejected. */
export function quoteIsVerbatim(quote: string, body: string): boolean {
  const q = normaliseForMatch(quote.replace(/^["'“‘]+|["'”’]+$/g, '').replace(/^\.{3}|\.{3}$/g, ''));
  return q.length >= 3 && normaliseForMatch(body).includes(q);
}

export interface ApplyReport {
  proposals: number;
  insights: number;
  echoes?: number;
  prompts: number;
  promptsSkipped: number;
  rejected: string[];
}

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Pulls the JSON object out of a pasted reply (Claude sometimes wraps it in a code block or a sentence). */
export function parseReply(raw: string): Raw {
  const t = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  const body = fenced ? fenced[1]! : t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error('That doesn’t look like Claude’s reply. Paste the whole JSON it gave you.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Expected a JSON object with map, insights and prompts.');
  return data as Raw;
}

const INSIGHT_KINDS: InsightKind[] = ['pattern', 'shift', 'question', 'idea'];

/**
 * How much one reply may add. A safety net against a runaway reply, not a quality
 * filter: the prompt asks for fewer, and every map idea still waits for your yes.
 * Raised 9 Dec 2026 (owner asked); the history import uses HISTORY_LIMITS.
 */
export interface ReplyLimits {
  map: number;
  insights: number;
  echoes: number;
  prompts: number;
}
export const REFRESH_LIMITS: ReplyLimits = { map: 25, insights: 10, echoes: 4, prompts: 14 };

export async function applyReply(db: JournalDB, rawReply: string, now = Date.now(), limits: ReplyLimits = REFRESH_LIMITS): Promise<ApplyReport> {
  const pending = await getPendingRequest(db);
  if (!pending) throw new Error('Make a file for Claude first (Save for Claude), then load Claude’s reply here.');
  const reply = parseReply(rawReply);
  const runId = newId();
  const rejected: string[] = [];

  // Entry bodies exactly as they were sent (the analysed revision when we still have it).
  const bodies = new Map<string, { id: string; body: string; date: string }>();
  for (const [ref, e] of Object.entries(pending.entries)) {
    const rev = e.revisionId ? await db.revisions.get(e.revisionId) : undefined;
    const entry = await db.entries.get(e.id);
    const body = rev?.body ?? entry?.body;
    if (body !== undefined) bodies.set(ref, { id: e.id, body, date: e.date });
  }
  const nodeId = (ref: unknown) => (typeof ref === 'string' ? pending.nodes[ref] : undefined);

  const checkQuotes = (list: unknown, what: string): Evidence[] => {
    const out: Evidence[] = [];
    for (const q of arr(list)) {
      const o = q as Raw;
      const ref = str(o?.entry);
      const quote = str(o?.quote);
      const src = ref ? bodies.get(ref) : undefined;
      if (!quote || !src) {
        rejected.push(`${what}: quote points at an entry that wasn’t sent`);
        continue;
      }
      if (!quoteIsVerbatim(quote, src.body)) {
        rejected.push(`${what}: “${quote.slice(0, 60)}” isn’t word for word in your entry`);
        continue;
      }
      out.push({ entryId: src.id, quote, date: src.date, runId });
    }
    return out;
  };

  const nodes = new Map((await db.mapNodes.bulkGet(Object.values(pending.nodes))).filter(Boolean).map((n) => [n!.id, n!]));
  const proposals: MapProposal[] = [];
  for (const item of arr(reply.map).slice(0, limits.map)) {
    const o = item as Raw;
    const action = str(o?.action);
    const reason = str(o?.reason) ?? '';
    const base = { id: newId(), runId, reason, status: 'pending' as const, createdAt: now, decidedAt: null, evidence: [] as Evidence[] };
    const target = nodeId(o?.node);
    const node = target ? nodes.get(target) : undefined;
    const label = str(o?.label);
    if (action === 'add') {
      if (!isNodeType(o.type) || !label) {
        rejected.push(`New node “${label ?? '?'}”: missing type or name`);
        continue;
      }
      const evidence = checkQuotes(o.quotes, `New node “${label}”`);
      if (!evidence.length) {
        rejected.push(`New node “${label}”: no quote could be verified, so it was left out`);
        continue;
      }
      const links = arr(o.links).map(nodeId).filter((x): x is string => !!x);
      proposals.push({ ...base, kind: 'add', type: o.type, label: label.slice(0, 80), note: str(o.note), links, evidence });
    } else if (action === 'evidence') {
      if (!node) {
        rejected.push('Evidence for an unknown node');
        continue;
      }
      const evidence = checkQuotes(o.quotes, `Evidence for “${node.label}”`);
      if (evidence.length) proposals.push({ ...base, kind: 'evidence', nodeId: node.id, evidence });
    } else if (action === 'link' || action === 'merge') {
      const other = nodeId(action === 'link' ? o.other : o.into);
      if (!node || !other || other === node.id) {
        rejected.push(`${action === 'link' ? 'Link' : 'Merge'} between unknown nodes`);
        continue;
      }
      if (action === 'merge' && node.locked) {
        rejected.push(`Merge of “${node.label}”: you edited it, so it stays as you left it`);
        continue;
      }
      proposals.push({ ...base, kind: action, nodeId: node.id, otherNodeId: other });
    } else if (action === 'rename' || action === 'retire') {
      if (!node || (action === 'rename' && !label)) {
        rejected.push(`${action === 'rename' ? 'Rename' : 'Retire'} of an unknown node`);
        continue;
      }
      if (node.locked) {
        rejected.push(`${action === 'rename' ? 'Rename' : 'Retire'} of “${node.label}”: you edited it, so it stays as you left it`);
        continue;
      }
      proposals.push({ ...base, kind: action, nodeId: node.id, label: label?.slice(0, 80) });
    } else {
      rejected.push(`Unknown map change “${action ?? '?'}”`);
    }
  }

  const insights: Insight[] = [];
  for (const item of arr(reply.insights).slice(0, limits.insights)) {
    const o = item as Raw;
    const text = str(o?.text);
    const kind = INSIGHT_KINDS.includes(o?.kind as InsightKind) ? (o.kind as InsightKind) : 'pattern';
    if (!text) continue;
    const evidence = checkQuotes(o.quotes, `Insight “${text.slice(0, 40)}”`);
    if (!evidence.length) {
      rejected.push(`Insight “${text.slice(0, 40)}…”: no quote could be verified, so it was left out`);
      continue;
    }
    insights.push({
      id: newId(),
      runId,
      kind,
      text,
      evidence,
      nodeIds: arr(o.nodes).map(nodeId).filter((x): x is string => !!x),
      status: 'new',
      createdAt: now,
    });
  }

  // ECHO-2: a few echoes a reply at most, each tied to a quote that checks out, with web sources only.
  let echoes = 0;
  for (const item of arr(reply.echoes).slice(0, limits.echoes)) {
    const o = item as Raw;
    const name = str(o?.name);
    const summary = str(o?.summary);
    if (!name || !summary) continue;
    const evidence = checkQuotes([o.quote], `Echo “${name}”`);
    if (!evidence.length) {
      rejected.push(`Echo “${name}”: the quote isn’t word for word, so it was left out`);
      continue;
    }
    const sources = arr(o.sources)
      .map((x) => x as Raw)
      .map((x) => ({ title: str(x?.title) ?? '', url: str(x?.url) ?? '' }))
      .filter((x) => x.title && /^https:\/\//.test(x.url))
      .slice(0, 3);
    const confidence = (['low', 'medium', 'high'] as const).find((c) => c === o.confidence) ?? 'low';
    insights.push({
      id: newId(),
      runId,
      kind: 'echo',
      text: summary,
      evidence,
      nodeIds: [],
      status: 'new',
      echo: { name: name.slice(0, 80), summary, why: str(o.why) ?? '', confidence, sources },
      createdAt: now,
    });
    echoes++;
  }

  const promptItems = arr(reply.prompts)
    .slice(0, limits.prompts)
    .map((x) => x as Raw)
    .filter((o) => str(o?.text))
    .map((o) => ({
      text: str(o.text)!,
      why: str(o.why),
      day: str(o.day),
      followUp: str(o.followUp),
      entries: arr(o.entries)
        .map((r) => (typeof r === 'string' ? bodies.get(r)?.id : undefined))
        .filter((x): x is string => !!x),
      nodes: arr(o.nodes).map(nodeId).filter((x): x is string => !!x),
    }));

  const origin = `insights ${new Date(now).toISOString().slice(0, 10)}`;
  const added = await importPrompts(db, promptItems, 'claude', origin, now);
  // Link each new prompt to the entries and nodes it grew out of (PRM-7).
  const fresh = await db.prompts.filter((p) => p.createdAt === now && p.origin === origin).toArray();
  for (const p of fresh) {
    const src = promptItems.find((i) => i.text === p.text);
    if (src) await db.prompts.update(p.id, { originEntryIds: src.entries, originNodeIds: src.nodes });
  }

  const run: AnalysisRun = {
    id: runId,
    createdAt: now,
    analystVersion: ANALYST_VERSION,
    entries: Object.fromEntries(Object.values(pending.entries).map((e) => [e.id, e.revisionId])),
    mapSummary: pending.mapSummary,
    counts: { proposals: proposals.length, insights: insights.length, prompts: added.added, rejected: rejected.length },
    rejected,
  };
  await db.transaction('rw', db.mapProposals, db.insights, db.analysisRuns, db.meta, async () => {
    await db.mapProposals.bulkAdd(proposals);
    await db.insights.bulkAdd(insights);
    await db.analysisRuns.add(run);
    await db.meta.delete(PENDING_KEY);
  });
  return { proposals: proposals.length, insights: insights.length - echoes, echoes, prompts: added.added, promptsSkipped: added.skipped, rejected };
}

/** PROG-4: insights and your own ideas, counted over time. */
export async function progressCounts(db: JournalDB): Promise<{ insights: number; ideas: number; nodes: number; runs: number }> {
  const [insights, ideas, nodes, runs] = await Promise.all([
    db.insights.filter((i) => i.status !== 'dismissed').count(),
    db.mapNodes.filter((n) => n.type === 'idea' && n.status === 'active').count() as Promise<number>,
    db.mapNodes.where('status').equals('active').count(),
    db.analysisRuns.count(),
  ]);
  // An echo you marked Mine is an idea you reached yourself (ECHO-2).
  const mine = await db.insights.filter((i) => i.status === 'mine').count();
  return { insights, ideas: ideas + mine, nodes, runs };
}

/**
 * RIT-1 Close, "One thing you noticed": the newest pattern, shift, question or
 * idea from your last Claude update (two weeks at most), with one quote.
 * Echoes stay on the Map. Never one you dismissed.
 */
export async function noticedForClose(db: JournalDB, now = Date.now()): Promise<Insight | null> {
  const since = now - 14 * 86_400_000;
  const rows = await db.insights.filter((i) => i.kind !== 'echo' && i.status !== 'dismissed' && i.createdAt >= since).toArray();
  rows.sort((a, b) => b.createdAt - a.createdAt);
  return rows[0] ?? null;
}

export async function setInsightStatus(db: JournalDB, id: string, status: Insight['status']): Promise<void> {
  await db.insights.update(id, { status });
}
