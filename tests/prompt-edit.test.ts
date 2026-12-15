import { describe, expect, it } from 'vitest';
import { importPrompts } from '../src/prompts/library';
import { addDays } from '../src/prompts/schedule';
import { closeGaps, editPromptText, logAnsweredElsewhere, removePrompt, restorePrompt } from '../src/prompts/edit';
import type { JournalDB } from '../src/db/schema';
import { freshDb } from './helpers';

const today = '2026-12-15';
const NOW = new Date(2026, 11, 15, 9).getTime();

async function setup(texts = ['A?', 'B?', 'C?', 'D?']) {
  const db = freshDb();
  await importPrompts(db, texts.map((text) => ({ text })), 'own', null, NOW);
  return db;
}
const plan = async (db: JournalDB) =>
  (await db.prompts.toArray())
    .filter((p) => p.scheduledFor && p.status !== 'archived')
    .sort((a, b) => (a.scheduledFor! < b.scheduledFor! ? -1 : 1))
    .map((p) => `${p.scheduledFor}:${p.text}`);
const byText = async (db: JournalDB, t: string) => (await db.prompts.toArray()).find((p) => p.text === t)!;

describe('calendar prompt edits (PRM-5, owner 15 Dec 2026)', () => {
  it('starts with one prompt a day from today', async () => {
    const db = await setup();
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:B?`, `${addDays(today, 2)}:C?`, `${addDays(today, 3)}:D?`]);
  });

  it('remove archives (never deletes) and later prompts close the gap', async () => {
    const db = await setup();
    await removePrompt(db, (await byText(db, 'B?')).id, today);
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:C?`, `${addDays(today, 2)}:D?`]);
    const b = await byText(db, 'B?');
    expect(b.status).toBe('archived');
    expect(await db.prompts.count()).toBe(4);
  });

  it('undo puts a removed prompt back on its day', async () => {
    const db = await setup();
    const b = await byText(db, 'B?');
    await removePrompt(db, b.id, today);
    await restorePrompt(db, b.id, today);
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:B?`, `${addDays(today, 2)}:C?`, `${addDays(today, 3)}:D?`]);
  });

  it('logging a later prompt as answered elsewhere saves the answer as an entry and closes the gap', async () => {
    const db = await setup();
    const c = await byText(db, 'C?');
    const entryId = await logAnsweredElsewhere(db, c.id, { day: '2026-12-12', answer: 'I wrote this on paper.', today }, NOW);
    const e = (await db.entries.get(entryId!))!;
    expect(e.body).toBe('I wrote this on paper.');
    expect(e.promptId).toBe(c.id);
    expect(e.stamp?.day).toBe('2026-12-12');
    const after = await byText(db, 'C?');
    expect(after.status).toBe('answered');
    expect(after.answeredOutside).toBe('2026-12-12');
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:B?`, `${addDays(today, 2)}:D?`]);
  });

  it('logging today’s prompt keeps it on today and the next one waits for tomorrow', async () => {
    const db = await setup();
    const a = await byText(db, 'A?');
    const id = await logAnsweredElsewhere(db, a.id, { day: today, today }, NOW);
    expect(id).toBeNull();
    expect(await db.entries.count()).toBe(0);
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:B?`, `${addDays(today, 2)}:C?`, `${addDays(today, 3)}:D?`]);
    expect((await byText(db, 'A?')).status).toBe('answered');
  });

  it('a future answer date is treated as today', async () => {
    const db = await setup();
    const b = await byText(db, 'B?');
    const id = await logAnsweredElsewhere(db, b.id, { day: '2026-12-30', answer: 'x', today }, NOW);
    expect((await db.entries.get(id!))!.stamp?.day).toBe(today);
  });

  it('edit changes the wording and keeps the first wording', async () => {
    const db = await setup();
    const b = await byText(db, 'B?');
    await editPromptText(db, b.id, 'What did B teach you?');
    const after = (await db.prompts.get(b.id))!;
    expect(after.text).toBe('What did B teach you?');
    expect(after.originalText).toBe('B?');
    await editPromptText(db, b.id, 'Third try?');
    expect((await db.prompts.get(b.id))!.originalText).toBe('B?');
    await expect(editPromptText(db, b.id, '   ')).rejects.toThrow();
  });

  it('answered prompts cannot be edited, removed or logged again', async () => {
    const db = await setup();
    const a = await byText(db, 'A?');
    await logAnsweredElsewhere(db, a.id, { day: today, today }, NOW);
    await expect(editPromptText(db, a.id, 'x?')).rejects.toThrow();
    await expect(removePrompt(db, a.id, today)).rejects.toThrow();
    await expect(logAnsweredElsewhere(db, a.id, { day: today, today }, NOW)).rejects.toThrow();
  });

  it('closeGaps fills existing holes in the plan, skipping answered days', async () => {
    const db = await setup();
    const c = await byText(db, 'C?');
    const d = await byText(db, 'D?');
    await db.prompts.update(c.id, { scheduledFor: addDays(today, 5) });
    await db.prompts.update(d.id, { scheduledFor: addDays(today, 9) });
    const a = await byText(db, 'A?');
    await db.prompts.update(a.id, { status: 'answered' });
    await closeGaps(db, today);
    expect(await plan(db)).toEqual([`${today}:A?`, `${addDays(today, 1)}:B?`, `${addDays(today, 2)}:C?`, `${addDays(today, 3)}:D?`]);
  });
});
