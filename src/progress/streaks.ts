import type { JournalDB } from '../db/schema';
import { localDay } from '../prompts/library';

/**
 * PROG-1: a calm streak with grace days. Computed from what is stored
 * (entries and sessions), never stored itself (brief → Data model).
 *
 * Rules:
 *  - A day counts when it has a non-empty entry that is not in the bin, or a session.
 *  - Today never breaks the streak: until the day is over it is simply "not yet".
 *  - Grace: one missed day on its own is bridged. Two missed days in a row end the streak.
 *  - The streak's length is the number of days written, not calendar days.
 */

export const GRACE_DAYS = 1;

export interface Streak {
  /** Days written in the current streak. 0 = none running. */
  current: number;
  /** Longest streak ever, by the same rules. */
  longest: number;
  /** Missed days bridged in the current streak. */
  graceUsed: number;
  writtenToday: boolean;
  /** Last 7 days, oldest first, for the quiet dots on Today. */
  week: { day: string; written: boolean }[];
}

function shift(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return localDay(new Date(y!, m! - 1, d! + n, 12));
}

/** Local days that count toward the streak. */
export async function writtenDays(db: JournalDB): Promise<Set<string>> {
  const days = new Set<string>();
  await db.entries.each((e) => {
    if (!e.deletedAt && e.body.trim()) days.add(localDay(new Date(e.originalDate)));
  });
  // A morning counts if you wrote (on screen or on paper) or sat (one ritual streak). A morning session left before sitting counts only through its writing.
  await db.sessions.each((s) => {
    if (s.kind !== 'morning' || (s.sitSeconds ?? 0) > 0 || (s.paperMinutes ?? 0) > 0) days.add(s.date);
  });
  return days;
}

/** Pure streak maths over a set of local days. */
export function computeStreak(days: Set<string>, today: string): Streak {
  const writtenToday = days.has(today);

  // Current: walk back from today (or yesterday, if today is still open).
  let current = 0;
  let graceUsed = 0;
  let gap = 0;
  let pendingGrace = 0;
  for (let d = writtenToday ? today : shift(today, -1); ; d = shift(d, -1)) {
    if (days.has(d)) {
      current++;
      graceUsed += pendingGrace;
      pendingGrace = 0;
      gap = 0;
    } else {
      gap++;
      if (gap > GRACE_DAYS) break;
      pendingGrace++;
    }
  }

  // Longest: one pass over the sorted days.
  const sorted = [...days].filter((d) => d <= today).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev !== null && d <= shift(prev, GRACE_DAYS + 1) ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }

  const week = Array.from({ length: 7 }, (_, i) => {
    const day = shift(today, i - 6);
    return { day, written: days.has(day) };
  });
  return { current, longest: Math.max(longest, current), graceUsed, writtenToday, week };
}

export async function getStreak(db: JournalDB, now = new Date()): Promise<Streak> {
  return computeStreak(await writtenDays(db), localDay(now));
}

/** Plain, warm copy. Never guilt-trips (brief → Calm UI rule 9). */
export function streakLine(s: Streak): string {
  if (s.current === 0) return s.longest > 0 ? 'Welcome back. Any day is a good day to begin again.' : 'Your days of writing will gather here.';
  const days = `${s.current} ${s.current === 1 ? 'day' : 'days'} of writing`;
  return s.writtenToday ? days : `${days}. Today is still open.`;
}
