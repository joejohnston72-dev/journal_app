import type { JournalDB } from '../db/schema';
import { localDay } from '../prompts/library';
import { addDays } from '../prompts/schedule';
import { countWords } from '../session/record';
import { monthDays } from './calendar';

/**
 * PROG-1, PROG-2: the Progress view. Plain numbers for the last 7 days and
 * the month as quiet dots. Computed from what is stored, never stored itself.
 */

/** Pauses longer than this between saves don't count as writing time. */
export const WRITING_GAP_MS = 2 * 60_000;

export interface Week {
  writingMs: number;
  sittingMs: number;
  words: number;
}

/** Writing time from the revision history: each revision's span, plus short pauses between saves. */
export function writingTime(revs: { entryId: string; openedAt: number; savedAt: number }[]): number {
  const byEntry = new Map<string, { openedAt: number; savedAt: number }[]>();
  for (const r of revs) byEntry.set(r.entryId, [...(byEntry.get(r.entryId) ?? []), r]);
  let total = 0;
  for (const list of byEntry.values()) {
    list.sort((a, b) => a.openedAt - b.openedAt);
    list.forEach((r, i) => {
      total += Math.max(0, r.savedAt - r.openedAt);
      const prev = list[i - 1];
      if (prev) {
        const gap = r.openedAt - prev.savedAt;
        if (gap > 0 && gap <= WRITING_GAP_MS) total += gap;
      }
    });
  }
  return total;
}

export async function lastSevenDays(db: JournalDB, now = new Date()): Promise<Week> {
  const today = localDay(now);
  const from = addDays(today, -6);
  const inWeek = (day: string) => day >= from && day <= today;
  const start = new Date(`${from}T00:00`).getTime();

  const revs = await db.revisions.filter((r) => r.savedAt >= start).toArray();
  let words = 0;
  await db.entries.each((e) => {
    if (!e.deletedAt && inWeek(localDay(new Date(e.originalDate)))) words += countWords(e.body);
  });
  let sittingMs = 0;
  await db.sessions.each((s) => {
    if (inWeek(s.date)) sittingMs += (s.sitSeconds ?? 0) * 1000;
  });
  return { writingMs: writingTime(revs), sittingMs, words };
}

/** "1h 42m", "25m", "0m" */
export function duration(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

export type MonthCell = { day: string; n: number; state: 'kept' | 'missed' | 'today' | 'ahead' } | null;

/** The month, Monday first: kept mornings filled, past days quiet, today ringed, days ahead blank. */
export function monthDots(days: Set<string>, year: number, month: number, today: string): MonthCell[] {
  return monthDays(year, month).map((day) => {
    if (!day) return null;
    const n = Number(day.slice(8));
    if (days.has(day)) return { day, n, state: 'kept' };
    if (day === today) return { day, n, state: 'today' };
    return { day, n, state: day < today ? 'missed' : 'ahead' };
  });
}

const MILESTONES = [10, 25, 50, 100, 200, 365, 500, 1000];
const WORDS = new Map([[10, 'tenth'], [25, 'twenty-fifth'], [50, 'fiftieth'], [100, 'hundredth'], [200, 'two hundredth'], [365, '365th'], [500, 'five hundredth'], [1000, 'thousandth']]);

/** One quiet line when a page milestone was reached in the last week, else null. Never a badge. */
export function milestone(pageDays: string[], today: string): string | null {
  const sorted = [...pageDays].sort();
  const from = addDays(today, -6);
  for (const m of [...MILESTONES].reverse()) {
    const day = sorted[m - 1];
    if (day && day >= from && day <= today) {
      const when = day === today ? 'today' : `on ${new Date(`${day}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })}`;
      return `A quiet milestone ${when}: your ${WORDS.get(m)} page.`;
    }
  }
  return null;
}
