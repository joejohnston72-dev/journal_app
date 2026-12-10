import type { Entry, JournalDB, Prompt } from '../db/schema';
import { createEntry, moveToBin } from '../db/entries';
import { newId } from '../lib/id';
import { importPrompts, localDay } from '../prompts/library';
import { applyReply, normaliseForMatch, type ApplyReport, type PendingRequest, type ReplyLimits } from '../insights/loop';
import { HISTORY_INSTRUCTIONS } from './historyPrompt';

/**
 * IMP-1, IMP-3: bring past journals, therapy chats and the current prompt course
 * in through Claude (owner, 8 Dec 2026). Joe gives Claude his journal note and the
 * prompt from HISTORY_INSTRUCTIONS; Claude returns one daybook-history file (or
 * several parts). The app previews it, saves a backup, then adds entries with their
 * original dates, the rest of the course onto the calendar, and map/insight
 * suggestions through the same quote checks as Refresh with Claude.
 * Add-only: duplicates are skipped, and Undo moves the batch to the bin.
 */

export const HISTORY_FORMAT = 'daybook-history';
export const HISTORY_SOURCES = ['notes', 'therapy', 'claude', 'other'] as const;
export type HistorySource = (typeof HISTORY_SOURCES)[number];
export const SOURCE_LABEL: Record<HistorySource, string> = {
  notes: 'Notes',
  therapy: 'Therapy chat',
  claude: 'Claude chat',
  other: 'Other',
};

export interface HistoryEntry {
  ref: string;
  date: string;
  title: string;
  text: string;
  source: HistorySource;
  prompt: string | null;
  isPrivate: boolean;
}

export interface HistoryFile {
  part: number;
  parts: number;
  entries: HistoryEntry[];
  course: { text: string; why: string | null; day: string | null; followUp: string | null }[];
  /** Passed as-is to applyReply (quotes point at entry refs). */
  map: unknown[];
  insights: unknown[];
  echoes: unknown[];
}

export type EntryIssue = 'duplicate' | 'repeat' | 'bad-date' | 'future' | 'empty' | 'changed';

export interface PreviewRow extends HistoryEntry {
  issues: EntryIssue[];
  /** Ticked by default unless it would add nothing (duplicate, repeat, empty) or has no usable date. */
  include: boolean;
}

export interface HistoryBatch {
  id: string;
  at: number;
  label: string;
  entryIds: string[];
  promptIds: string[];
  runId: string | null;
  undoneAt: number | null;
}

/** Years of writing deserve a bigger map than one week's refresh. Per file (or part). */
export const HISTORY_LIMITS: ReplyLimits = { map: 80, insights: 30, echoes: 10, prompts: 0 };

const BATCHES_KEY = 'imports.batches';
const PENDING_KEY = 'insights.pendingRequest';
const MAX_BYTES = 25_000_000;

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function readHistoryFile(file: Blob): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error('That file is too big. Ask Claude to split it into parts.');
  return file.text();
}

/** Pulls the daybook-history JSON out of a file or pasted reply. Throws in plain English. */
export function parseHistory(raw: string): HistoryFile {
  const t = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  const body = t.startsWith('{') ? t : fenced ? fenced[1]! : t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  let data: Raw;
  try {
    data = JSON.parse(body) as Raw;
  } catch {
    throw new Error('That doesn’t look like Claude’s history file. Load the daybook-history file Claude made.');
  }
  if (!data || typeof data !== 'object' || data.format !== HISTORY_FORMAT) {
    throw new Error('That isn’t a history file. Use the prompt under “Bringing in your old journal?” in Settings so Claude makes the right kind.');
  }
  const seenRefs = new Set<string>();
  const entries: HistoryEntry[] = [];
  arr(data.entries).forEach((x, i) => {
    const o = (x ?? {}) as Raw;
    const text = typeof o.text === 'string' ? o.text.replace(/\r\n/g, '\n').trim() : '';
    let ref = str(o.ref) ?? `h${i + 1}`;
    if (seenRefs.has(ref)) ref = `${ref}-${i + 1}`;
    seenRefs.add(ref);
    const source = HISTORY_SOURCES.includes(o.source as HistorySource) ? (o.source as HistorySource) : 'other';
    entries.push({
      ref,
      date: str(o.date)?.slice(0, 10) ?? '',
      title: (str(o.title) ?? '').slice(0, 120),
      text,
      source,
      prompt: str(o.prompt),
      isPrivate: o.private === true,
    });
  });
  const course = arr(data.course)
    .map((x) => (x ?? {}) as Raw)
    .filter((o) => str(o.text))
    .map((o) => ({ text: str(o.text)!, why: str(o.why), day: str(o.day), followUp: str(o.followUp) }));
  const part = Number(data.part) || 1;
  return {
    part,
    parts: Math.max(Number(data.parts) || 1, part),
    entries,
    course,
    map: arr(data.map),
    insights: arr(data.insights),
    echoes: arr(data.echoes),
  };
}

function validDay(d: string): boolean {
  if (!DAY.test(d)) return false;
  const t = new Date(d + 'T12:00:00Z');
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d && d >= '1900-01-01';
}

/**
 * Checks each entry before anything is saved: already in Daybook, repeated in the
 * file, missing or future date, and (when the original note is given) whether
 * Claude kept a Notes entry word for word.
 */
export async function previewHistory(db: JournalDB, file: HistoryFile, originals: string[] = [], today = localToday()): Promise<PreviewRow[]> {
  const existing = await db.entries.filter((e) => !e.deletedAt).toArray();
  const have = new Set(existing.map((e) => normaliseForMatch(e.body)));
  const orig = originals.map(normaliseForMatch).filter(Boolean);
  const inFile = new Set<string>();
  return file.entries.map((e) => {
    const issues: EntryIssue[] = [];
    const key = normaliseForMatch(e.text);
    if (!key) issues.push('empty');
    else if (have.has(key)) issues.push('duplicate');
    else if (inFile.has(key)) issues.push('repeat');
    inFile.add(key);
    if (!validDay(e.date)) issues.push('bad-date');
    else if (e.date > today) issues.push('future');
    if (key && orig.length && e.source === 'notes' && !orig.some((o) => o.includes(key))) issues.push('changed');
    const blocking = issues.some((i) => i === 'empty' || i === 'duplicate' || i === 'repeat' || i === 'bad-date');
    return { ...e, issues, include: !blocking };
  });
}

export interface HistoryReport {
  batchId: string;
  entries: number;
  answered: number;
  course: number;
  courseSkipped: number;
  analysis: ApplyReport | null;
}

/**
 * Adds the ticked rows. Nothing is overwritten: entries are new rows, prompts go
 * through the add-only importer, and map ideas land in the Map inbox for a yes/no.
 * A Refresh file already sent to Claude is kept and put back afterwards.
 */
export async function applyHistory(db: JournalDB, file: HistoryFile, rows: PreviewRow[], now = Date.now()): Promise<HistoryReport> {
  const chosen = rows.filter((r) => r.include && r.text && validDay(r.date));
  const batchId = newId();
  const stamp = new Date(now).toISOString().slice(0, 10);
  const label = `History ${stamp}${file.parts > 1 ? `, part ${file.part} of ${file.parts}` : ''}`;
  const entryIds: string[] = [];
  const promptIds: string[] = [];
  const refs: PendingRequest['entries'] = {};
  let answered = 0;

  for (const r of chosen) {
    let promptId: string | null = null;
    if (r.prompt) {
      const p = await answeredPrompt(db, r.prompt, r.date, now);
      promptId = p.id;
      if (p.created) promptIds.push(p.id);
      answered++;
    }
    const originalDate = new Date(`${r.date}T12:00:00`).toISOString();
    const e = await createEntry(
      db,
      { body: r.text, title: r.title || undefined, kind: 'import', source: `${SOURCE_LABEL[r.source]} · ${label}`, originalDate, isPrivate: r.isPrivate, promptId },
      now,
    );
    entryIds.push(e.id);
    refs[r.ref] = { id: e.id, revisionId: e.headRevisionId, date: originalDate };
  }

  // Entries already in Daybook (skipped as duplicates) still anchor the map and insights,
  // so re-importing the same file after a reinstall brings the map back. Nothing about them changes.
  const byText = new Map<string, Entry>();
  for (const e of await db.entries.filter((x) => !x.deletedAt).toArray()) byText.set(normaliseForMatch(e.body), e);
  for (const r of rows) {
    if (refs[r.ref] || !r.issues.includes('duplicate')) continue;
    const e = byText.get(normaliseForMatch(r.text));
    if (!e) continue;
    refs[r.ref] = { id: e.id, revisionId: e.headRevisionId, date: e.originalDate };
    // Its answered prompt went with the reinstall: put it back under the id the entry still points to.
    if (r.prompt && e.promptId && !(await db.prompts.get(e.promptId)) && validDay(r.date)) {
      await answeredPrompt(db, r.prompt, r.date, now, e.promptId);
    }
  }

  // The rest of the course: one prompt a day after what's already planned (PRM-1).
  const origin = `course ${stamp}`;
  const before = new Set((await db.prompts.toArray()).map((p) => p.id));
  const course = await importPrompts(db, file.course, 'claude', origin, now);
  for (const p of await db.prompts.toArray()) if (!before.has(p.id)) promptIds.push(p.id);

  // Map, insights and echoes: same quote checks as Refresh with Claude, against these entries only.
  let analysis: ApplyReport | null = null;
  let runId: string | null = null;
  if (Object.keys(refs).length) {
    const saved = await db.meta.get(PENDING_KEY);
    const pending: PendingRequest = { id: newId(), createdAt: now, entries: refs, nodes: {}, mapSummary: '' };
    await db.meta.put({ key: PENDING_KEY, value: pending });
    try {
      // Re-importing never doubles up: skip map ideas, insights and echoes Daybook already has.
      const labels = new Set([...(await db.mapNodes.toArray()).map((n) => n.label), ...(await db.mapProposals.toArray()).map((p) => p.label ?? '')].map(norm));
      const known = await db.insights.toArray();
      const texts = new Set(known.map((i) => norm(i.text)));
      const echoNames = new Set(known.map((i) => norm(i.echo?.name ?? '')));
      const field = (o: unknown, k: string) => norm(String((o as Record<string, unknown> | null)?.[k] ?? ''));
      const map = (file.map as unknown[]).filter((m) => field(m, 'action') !== 'add' || !labels.has(field(m, 'label')));
      const insights = (file.insights as unknown[]).filter((i) => !texts.has(field(i, 'text')));
      const echoes = (file.echoes as unknown[]).filter((e) => !echoNames.has(field(e, 'name')));
      analysis = await applyReply(db, JSON.stringify({ map, insights, echoes, prompts: [] }), now, HISTORY_LIMITS);
      runId = (await db.analysisRuns.filter((r) => r.createdAt === now && Object.keys(r.entries).includes(Object.values(refs)[0]!.id)).first())?.id ?? null;
    } finally {
      if (saved) await db.meta.put(saved);
      else await db.meta.delete(PENDING_KEY);
    }
  }

  const batch: HistoryBatch = { id: batchId, at: now, label, entryIds, promptIds, runId, undoneAt: null };
  await db.meta.put({ key: BATCHES_KEY, value: [...(await historyBatches(db)), batch] });
  return { batchId, entries: entryIds.length, answered, course: course.added, courseSkipped: course.skipped, analysis };
}

/** A course prompt Joe already answered: reuse it if it's in the library, else add it as answered on that day. */
async function answeredPrompt(db: JournalDB, text: string, day: string, now: number, id = newId()): Promise<{ id: string; created: boolean }> {
  const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const found = await db.prompts.filter((p) => p.text.toLowerCase().replace(/\s+/g, ' ').trim() === key).first();
  if (found) return { id: found.id, created: false };
  const order = ((await db.prompts.orderBy('order').last())?.order ?? 0) + 1;
  const p: Prompt = {
    id,
    text: text.trim(),
    why: null,
    source: 'claude',
    origin: 'course (answered before Daybook)',
    status: 'answered',
    order,
    createdAt: now,
    servedOn: day,
    scheduledFor: null,
    answeredAt: new Date(`${day}T12:00:00`).getTime(),
    skipCount: 0,
    rating: null,
    feedback: null,
  };
  await db.prompts.add(p);
  return { id: p.id, created: true };
}

export async function historyBatches(db: JournalDB): Promise<HistoryBatch[]> {
  const v = (await db.meta.get(BATCHES_KEY))?.value;
  return Array.isArray(v) ? (v as HistoryBatch[]) : [];
}

/**
 * Undo = bin, never delete. Entries go to the bin (restorable), prompts not yet
 * answered are archived, and map ideas / insights still waiting are set aside.
 * Anything you already accepted or wrote stays.
 */
export async function undoHistory(db: JournalDB, batchId: string, now = Date.now()): Promise<{ entries: number; prompts: number }> {
  const batches = await historyBatches(db);
  const b = batches.find((x) => x.id === batchId);
  if (!b || b.undoneAt) return { entries: 0, prompts: 0 };
  let entries = 0;
  for (const id of b.entryIds) {
    const e = await db.entries.get(id);
    if (e && !e.deletedAt) {
      await moveToBin(db, id, now);
      entries++;
    }
  }
  let prompts = 0;
  for (const id of b.promptIds) {
    const p = await db.prompts.get(id);
    if (p && (p.status === 'queued' || p.status === 'served')) {
      await db.prompts.update(id, { status: 'archived' });
      prompts++;
    }
  }
  if (b.runId) {
    await db.mapProposals.filter((p) => p.runId === b.runId && p.status === 'pending').modify({ status: 'rejected', decidedAt: now });
    await db.insights.filter((i) => i.runId === b.runId && i.status === 'new').modify({ status: 'dismissed' });
  }
  await db.meta.put({ key: BATCHES_KEY, value: batches.map((x) => (x.id === batchId ? { ...x, undoneAt: now } : x)) });
  return { entries, prompts };
}

/** The ready-made prompt, with today's date so Claude can plan the course from tomorrow. */
export function historyPromptText(today = localToday()): string {
  return HISTORY_INSTRUCTIONS.replace('{{TODAY}}', today);
}

const localToday = () => localDay(new Date());

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}
