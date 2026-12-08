import type { JournalDB } from '../db/schema';
import { localDay } from '../prompts/library';
import { entriesToAnalyse } from './loop';

/**
 * LOOP-1: when Today suggests updating the map. The loop is manual (copy and
 * paste with Claude), so Today offers it quietly when it would help:
 * enough new writing, a week since the last update, or prompts running low.
 */
export const DUE_ENTRIES = 5;
export const DUE_DAYS = 7;
export const LOW_PROMPT_DAYS = 3;

export interface LoopStatus {
  /** Entries written or edited since the map last updated. */
  waiting: number;
  /** Planned prompts from today on. */
  promptDaysLeft: number;
  /** Last day with a planned prompt, or null. */
  plannedUntil: string | null;
  daysSinceRun: number | null;
  due: boolean;
}

export function isDue(s: Omit<LoopStatus, 'due'>): boolean {
  // Running out of planned prompts is always worth a refresh, even with nothing new written (owner, 8 Dec 2026).
  if (s.promptDaysLeft <= LOW_PROMPT_DAYS) return true;
  if (s.waiting === 0) return false;
  return s.waiting >= DUE_ENTRIES || s.promptDaysLeft <= LOW_PROMPT_DAYS || s.daysSinceRun === null || s.daysSinceRun >= DUE_DAYS;
}

export async function loopStatus(db: JournalDB, now = new Date()): Promise<LoopStatus> {
  const today = localDay(now);
  const [waiting, planned, last] = await Promise.all([
    entriesToAnalyse(db).then((e) => e.length),
    db.prompts.where('scheduledFor').aboveOrEqual(today).filter((p) => p.status === 'queued' || p.scheduledFor === today).toArray(),
    db.analysisRuns.orderBy('createdAt').last(),
  ]);
  const days = planned.map((p) => p.scheduledFor!).sort();
  const base = {
    waiting,
    promptDaysLeft: days.length,
    plannedUntil: days.at(-1) ?? null,
    daysSinceRun: last ? Math.floor((now.getTime() - last.createdAt) / 86_400_000) : null,
  };
  return { ...base, due: isDue(base) };
}

/** The one line Today shows when a refresh would help. Calm, no counts to chase. */
export function refreshLine(s: LoopStatus, now = new Date()): string {
  if (s.promptDaysLeft === 0) return 'Your planned prompts have run out. Time to refresh with Claude.';
  if (s.promptDaysLeft <= LOW_PROMPT_DAYS && s.plannedUntil) {
    const until = new Date(s.plannedUntil + 'T12:00');
    const day = s.plannedUntil === localDay(now) ? 'today' : `on ${until.toLocaleDateString(undefined, { weekday: 'long' })}`;
    return `Your planned prompts run out ${day}. Time to refresh with Claude.`;
  }
  return `${s.waiting} new ${s.waiting === 1 ? 'entry' : 'entries'} for Claude to read. Time to refresh.`;
}
