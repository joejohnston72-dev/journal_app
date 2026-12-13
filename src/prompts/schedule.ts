import type { JournalDB, Prompt } from '../db/schema';

/**
 * Date → prompt mapping (PRM-1, PRM-5). Each prompt has at most one day
 * (`scheduledFor`, local YYYY-MM-DD) and each day has at most one prompt.
 * This is the model the calendar and streaks build on: read with
 * `promptsInRange`, move with `movePrompt`.
 */

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + n));
  return dt.toISOString().slice(0, 10);
}

export async function promptForDay(db: JournalDB, day: string): Promise<Prompt | undefined> {
  return db.prompts.where('scheduledFor').equals(day).filter((p) => p.status !== 'archived').first();
}

/** Every scheduled prompt from `from` to `to` inclusive, keyed by day. */
export async function promptsInRange(db: JournalDB, from: string, to: string): Promise<Map<string, Prompt>> {
  const rows = await db.prompts.where('scheduledFor').between(from, to, true, true).toArray();
  return new Map(rows.filter((p) => p.status !== 'archived').map((p) => [p.scheduledFor!, p]));
}

async function takenDays(db: JournalDB): Promise<Set<string>> {
  const rows = await db.prompts.where('scheduledFor').above('').toArray();
  return new Set(rows.filter((p) => p.status !== 'archived').map((p) => p.scheduledFor!));
}

/**
 * Gives every queued prompt without a day the next free days on or after
 * `from`, in queue order. Returns how many were scheduled.
 */
export async function scheduleUnscheduled(db: JournalDB, from: string): Promise<number> {
  return db.transaction('rw', db.prompts, async () => {
    const taken = await takenDays(db);
    const todo = (await db.prompts.orderBy('order').toArray()).filter((p) => p.status === 'queued' && !p.scheduledFor);
    let day = from;
    for (const p of todo) {
      while (taken.has(day)) day = addDays(day, 1);
      taken.add(day);
      await db.prompts.update(p.id, { scheduledFor: day });
    }
    return todo.length;
  });
}

/**
 * PRM-5: put a prompt on a day. If another prompt already has that day they
 * swap, so there is still one prompt per day.
 */
export async function movePrompt(db: JournalDB, id: string, day: string): Promise<void> {
  await db.transaction('rw', db.prompts, async () => {
    const p = await db.prompts.get(id);
    if (!p || p.scheduledFor === day) return;
    const other = await promptForDay(db, day);
    if (other) await db.prompts.update(other.id, { scheduledFor: p.scheduledFor ?? null });
    await db.prompts.update(id, { scheduledFor: day });
  });
}

/**
 * PRM-6 skip: the prompt goes to the end of the plan and every later queued
 * prompt moves up a day, so tomorrow's prompt is served today.
 */
export async function skipDay(db: JournalDB, id: string, today: string): Promise<void> {
  await db.transaction('rw', db.prompts, async () => {
    const p = await db.prompts.get(id);
    if (!p) return;
    const later = (await db.prompts.where('scheduledFor').aboveOrEqual(today).sortBy('scheduledFor')).filter(
      (x) => x.id !== id && x.status === 'queued',
    );
    let day = p.scheduledFor && p.scheduledFor >= today ? p.scheduledFor : today;
    for (const x of later) {
      const next = day;
      day = x.scheduledFor!;
      await db.prompts.update(x.id, { scheduledFor: next });
    }
    // `day` is now the slot freed by the last prompt that moved up; with none, it is the skipped day itself.
    const end = later.length ? day : addDays(day, 1);
    await db.prompts.update(id, { status: 'queued', servedOn: null, skipCount: p.skipCount + 1, scheduledFor: end });
  });
}

/**
 * PRM-1 carry forward (owner, 13 Dec 2026): a prompt only moves on once it is
 * answered, never just because the date changed. If the earliest unanswered
 * prompt is planned for a day before `today` (shown but not answered, or the
 * app wasn't opened), it becomes today's prompt and every later unanswered
 * prompt slides forward by the same number of days, keeping its order and one
 * prompt per day. Answered and archived prompts keep their day, so history
 * never changes. Returns how many prompts moved.
 */
export async function carryForward(db: JournalDB, today: string): Promise<number> {
  return db.transaction('rw', db.prompts, async () => {
    const all = await db.prompts.where('scheduledFor').above('').toArray();
    const open = all
      .filter((p) => p.status === 'queued' || p.status === 'served')
      .sort((a, b) => (a.scheduledFor! < b.scheduledFor! ? -1 : a.scheduledFor! > b.scheduledFor! ? 1 : a.order - b.order));
    const first = open[0];
    if (!first || first.scheduledFor! >= today) return 0;
    const fixed = new Set(all.filter((p) => p.status === 'answered' || p.status === 'archived').map((p) => p.scheduledFor!));
    const gap = daysBetween(first.scheduledFor!, today);
    let last = '';
    for (const p of open) {
      let day = addDays(p.scheduledFor!, gap);
      if (day <= last) day = addDays(last, 1);
      while (fixed.has(day)) day = addDays(day, 1);
      last = day;
      // A carried prompt that was already shown stays "served"; servedOn keeps the first day it appeared.
      if (day !== p.scheduledFor) await db.prompts.update(p.id, { scheduledFor: day });
    }
    return open.length;
  });
}

function daysBetween(from: string, to: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}
