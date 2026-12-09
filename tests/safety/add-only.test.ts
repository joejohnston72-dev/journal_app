import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/db/entries';
import { applyReply, buildRequest } from '../../src/insights/loop';
import { acceptProposal, addNode } from '../../src/insights/map';
import { importPrompts } from '../../src/prompts/library';
import { applyHistory, parseHistory, previewHistory } from '../../src/imports/history';
import { freshDb } from '../helpers';

/** Owner, 9 Dec 2026: Claude refreshes and imports only ever add; they never replace what's in the app. */
describe('add-only: Claude never replaces existing information', () => {
  it('a refresh that asks to rename, merge or retire changes nothing on the map', async () => {
    const db = freshDb();
    const a = await addNode(db, { type: 'theme', label: 'Home' }, 'ai');
    const b = await addNode(db, { type: 'theme', label: 'Work' }, 'ai');
    await createEntry(db, { body: 'I miss the sea at home.' });
    await buildRequest(db);
    const before = await db.mapNodes.toArray();
    const r = await applyReply(
      db,
      JSON.stringify({
        map: [
          { action: 'rename', node: 'm1', label: 'Housing' },
          { action: 'merge', node: 'm1', into: 'm2' },
          { action: 'retire', node: 'm2' },
          { action: 'evidence', node: 'm1', quotes: [{ entry: 'e1', quote: 'I miss the sea' }], reason: 'r' },
        ],
      }),
    );
    expect(r.proposals).toBe(1);
    expect(r.rejected.filter((x) => /only adds/.test(x))).toHaveLength(3);
    expect(await db.mapNodes.toArray()).toEqual(before);
    const [p] = await db.mapProposals.toArray();
    await acceptProposal(db, p!.id);
    const home = await db.mapNodes.get(a.id);
    expect(home).toMatchObject({ label: 'Home', status: 'active' });
    expect(home!.evidence).toHaveLength(1);
    expect((await db.mapNodes.get(b.id))!.status).toBe('active');
  });

  it('an older rename suggestion still waiting in the inbox is turned down on accept', async () => {
    const db = freshDb();
    const a = await addNode(db, { type: 'theme', label: 'Home' }, 'ai');
    await db.mapProposals.add({ id: 'old', runId: 'r', kind: 'rename', nodeId: a.id, label: 'Housing', evidence: [], reason: '', status: 'pending', createdAt: 1, decidedAt: null });
    expect((await acceptProposal(db, 'old')).ok).toBe(false);
    expect((await db.mapNodes.get(a.id))!.label).toBe('Home');
  });

  it('new prompts never take a day that already has one, and never change existing prompts', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'Mine', day: '2099-01-01' }], 'own');
    const before = await db.prompts.toArray();
    await importPrompts(db, [{ text: 'Mine' }, { text: 'From Claude', day: '2099-01-01' }], 'claude');
    const after = await db.prompts.toArray();
    expect(after.filter((p) => before.some((b) => b.id === p.id))).toEqual(before);
    expect(after.find((p) => p.text === 'From Claude')!.scheduledFor).not.toBe('2099-01-01');
    expect(after).toHaveLength(2);
  });

  it('a history import leaves every existing entry, prompt and node exactly as it was', async () => {
    const db = freshDb();
    await createEntry(db, { body: 'Today’s page' });
    await importPrompts(db, [{ text: 'Where do you feel most yourself?' }], 'own');
    await addNode(db, { type: 'value', label: 'Calm' }, 'you');
    const snap = async () => ({ e: await db.entries.toArray(), p: await db.prompts.toArray(), n: await db.mapNodes.toArray() });
    const before = await snap();
    const f = parseHistory(
      JSON.stringify({
        format: 'daybook-history',
        entries: [{ ref: 'h1', date: '2022-02-02', source: 'notes', prompt: 'Where do you feel most yourself?', text: 'By the sea.' }],
        course: [{ text: 'Where do you feel most yourself?' }, { text: 'New one' }],
        map: [{ action: 'rename', node: 'm1', label: 'x' }],
      }),
    );
    await applyHistory(db, f, await previewHistory(db, f));
    const after = await snap();
    for (const k of ['e', 'p', 'n'] as const) for (const row of before[k]) expect(after[k]).toContainEqual(row);
  });
});
