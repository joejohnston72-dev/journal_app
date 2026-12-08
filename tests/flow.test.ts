import { describe, expect, it } from 'vitest';
import { createEntry, saveEntry } from '../src/db/entries';
import { importPrompts, markAnswered, todaysPrompt } from '../src/prompts/library';
import { buildRequest } from '../src/insights/loop';
import { isDue, loopStatus, refreshLine } from '../src/insights/due';
import { freshDb } from './helpers';

const day = new Date(2026, 11, 1, 8);

describe('daily flow links together', () => {
  it('a day started as a quick thought picks up the prompt it later answers, and Claude sees it', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'What felt heavy?' }], 'starter', null, day.getTime());
    const p = (await todaysPrompt(db, day))!;
    const e = await createEntry(db, { body: 'Quick thought first.' });
    expect(e.promptId).toBeNull();
    await saveEntry(db, e.id, { body: 'Quick thought first.\nNow the prompt answer.', promptId: p.id });
    expect((await db.entries.get(e.id))!.promptId).toBe(p.id);
    const { request } = await buildRequest(db, day);
    expect(request.entries[0]!.prompt).toBe('What felt heavy?');
  });

  it('never replaces a prompt already linked to an entry', async () => {
    const db = freshDb();
    const e = await createEntry(db, { body: 'A', promptId: 'first' });
    await saveEntry(db, e.id, { body: 'AB', promptId: 'second' });
    expect((await db.entries.get(e.id))!.promptId).toBe('first');
  });

  it('marking answered twice keeps the first time', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'Q?' }], 'starter', null, day.getTime());
    const p = (await todaysPrompt(db, day))!;
    await markAnswered(db, p.id, 100);
    await markAnswered(db, p.id, 200);
    expect((await db.prompts.get(p.id))!.answeredAt).toBe(100);
  });

  it('suggests a refresh when it would help: prompts running low, or enough new writing', () => {
    const base = { waiting: 1, promptDaysLeft: 10, plannedUntil: null, daysSinceRun: 2 };
    expect(isDue(base)).toBe(false);
    expect(isDue({ ...base, waiting: 0, daysSinceRun: null })).toBe(false);
    expect(isDue({ ...base, waiting: 0, promptDaysLeft: 2 })).toBe(true);
    expect(isDue({ ...base, waiting: 5 })).toBe(true);
    expect(isDue({ ...base, promptDaysLeft: 3 })).toBe(true);
    expect(isDue({ ...base, daysSinceRun: 7 })).toBe(true);
    expect(isDue({ ...base, daysSinceRun: null })).toBe(true);
  });

  it('counts planned prompt days from today, including today’s shown prompt', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'starter', null, day.getTime());
    await todaysPrompt(db, day);
    await createEntry(db, { body: 'Something new' });
    const s = await loopStatus(db, day);
    expect(s).toMatchObject({ waiting: 1, promptDaysLeft: 3, plannedUntil: '2026-12-03', daysSinceRun: null, due: true });
  });

  it('says plainly when planned prompts run out', () => {
    const now = new Date(2026, 11, 8, 8);
    const base = { waiting: 0, daysSinceRun: 2, due: true };
    expect(refreshLine({ ...base, promptDaysLeft: 0, plannedUntil: null }, now)).toBe('Your planned prompts have run out. Time to refresh with Claude.');
    expect(refreshLine({ ...base, promptDaysLeft: 1, plannedUntil: '2026-12-08' }, now)).toBe('Your planned prompts run out today. Time to refresh with Claude.');
    expect(refreshLine({ ...base, promptDaysLeft: 3, plannedUntil: '2026-12-10' }, now)).toMatch(/run out on \w+day\./);
    expect(refreshLine({ ...base, waiting: 6, promptDaysLeft: 9, plannedUntil: '2026-12-16' }, now)).toBe('6 new entries for Claude to read. Time to refresh.');
  });
});
