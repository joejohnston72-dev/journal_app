import Dexie, { type EntityTable } from 'dexie';

/**
 * Local copy (IndexedDB via Dexie). Mirrors supabase/migrations so a native
 * app can sync to the same tables later. Booleans used in indexes are 0 | 1
 * because IndexedDB cannot index booleans.
 *
 * Never-lose rules (brief → Architecture):
 *  - entries are never hard-deleted; the bin is `deletedAt`.
 *  - revisions are append-only; a revision is frozen (`sealed`) once it has
 *    been offered to the server and is never changed after that.
 */

export type EntryKind = 'text' | 'quick' | 'voice' | 'photo' | 'scan' | 'import';

export interface Conflict {
  /** Server head that diverged from ours. Both versions are kept. */
  theirRevisionId: string;
  detectedAt: number;
}

export interface Entry {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** The day the entry is about; imports keep their original date. ISO string. */
  originalDate: string;
  title: string;
  titleSource: 'auto' | 'user';
  body: string;
  kind: EntryKind;
  source: string | null;
  isPrivate: boolean;
  promptId: string | null;
  sessionId: string | null;
  /** Set = in the bin. The bin never empties itself. */
  deletedAt: number | null;
  /** Latest local revision. */
  headRevisionId: string | null;
  /** Latest revision the server has confirmed as head. */
  baseRevisionId: string | null;
  /** 1 = has changes the server has not confirmed ("not backed up"). */
  dirty: 0 | 1;
  conflict: Conflict | null;
  /** Entry tracker, set once when the entry is created. Unindexed: no schema change. Older entries have none. */
  stamp?: EntryStamp;
}

/** Entry number, ISO week and date, kept with each entry (owner, 10 Dec 2026). */
export interface EntryStamp {
  /** 1 = first entry ever; counts every entry, bin included, so numbers never shift. */
  number: number;
  isoWeek: number;
  isoYear: number;
  /** e.g. "Thursday". */
  weekday: string;
  /** Local day, YYYY-MM-DD. */
  day: string;
  year: number;
}

export interface Revision {
  id: string;
  entryId: string;
  parentId: string | null;
  /** Second parent, set when a conflict is resolved. */
  mergeParentId: string | null;
  title: string;
  body: string;
  /** When this revision was first written. */
  openedAt: number;
  /** Last write to this revision (only changes while unsealed). */
  savedAt: number;
  deviceId: string;
  /** 1 = has been offered to the server; content frozen forever. */
  sealed: 0 | 1;
  /** 1 = server confirmed it holds this revision. */
  synced: 0 | 1;
}

export type PromptSource = 'reminders' | 'claude' | 'own' | 'starter';
/** queued → served (shown on Today) → answered. Skip sends it back to queued. Never deleted (PRM-4). */
export type PromptStatus = 'queued' | 'served' | 'answered' | 'archived';

export interface Prompt {
  id: string;
  text: string;
  /** One line: why this prompt (PRM-7). */
  why: string | null;
  source: PromptSource;
  /** Free-form origin label, e.g. the Reminders list it came from or the batch it was generated in. */
  origin: string | null;
  status: PromptStatus;
  /** Queue position; lower comes first (PRM-5). */
  order: number;
  createdAt: number;
  /** Local day (YYYY-MM-DD) it was put on Today. */
  servedOn: string | null;
  /** Day this prompt is planned for (local YYYY-MM-DD); one prompt per day. Added in schema v3. */
  scheduledFor?: string | null;
  answeredAt: number | null;
  skipCount: number;
  /** Per-prompt feedback (PRM-3): 1 = helpful, -1 = not for me. */
  rating: 1 | -1 | null;
  feedback: string | null;
  /** ECHO-1: one question back, shown on Reflect after you write to this prompt. From Claude's reply (analyst v2). Unindexed: no schema change. */
  followUp?: string | null;
  /** Entries this prompt grew out of (PRM-7, LOOP-1). Set by the insights loop. */
  originEntryIds?: string[];
  /** Map nodes this prompt follows up (MAP-4). */
  originNodeIds?: string[];
  /** First wording, kept when the prompt is edited on the calendar (PRM-5). Unindexed. */
  originalText?: string | null;
  /** Day it was answered outside the app (PRM-5). Unindexed. */
  answeredOutside?: string | null;
  /** Where a removed (archived) prompt was planned, and its status then, so Undo can put it back. Unindexed. */
  removedFrom?: string | null;
  removedStatus?: PromptStatus | null;
}

export interface Session {
  id: string;
  /** Local day, YYYY-MM-DD. */
  date: string;
  createdAt: number;
  promptId: string | null;
  entryId: string | null;
  /** 1–5, how the session felt. */
  rating: number | null;
  note: string | null;
  /** RIT-1: a full morning session (Arrive → Close). Older rows are session ratings only. Unindexed: no schema change. */
  kind?: 'morning';
  /** Minutes chosen under "How long have you got?". */
  lengthMin?: number;
  /** Stage reached so far, so a session left halfway can be seen as such. */
  stage?: string;
  /** Seconds actually sat in Meditate (RIT-2). */
  sitSeconds?: number;
  /** Sat in Medito rather than with the timer. */
  guided?: boolean;
  /** Words written this session, for Close. */
  words?: number;
  /** Close: "How do you feel?" */
  feeling?: string | null;
  /** Close: one intention for the day. */
  intention?: string | null;
  /** Paper-first morning: written in the notebook, timed here. Minutes on paper. */
  paperMinutes?: number;
  completedAt?: number | null;
  /** Home's path (owner, 17 Dec 2026): which came first. Unindexed: no schema change. */
  firstPath?: 'journal' | 'meditate';
  /** MED-1 check-in before the sit, and what it recommended. */
  checkIn?: { feel: string | null; attention: string | null; want: string | null } | null;
  practice?: string | null;
  /** The breath guided before the sit, and seconds spent on it. */
  breathId?: string | null;
  breathSeconds?: number;
  /** MED-1: after the sit, compared with before. */
  sitRating?: 'better' | 'same' | 'worse' | null;
}

/** MAP-1 node types (brief → Mind map). `person` is opt-in. */
export type NodeType = 'theme' | 'value' | 'belief' | 'goal' | 'question' | 'idea' | 'pattern' | 'framework' | 'person';

/** MAP-3: an exact quote from an entry, with its date. No AI node exists without one. */
export interface Evidence {
  entryId: string;
  quote: string;
  /** The entry's originalDate. */
  date: string;
  /** Analysis run that found it; null = added by you. */
  runId: string | null;
}

export interface MapNode {
  id: string;
  type: NodeType;
  label: string;
  /** One line in your words or Claude's, optional. */
  note: string | null;
  evidence: Evidence[];
  /** Related node ids (undirected edges). */
  links: string[];
  /** Retired nodes stay forever (never deleted); merged ones point at the survivor. */
  status: 'active' | 'retired';
  mergedInto: string | null;
  /** 1 = you edited it; AI proposals can no longer change it (MAP-2). */
  locked: 0 | 1;
  createdBy: 'ai' | 'you';
  createdAt: number;
  updatedAt: number;
  /** MAP timeline: what happened to this node, oldest first. */
  history: { at: number; what: string }[];
}

export type ProposalKind = 'add' | 'evidence' | 'link' | 'rename' | 'merge' | 'retire';

/** Claude proposes, you decide (Map inbox). Kept forever, whatever the decision. */
export interface MapProposal {
  id: string;
  runId: string;
  kind: ProposalKind;
  /** add: new node. */
  type?: NodeType;
  label?: string;
  note?: string | null;
  /** evidence / link / rename / merge / retire: the node(s) it is about. */
  nodeId?: string;
  otherNodeId?: string;
  /** add: existing nodes to link the new one to. */
  links?: string[];
  evidence: Evidence[];
  reason: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: number;
  decidedAt: number | null;
}

export type InsightKind = 'pattern' | 'idea' | 'question' | 'shift' | 'echo';

/** ECHO-2: a framework or thinker your words echo (analyst v3). Sources come from Claude and are shown for you to check. */
export interface Echo {
  name: string;
  summary: string;
  why: string;
  confidence: 'low' | 'medium' | 'high';
  sources: { title: string; url: string }[];
}

/** PROG-4 / MAP-5: something the analysis noticed, with the words it came from. */
export interface Insight {
  id: string;
  runId: string;
  kind: InsightKind;
  text: string;
  evidence: Evidence[];
  nodeIds: string[];
  /** mine = you got there yourself (ECHO-2): logged as your idea, with the echo kept as prior art. */
  status: 'new' | 'kept' | 'dismissed' | 'mine';
  /** Only for kind 'echo'. Unindexed: no schema change. */
  echo?: Echo;
  createdAt: number;
}

/** MAP-4: one pass of the loop, with exactly what was sent, so Settings can show it. */
export interface AnalysisRun {
  id: string;
  createdAt: number;
  analystVersion: string;
  /** Entry id → revision id analysed, so an edited entry is analysed again. */
  entries: Record<string, string | null>;
  /** The compact map summary the analyst read. */
  mapSummary: string;
  counts: { proposals: number; insights: number; prompts: number; rejected: number };
  rejected: string[];
}

export interface Meta {
  key: string;
  value: unknown;
}

export class JournalDB extends Dexie {
  entries!: EntityTable<Entry, 'id'>;
  revisions!: EntityTable<Revision, 'id'>;
  meta!: EntityTable<Meta, 'key'>;
  prompts!: EntityTable<Prompt, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  mapNodes!: EntityTable<MapNode, 'id'>;
  mapProposals!: EntityTable<MapProposal, 'id'>;
  insights!: EntityTable<Insight, 'id'>;
  analysisRuns!: EntityTable<AnalysisRun, 'id'>;

  constructor(name = 'journal') {
    super(name);
    // Schema changes: add a new version(n) block, never edit an old one.
    // Every upgrade must be preceded by a snapshot (see backup/snapshot.ts) and covered by a test.
    this.version(1).stores({
      entries: 'id, originalDate, updatedAt, dirty, deletedAt',
      revisions: 'id, entryId, [entryId+openedAt], synced',
      meta: 'key',
    });
    // v2: prompt library (PRM-1/3/4/6/7) and session ratings. Adds tables only; existing data untouched.
    this.version(2).stores({
      prompts: 'id, status, order, servedOn, source',
      sessions: 'id, date, promptId',
    });
    // v3: map prompts to days (PRM-1/5). Adds an index and fills it; no text is changed.
    this.version(3)
      .stores({ prompts: 'id, status, order, servedOn, source, scheduledFor' })
      .upgrade(async (tx) => {
        const table = tx.table('prompts');
        const all = (await table.toArray()) as Prompt[];
        const today = localDayOf(new Date());
        const taken = new Set<string>();
        for (const p of all) {
          if (p.servedOn && p.status !== 'queued') {
            taken.add(p.servedOn);
            await table.update(p.id, { scheduledFor: p.servedOn });
          }
        }
        let day = today;
        for (const p of all.filter((x) => x.status === 'queued').sort((a, b) => a.order - b.order)) {
          while (taken.has(day)) day = nextDay(day);
          taken.add(day);
          await table.update(p.id, { scheduledFor: day });
        }
      });
    // v4: mind map, insights and the analysis loop (LOOP-1, MAP-1..5, PROG-4). Adds tables only.
    this.version(4).stores({
      mapNodes: 'id, type, status, updatedAt',
      mapProposals: 'id, status, runId, createdAt',
      insights: 'id, kind, status, createdAt, runId',
      analysisRuns: 'id, createdAt',
    });
  }
}

function localDayOf(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
}

export const db = new JournalDB();
