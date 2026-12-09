import { describe, expect, it } from 'vitest';
import { createEntry, saveEntry } from '../../src/db/entries';
import { applyHistory, parseHistory, previewHistory, undoHistory } from '../../src/imports/history';
import { freshDb } from '../helpers';

const history = (text: string) =>
  parseHistory(JSON.stringify({ format: 'daybook-history', entries: [{ ref: 'h1', date: '2023-05-01', source: 'notes', text }], course: [] }));

describe('DATA-1 history import never touches existing writing', () => {
  it('adds new rows only; existing entries and their versions are unchanged', async () => {
    const db = freshDb();
    const mine = await createEntry(db, { body: 'My own morning' });
    await saveEntry(db, mine.id, { body: 'My own morning, edited' });
    const before = { entry: await db.entries.get(mine.id), revisions: await db.revisions.where('entryId').equals(mine.id).toArray() };
    const f = history('An old page from 2023');
    await applyHistory(db, f, await previewHistory(db, f));
    expect(await db.entries.get(mine.id)).toEqual(before.entry);
    expect(await db.revisions.where('entryId').equals(mine.id).toArray()).toEqual(before.revisions);
    expect(await db.entries.count()).toBe(2);
  });

  it('keeps imported text exactly as Claude gave it', async () => {
    const db = freshDb();
    const text = 'Line one,  with  odd spacing\n\n— and a dash… “quotes”';
    const f = history(text);
    await applyHistory(db, f, await previewHistory(db, f));
    expect((await db.entries.toArray())[0]!.body).toBe(text);
  });

  it('undo bins and never deletes; an entry you edited after import stays editable and restorable', async () => {
    const db = freshDb();
    const f = history('An old page');
    const { batchId } = await applyHistory(db, f, await previewHistory(db, f));
    const [e] = await db.entries.toArray();
    await saveEntry(db, e!.id, { body: 'An old page, with a note added today' });
    await undoHistory(db, batchId);
    const after = await db.entries.get(e!.id);
    expect(after?.deletedAt).toBeTruthy();
    expect(after?.body).toBe('An old page, with a note added today');
    expect(await db.revisions.where('entryId').equals(e!.id).count()).toBeGreaterThan(0);
  });
});
