import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/db/entries';
import { importPrompts } from '../../src/prompts/library';
import { syncOnce } from '../../src/sync/engine';
import { MemoryRemote } from '../../src/sync/remote';
import { MemoryLibraryRemote, pushLibrary, restoreLibrary } from '../../src/sync/library';
import { exportSnapshot, restoreSnapshot } from '../../src/backup/snapshot';
import { freshDb, MemoryStorage } from '../helpers';

describe('DATA-3 everything restores on sign-in after a reinstall', () => {
  it('brings back prompts, map, sessions, stamps, import history and settings', async () => {
    const phone = freshDb();
    const settings = new MemoryStorage();
    const server = new MemoryRemote();
    const cloud = new MemoryLibraryRemote();
    await importPrompts(phone, [{ text: 'What is the universe asking of you?', day: '2099-01-01' }], 'claude', 'Claude');
    await phone.mapNodes.add({ id: 'n1', type: 'theme', status: 'active', updatedAt: 1 } as never);
    await phone.sessions.add({ id: 's1', date: '2026-12-10', promptId: null, createdAt: 1, note: null } as never);
    await phone.meta.put({ key: 'imports.batches', value: [{ id: 'b1' }] });
    settings.setItem('daybook.theme', 'light');
    const e = await createEntry(phone, { body: 'Morning' });
    await syncOnce(phone, server);
    await pushLibrary(phone, cloud, settings);

    // Reinstall: empty phone, same account.
    const fresh = freshDb();
    const freshSettings = new MemoryStorage();
    await syncOnce(fresh, server);
    expect((await fresh.entries.get(e.id))?.stamp).toBeUndefined();
    const r = await restoreLibrary(fresh, cloud, freshSettings);

    expect((await fresh.prompts.toArray()).map((p) => [p.text, p.scheduledFor])).toEqual([['What is the universe asking of you?', '2099-01-01']]);
    expect(await fresh.mapNodes.get('n1')).toBeTruthy();
    expect(await fresh.sessions.get('s1')).toBeTruthy();
    expect((await fresh.meta.get('imports.batches'))?.value).toEqual([{ id: 'b1' }]);
    expect((await fresh.entries.get(e.id))?.stamp).toEqual((await phone.entries.get(e.id))?.stamp);
    expect(freshSettings.getItem('daybook.theme')).toBe('light');
    expect(r.settingsAdded).toBe(1);
  });

  it('restore only adds: never replaces a row, stamp or setting already on the phone', async () => {
    const cloud = new MemoryLibraryRemote();
    await cloud.putRows([
      { kind: 'prompts', id: 'p1', data: { id: 'p1', text: 'Cloud copy' } },
      { kind: 'setting', id: 'daybook.theme', data: 'light' },
    ]);
    const db = freshDb();
    const settings = new MemoryStorage();
    await db.prompts.add({ id: 'p1', text: 'Phone copy' } as never);
    settings.setItem('daybook.theme', 'dark');
    await restoreLibrary(db, cloud, settings);
    expect((await db.prompts.get('p1'))?.text).toBe('Phone copy');
    expect(settings.getItem('daybook.theme')).toBe('dark');
  });

  it('only sends rows that changed, and never deletes cloud rows', async () => {
    const db = freshDb();
    const cloud = new MemoryLibraryRemote();
    await db.prompts.add({ id: 'p1', text: 'One', status: 'queued' } as never);
    expect(await pushLibrary(db, cloud)).toBe(1);
    expect(await pushLibrary(db, cloud)).toBe(0);
    await db.prompts.update('p1', { status: 'served' });
    expect(await pushLibrary(db, cloud)).toBe(1);
    await db.prompts.delete('p1');
    await pushLibrary(db, cloud);
    expect(cloud.rows.has('prompts/p1')).toBe(true);
  });

  it('a backup file fills in entry stamps the phone lost', async () => {
    const phone = freshDb();
    const e = await createEntry(phone, { body: 'Stamped' });
    const file = JSON.stringify(await exportSnapshot(phone));
    const server = new MemoryRemote();
    await syncOnce(phone, server);
    const fresh = freshDb();
    await syncOnce(fresh, server);
    const r = await restoreSnapshot(fresh, file);
    expect(r.stampsAdded).toBe(1);
    expect((await fresh.entries.get(e.id))?.stamp?.number).toBe(1);
  });
});
