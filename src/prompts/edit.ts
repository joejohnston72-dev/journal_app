import type { JournalDB, Prompt } from '../db/schema';
import { createEntry } from '../db/entries';
import { notifyLocalChange } from '../sync/signal';
import { cleanPromptText } from './clean';
import { addDays, carryForward } from './schedule';

/**
 * PRM-5 (owner, 15 Dec 2026): fix the plan from the calendar. Edit a prompt's
 * wording, log a prompt answered outside the app, or take a prompt off the
 * plan. After each, the prompts still to come close up so no day is left empty.
 *
 * Nothing is deleted: a removed prompt is archived (kept, synced, restorable
 * with `restorePrompt`), and an edited prompt keeps its first wording in
 * `originalText`.
 */

const isOpen = (p: Prompt) => p.status === 'queued' || p.status === 'served';

/** A prompt can be edited, logged or removed while it is still waiting to be answered. */
export const canChange = (p: Prompt | undefined): p is Prompt => !!p && isOpen(p);

/**
 * Closes gaps: every unanswered prompt from `today` on gets the next free day,
 * in plan order, skipping days that already have an answered prompt. `first`
 * wins a tie on its day (used to put a restored prompt back where it was).
 * Returns how many prompts moved.
 */
export async function closeGaps(db: JournalDB, today: string, first?: string): Promise<number> {
  return db.transaction('rw', db.prompts, async () => {
    await carryForward(db, today);
    const all = await db.prompts.where('scheduledFor').aboveOrEqual(today).toArray();
    const fixed = new Set(all.filter((p) => p.status === 'answered').map((p) => p.scheduledFor!));
    const open = all
      .filter(isOpen)
      .sort((a, b) =>
        a.scheduledFor! !== b.scheduledFor!
          ? a.scheduledFor! < b.scheduledFor!
            ? -1
            : 1
          : a.id === first
            ? -1
            : b.id === first
              ? 1
              : a.order - b.order,
      );
    let day = today;
    let moved = 0;
    for (const p of open) {
      while (fixed.has(day)) day = addDays(day, 1);
      if (p.scheduledFor !== day) {
        await db.prompts.update(p.id, { scheduledFor: day });
        moved++;
      }
      day = addDays(day, 1);
    }
    return moved;
  });
}

/** Changes a prompt's wording. The first wording is kept in `originalText`. */
export async function editPromptText(db: JournalDB, id: string, text: string): Promise<void> {
  const clean = cleanPromptText(text).trim();
  if (!clean) throw new Error('A prompt needs some words.');
  const p = await db.prompts.get(id);
  if (!canChange(p)) throw new Error('Only prompts still waiting to be answered can be edited.');
  if (clean === p.text) return;
  await db.prompts.update(id, { text: clean, originalText: p.originalText ?? p.text });
  notifyLocalChange();
}

/**
 * Logs a prompt answered outside the app. If an answer is given it is saved as
 * a journal page for `day` (linked to the prompt, numbered like any entry).
 * The prompt is marked answered; if it was planned for a later day it comes
 * off the plan and the rest close up. Returns the new entry id, if any.
 */
export async function logAnsweredElsewhere(
  db: JournalDB,
  id: string,
  opts: { day: string; answer?: string; today: string },
  now = Date.now(),
): Promise<string | null> {
  const p = await db.prompts.get(id);
  if (!canChange(p)) throw new Error('That prompt has already been answered.');
  const day = opts.day > opts.today ? opts.today : opts.day;
  const answer = opts.answer?.trim() ?? '';
  let entryId: string | null = null;
  if (answer) {
    const [y, m, d] = day.split('-').map(Number);
    const at = day === opts.today ? new Date(now) : new Date(y!, m! - 1, d!, 12);
    const entry = await createEntry(db, { body: answer, promptId: id, originalDate: at.toISOString(), source: 'outside' }, now);
    entryId = entry.id;
  }
  const keepDay = p.scheduledFor === opts.today && day === opts.today;
  await db.prompts.update(id, {
    status: 'answered',
    answeredAt: now,
    servedOn: p.servedOn ?? day,
    scheduledFor: keepDay ? p.scheduledFor : null,
    answeredOutside: day,
  });
  await closeGaps(db, opts.today);
  notifyLocalChange();
  return entryId;
}

/** Takes a prompt off the plan (archived, never deleted). The rest close up. */
export async function removePrompt(db: JournalDB, id: string, today: string): Promise<Prompt> {
  const p = await db.prompts.get(id);
  if (!canChange(p)) throw new Error('Only prompts still waiting to be answered can be removed.');
  await db.prompts.update(id, { status: 'archived', scheduledFor: null, removedFrom: p.scheduledFor ?? null, removedStatus: p.status });
  await closeGaps(db, today);
  notifyLocalChange();
  return p;
}

/** Undo for `removePrompt`: puts the prompt back on its old day (or today if that has passed). */
export async function restorePrompt(db: JournalDB, id: string, today: string): Promise<void> {
  const p = await db.prompts.get(id);
  if (!p || p.status !== 'archived') return;
  const day = p.removedFrom && p.removedFrom > today ? p.removedFrom : today;
  await db.prompts.update(id, { status: p.removedStatus ?? 'queued', scheduledFor: day, removedFrom: null, removedStatus: null });
  await closeGaps(db, today, id);
  notifyLocalChange();
}
