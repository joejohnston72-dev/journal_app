import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/db/entries';
import { exportSnapshot, restoreSnapshot } from '../src/backup/snapshot';
import {
  exportFeedback,
  importPrompts,
  markAnswered,
  parsePromptText,
  ratePrompt,
  recordSession,
  skipPrompt,
  todaysPrompt,
} from '../src/prompts/library';
import samples from '../src/prompts/generator/v1.samples.json';
import { freshDb } from './helpers';

const day1 = new Date(2026, 10, 25, 7);
const day2 = new Date(2026, 10, 26, 7);

describe('prompt library (PRM-1/3/4/6)', () => {
  it('parses lines, bullets, Why: lines and JSON', () => {
    expect(parsePromptText('1. First?\n- Second?\nWhy: because\n\n• Third?')).toEqual([
      { text: 'First?' },
      { text: 'Second?', why: 'because' },
      { text: 'Third?' },
    ]);
    expect(parsePromptText('[{"text":"A?","why":"w"},"B?"]')).toEqual([{ text: 'A?', why: 'w' }, { text: 'B?' }]);
  });

  it('generator v1 sample output imports cleanly', async () => {
    const db = freshDb();
    const r = await importPrompts(db, parsePromptText(JSON.stringify(samples.expectedOutput)), 'claude');
    expect(r.added).toBe(samples.expectedOutput.length);
  });

  it('import is add-only and skips duplicates', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }], 'reminders', null, day1.getTime());
    const r = await importPrompts(db, [{ text: 'a? ' }, { text: 'C?' }], 'claude');
    expect(r).toEqual({ added: 1, skipped: 1 });
    expect(await db.prompts.count()).toBe(3);
  });

  it('serves one prompt per day in queue order and keeps it all day', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }], 'reminders', null, day1.getTime());
    const a = (await todaysPrompt(db, day1))!;
    expect(a.text).toBe('A?');
    expect((await todaysPrompt(db, day1))?.text).toBe('A?');
    await markAnswered(db, a.id);
    expect((await todaysPrompt(db, day2))?.text).toBe('B?');
  });

  it('an unanswered prompt carries to the next day; the queue moves only on answering (owner, 13 Dec 2026)', async () => {
    const { promptsInRange } = await import('../src/prompts/schedule');
    const t = (s: string) => new Date(`${s}T21:00:00`);
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'reminders', null, t('2026-12-01').getTime());
    expect((await todaysPrompt(db, t('2026-12-01')))?.text).toBe('A?');
    // Not answered on the 1st, app not opened on the 2nd: still A on the 3rd.
    const a = (await todaysPrompt(db, t('2026-12-03')))!;
    expect(a.text).toBe('A?');
    const m = await promptsInRange(db, '2026-12-01', '2026-12-31');
    expect([...m].map(([d, p]) => `${d} ${p.text}`)).toEqual(['2026-12-03 A?', '2026-12-04 B?', '2026-12-05 C?']);
    await markAnswered(db, a.id);
    expect((await todaysPrompt(db, t('2026-12-03')))?.text).toBe('A?');
    expect((await todaysPrompt(db, t('2026-12-04')))?.text).toBe('B?');
    // B left unanswered: it is still the prompt on the 5th; A keeps the day it was answered.
    expect((await todaysPrompt(db, t('2026-12-05')))?.text).toBe('B?');
    const after = await promptsInRange(db, '2026-12-01', '2026-12-31');
    expect([...after].map(([d, p]) => `${d} ${p.text}`)).toEqual(['2026-12-03 A?', '2026-12-05 B?', '2026-12-06 C?']);
    expect(await db.prompts.count()).toBe(3);
  });

  it('carrying forward steps round days that already hold an answered prompt', async () => {
    const { carryForward, promptsInRange } = await import('../src/prompts/schedule');
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'reminders', null, new Date('2026-12-01T07:00:00').getTime());
    const [a, b] = await db.prompts.orderBy('order').toArray();
    await markAnswered(db, b!.id); // B (planned for the 2nd) answered early.
    expect(await carryForward(db, '2026-12-02')).toBe(2);
    const m = await promptsInRange(db, '2026-12-01', '2026-12-31');
    expect([...m].map(([d, p]) => `${d} ${p.text}`)).toEqual(['2026-12-02 B?', '2026-12-03 A?', '2026-12-04 C?']);
    expect(a).toBeTruthy();
  });

  it('skip sends the prompt to the back, counts it, and serves the next', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }], 'reminders', null, day1.getTime());
    const a = (await todaysPrompt(db, day1))!;
    expect((await skipPrompt(db, a.id, day1))?.text).toBe('B?');
    const after = (await db.prompts.get(a.id))!;
    expect(after.status).toBe('queued');
    expect(after.skipCount).toBe(1);
  });

  it('ratings, notes and sessions are kept and exported for the generator, private entries included', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }], 'reminders', null, day1.getTime());
    const a = (await todaysPrompt(db, day1))!;
    await ratePrompt(db, a.id, 1, 'more like this');
    await markAnswered(db, a.id);
    await createEntry(db, { body: 'Public thought', promptId: a.id });
    await createEntry(db, { body: 'Secret', isPrivate: true });
    await recordSession(db, { promptId: a.id, entryId: null, rating: 4, note: 'flowed' });
    const fb = await exportFeedback(db);
    expect(fb.prompts[0]).toMatchObject({ text: 'A?', rating: 1, feedback: 'more like this', status: 'answered' });
    expect(fb.sessions[0]).toMatchObject({ rating: 4, note: 'flowed', prompt: 'A?' });
    expect(fb.recentEntries.map((e) => e.text).sort()).toEqual(['Public thought', 'Secret']);
  });

  it('backups include prompts and sessions, and restore only adds', async () => {
    const phone = freshDb();
    await importPrompts(phone, [{ text: 'A?' }], 'reminders', null, day1.getTime());
    await recordSession(phone, { promptId: null, entryId: null, rating: 3, note: null });
    const snap = await exportSnapshot(phone);
    const clean = freshDb();
    const r = await restoreSnapshot(clean, JSON.stringify(snap));
    expect([r.promptsAdded, r.sessionsAdded]).toEqual([1, 1]);
    const again = await restoreSnapshot(clean, snap);
    expect([again.promptsAdded, again.sessionsAdded]).toEqual([0, 0]);
  });

  it('still restores a v1 backup with no prompts', async () => {
    const db = freshDb();
    const r = await restoreSnapshot(db, { format: 'journal-app-snapshot', version: 1, exportedAt: '', entries: [], revisions: [] });
    expect(r.promptsAdded).toBe(0);
  });
});

describe('schema v1 → v2 upgrade (rule 2)', () => {
  it('backs up first, then upgrades without touching existing entries', async () => {
    const { default: Dexie } = await import('dexie');
    const { JournalDB } = await import('../src/db/schema');
    const { backupBeforeUpgrade } = await import('../src/db/preUpgrade');
    const name = `upgrade-${Date.now()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ entries: 'id, originalDate, updatedAt, dirty, deletedAt', revisions: 'id, entryId, [entryId+openedAt], synced', meta: 'key' });
    await v1.table('entries').add({ id: 'e1', body: 'Before the upgrade', originalDate: '2026-11-01' });
    v1.close();

    const key = await backupBeforeUpgrade(name);
    expect(key).toMatch(/^from-v1-/);
    const store = new Dexie(`${name}-preupgrade`);
    store.version(1).stores({ snapshots: 'id' });
    const saved = await store.table('snapshots').get(key!);
    expect(saved.snapshot.entries[0].body).toBe('Before the upgrade');

    const db = new JournalDB(name);
    await db.open();
    expect((await db.entries.get('e1'))?.body).toBe('Before the upgrade');
    expect(await db.prompts.count()).toBe(0);
    db.close();
    expect(await backupBeforeUpgrade(name)).toBeNull();
  });
});

describe('private link import', () => {
  it('round-trips unicode prompts and imports add-only', async () => {
    const { encodeImportLink, importFromHash } = await import('../src/prompts/linkImport');
    const link = encodeImportLink('https://x/app/', [{ text: 'A £385 question?', why: 'day 38' }]);
    const db = freshDb();
    expect(await importFromHash(db, link.slice(link.indexOf('#')))).toEqual({ added: 1, skipped: 0 });
    expect(await importFromHash(db, link.slice(link.indexOf('#')))).toEqual({ added: 0, skipped: 1 });
    expect((await db.prompts.toArray())[0]).toMatchObject({ text: 'A £385 question?', why: 'day 38', source: 'reminders' });
    expect(await importFromHash(db, '#other')).toBeNull();
  });
});

describe('date → prompt mapping (PRM-1/5)', () => {
  const t = (s: string) => new Date(`${s}T07:00:00`);
  it('imports map to consecutive free days, one prompt per day', async () => {
    const { promptsInRange } = await import('../src/prompts/schedule');
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'reminders', null, t('2026-12-01').getTime());
    await importPrompts(db, [{ text: 'D?' }], 'claude', null, t('2026-12-01').getTime());
    const m = await promptsInRange(db, '2026-12-01', '2026-12-31');
    expect([...m].map(([d, p]) => `${d} ${p.text}`)).toEqual(['2026-12-01 A?', '2026-12-02 B?', '2026-12-03 C?', '2026-12-04 D?']);
    for (const p of (await db.prompts.toArray()).filter((x) => x.text !== 'C?' && x.text !== 'D?')) await markAnswered(db, p.id);
    expect((await todaysPrompt(db, t('2026-12-03')))?.text).toBe('C?');
  });

  it('moving onto a taken day swaps the two prompts', async () => {
    const { movePrompt, promptForDay } = await import('../src/prompts/schedule');
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }], 'reminders', null, t('2026-12-01').getTime());
    const a = (await promptForDay(db, '2026-12-01'))!;
    await movePrompt(db, a.id, '2026-12-02');
    expect((await promptForDay(db, '2026-12-01'))?.text).toBe('B?');
    expect((await promptForDay(db, '2026-12-02'))?.text).toBe('A?');
    await movePrompt(db, a.id, '2026-12-10');
    expect(await promptForDay(db, '2026-12-02')).toBeUndefined();
  });

  it('skip moves later prompts up a day and the skipped one to the end', async () => {
    const { promptsInRange } = await import('../src/prompts/schedule');
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'reminders', null, t('2026-12-01').getTime());
    const a = (await todaysPrompt(db, t('2026-12-01')))!;
    expect((await skipPrompt(db, a.id, t('2026-12-01')))?.text).toBe('B?');
    const m = await promptsInRange(db, '2026-12-01', '2026-12-31');
    expect([...m].map(([d, p]) => `${d} ${p.text}`)).toEqual(['2026-12-01 B?', '2026-12-02 C?', '2026-12-03 A?']);
  });

  it('upgrading v2 → v3 keeps answered prompts on their day and plans queued ones from today', async () => {
    const { default: Dexie } = await import('dexie');
    const { JournalDB } = await import('../src/db/schema');
    const { localDay } = await import('../src/prompts/library');
    const name = `v3-${Date.now()}`;
    const v2 = new Dexie(name);
    v2.version(1).stores({ entries: 'id, originalDate, updatedAt, dirty, deletedAt', revisions: 'id, entryId, [entryId+openedAt], synced', meta: 'key' });
    v2.version(2).stores({ prompts: 'id, status, order, servedOn, source', sessions: 'id, date, promptId' });
    const base = { why: null, source: 'reminders', origin: null, createdAt: 0, answeredAt: null, skipCount: 0, rating: null, feedback: null };
    await v2.table('prompts').bulkAdd([
      { ...base, id: 'a', text: 'Old?', status: 'answered', order: 1, servedOn: '2026-11-25' },
      { ...base, id: 'b', text: 'Next?', status: 'queued', order: 2, servedOn: null },
      { ...base, id: 'c', text: 'Later?', status: 'queued', order: 3, servedOn: null },
    ]);
    v2.close();
    const db = new JournalDB(name);
    await db.open();
    const today = localDay();
    expect((await db.prompts.get('a'))?.scheduledFor).toBe('2026-11-25');
    expect((await db.prompts.get('b'))?.scheduledFor).toBe(today);
    expect(((await db.prompts.get('c'))?.scheduledFor ?? '') > today).toBe(true);
    expect((await db.prompts.get('a'))?.text).toBe('Old?');
    db.close();
  });
});
