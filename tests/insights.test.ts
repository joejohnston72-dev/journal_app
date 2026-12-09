import { describe, expect, it } from 'vitest';
import { createEntry, saveEntry } from '../src/db/entries';
import { exportSnapshot, restoreSnapshot } from '../src/backup/snapshot';
import { applyReply, buildRequest, entriesToAnalyse, quoteIsVerbatim } from '../src/insights/loop';
import { acceptProposal, addNode, confidence, mapSummary, mergeNodes, renameNode, retireNode } from '../src/insights/map';
import { layoutGraph } from '../src/insights/layout';
import samples from '../src/insights/analyst/v1.samples.json';
import { freshDb } from './helpers';

const E1 = samples.input.entries[0]!.text;
const E2 = samples.input.entries[1]!.text;

async function seeded() {
  const db = freshDb();
  const home = await addNode(db, { type: 'theme', label: 'Home' }, 'ai');
  const e1 = await createEntry(db, { body: E1, originalDate: '2026-11-24T07:00:00.000Z' });
  const e2 = await createEntry(db, { body: E2, originalDate: '2026-11-25T07:00:00.000Z' });
  return { db, home, e1, e2 };
}

describe('insights loop (LOOP-1)', () => {
  it('checks quotes word for word, forgiving only typography', () => {
    expect(quoteIsVerbatim('once I call, it’s real', E1)).toBe(true);
    expect(quoteIsVerbatim('“I value being settled more than I admit.”', E1)).toBe(true);
    expect(quoteIsVerbatim('I value being calm more than I admit', E1)).toBe(false);
    expect(quoteIsVerbatim('I', E1)).toBe(false);
  });

  it('sends every new entry in full, private included, but not binned ones, and keeps a ref table locally', async () => {
    const { db, e1 } = await seeded();
    await createEntry(db, { body: 'Secret', isPrivate: true });
    const binned = await createEntry(db, { body: 'Binned' });
    await db.entries.update(binned.id, { deletedAt: Date.now() });
    const { request, pending } = await buildRequest(db);
    expect(request.entries.map((e) => e.text)).toEqual([E1, E2, 'Secret']);
    expect(JSON.stringify(request)).not.toContain('Binned');
    expect(pending.entries.e1!.id).toBe(e1.id);
    expect(request.map).toMatch(/^m1 theme: Home/);
  });

  it('sends everything since the last update: no entry count or length cap', async () => {
    const db = freshDb();
    const long = 'word '.repeat(2000).trim();
    for (let i = 0; i < 20; i++) await createEntry(db, { body: i === 0 ? long : `Entry ${i}` });
    const { request } = await buildRequest(db);
    expect(request.entries).toHaveLength(20);
    expect(request.entries.some((e) => e.text === long)).toBe(true);
  });

  it('analyst v1 sample reply files cleanly: proposals pending, made-up quote rejected, prompts queued with origins', async () => {
    const { db, home, e1 } = await seeded();
    await buildRequest(db);
    const r = await applyReply(db, '```json\n' + JSON.stringify(samples.expectedOutput) + '\n```');
    expect(r.proposals).toBe(3);
    expect(r.insights).toBe(1);
    expect(r.prompts).toBe(2);
    expect(r.rejected.some((x) => x.includes('Made up'))).toBe(true);

    // Claude proposes, you decide: nothing on the map changed yet.
    expect(await db.mapNodes.count()).toBe(1);
    const pending = await db.mapProposals.where('status').equals('pending').toArray();
    for (const p of pending) expect((await acceptProposal(db, p.id)).ok).toBe(true);
    const nodes = await db.mapNodes.toArray();
    expect(nodes.map((n) => n.label).sort()).toEqual(['Avoiding door-closing decisions', 'Being settled', 'Home']);
    const settled = nodes.find((n) => n.label === 'Being settled')!;
    expect(settled.evidence[0]).toMatchObject({ entryId: e1.id, quote: 'I value being settled more than I admit' });
    expect(settled.links).toContain(home.id);
    expect((await db.mapNodes.get(home.id))!.links).toContain(settled.id);
    expect((await db.mapNodes.get(home.id))!.evidence).toHaveLength(1);

    const prompt = (await db.prompts.toArray()).find((p) => p.text.startsWith('What would make'))!;
    expect(prompt).toMatchObject({ source: 'claude', status: 'queued', originEntryIds: [e1.id], originNodeIds: [home.id] });

    // The analysed entries are not sent again until they change.
    expect(await entriesToAnalyse(db)).toHaveLength(0);
    await saveEntry(db, e1.id, { body: `${E1} Called today.` }, Date.now() + 120_000);
    expect((await entriesToAnalyse(db)).map((e) => e.id)).toEqual([e1.id]);
  });

  it('refuses a reply without a request, and rubbish replies', async () => {
    const { db } = await seeded();
    await expect(applyReply(db, '{}')).rejects.toThrow(/Save for Claude/);
    await buildRequest(db);
    await expect(applyReply(db, 'sorry, I cannot')).rejects.toThrow(/whole JSON/);
  });

  it('an AI change to a node you edited is turned down', async () => {
    const { db, home } = await seeded();
    await renameNode(db, home.id, 'Home and roots');
    await buildRequest(db);
    const r = await applyReply(db, JSON.stringify({ map: [{ action: 'rename', node: 'm1', label: 'Housing', reason: 'x' }, { action: 'retire', node: 'm1' }] }));
    expect(r.proposals).toBe(0);
    expect(r.rejected).toHaveLength(2);
    expect((await db.mapNodes.get(home.id))!.label).toBe('Home and roots');
  });
});

describe('mind map (MAP-2, MAP-3) never loses anything', () => {
  it('merge moves evidence and links, keeps the merged node as retired', async () => {
    const db = freshDb();
    const ev = (q: string) => ({ entryId: 'e', quote: q, date: '2026-11-20', runId: null });
    const a = await addNode(db, { type: 'value', label: 'Calm', evidence: [ev('quiet mornings')] });
    const b = await addNode(db, { type: 'value', label: 'Peace', evidence: [ev('peace')] });
    const c = await addNode(db, { type: 'goal', label: 'Walk daily', links: [a.id] });
    await mergeNodes(db, a.id, b.id);
    const [na, nb, nc] = await db.mapNodes.bulkGet([a.id, b.id, c.id]);
    expect(na).toMatchObject({ status: 'retired', mergedInto: b.id });
    expect(nb!.evidence.map((e) => e.quote).sort()).toEqual(['peace', 'quiet mornings']);
    expect(nb!.links).toEqual([c.id]);
    expect(nc!.links).toEqual([b.id]);
    await retireNode(db, c.id);
    expect(await db.mapNodes.count()).toBe(3);
  });

  it('confidence fades with age but never reaches zero', () => {
    const now = Date.parse('2026-12-01');
    const fresh = confidence({ createdBy: 'ai', evidence: [{ entryId: 'e', quote: 'q', date: '2026-11-30', runId: null }] }, now);
    const old = confidence({ createdBy: 'ai', evidence: [{ entryId: 'e', quote: 'q', date: '2024-01-01', runId: null }] }, now);
    expect(fresh).toBeGreaterThan(old);
    expect(old).toBeGreaterThan(0);
  });

  it('the compact summary lists active nodes with short refs (MAP-4)', async () => {
    const db = freshDb();
    const n = await addNode(db, { type: 'belief', label: 'Effort compounds' });
    const s = mapSummary(await db.mapNodes.toArray());
    expect(s.refs.m1).toBe(n.id);
    expect(s.text).toContain('m1 belief: Effort compounds');
  });

  it('backup and restore carry the map, add-only', async () => {
    const db = freshDb();
    await addNode(db, { type: 'idea', label: 'Mornings as rehearsal' });
    const snap = await exportSnapshot(db);
    const clean = freshDb();
    const r = await restoreSnapshot(clean, JSON.stringify(snap));
    expect(r.mapRowsAdded).toBe(1);
    expect((await restoreSnapshot(clean, snap)).mapRowsAdded).toBe(0);
  });

  it('layout is deterministic and stays in the box', () => {
    const nodes = ['a', 'b', 'c', 'd'].map((id) => ({ id, group: id < 'c' ? 'x' : 'y' }));
    const p1 = layoutGraph(nodes, [['a', 'b']], 600);
    const p2 = layoutGraph(nodes, [['a', 'b']], 600);
    expect([...p1.values()]).toEqual([...p2.values()]);
    for (const p of p1.values()) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(600);
    }
  });
});

describe('the Claude round trip by file (LOOP-1, PRM-1, ECHO-1)', () => {
  it('one file: the instructions, then the data, with the free days to plan', async () => {
    const { claudeFileText, claudeFileName } = await import('../src/insights/exchange');
    const { ANALYST_INSTRUCTIONS } = await import('../src/insights/analyst');
    const { db } = await seeded();
    const { request } = await buildRequest(db, new Date(2026, 10, 26, 8));
    expect(request.freeDays).toHaveLength(14);
    expect(request.freeDays[0]).toBe('2026-11-26');
    const text = claudeFileText(request);
    expect(text.startsWith(ANALYST_INSTRUCTIONS)).toBe(true);
    expect(text).toContain('"format": "journal-analysis-request"');
    expect(claudeFileName('2026-11-26')).toBe('daybook-for-claude-2026-11-26.md');
  });

  it('analyst v2 reply puts each prompt on its day and keeps the question back', async () => {
    const v2 = (await import('../src/insights/analyst/v2.samples.json')).default;
    const { db } = await seeded();
    const now = new Date(2026, 10, 26, 8).getTime();
    await buildRequest(db, new Date(now));
    const r = await applyReply(db, JSON.stringify(v2.expectedOutput), now);
    expect(r.prompts).toBe(2);
    const byText = new Map((await db.prompts.toArray()).map((p) => [p.text, p]));
    expect(byText.get(v2.expectedOutput.prompts[0]!.text)).toMatchObject({ scheduledFor: '2026-11-26', followUp: 'What would you say on the call if it went well?' });
    expect(byText.get(v2.expectedOutput.prompts[1]!.text)?.scheduledFor).toBe('2026-11-27');
  });

  it('a past or already-taken day is ignored; the prompt gets the next free day instead', async () => {
    const { importPrompts } = await import('../src/prompts/library');
    const db = freshDb();
    const now = new Date(2026, 10, 26, 8).getTime();
    await importPrompts(db, [{ text: 'First', day: '2026-11-28' }], 'claude', null, now);
    await importPrompts(db, [{ text: 'Old', day: '2026-11-01' }, { text: 'Clash', day: '2026-11-28' }], 'claude', null, now);
    const day = new Map((await db.prompts.toArray()).map((p) => [p.text, p.scheduledFor]));
    expect(day.get('First')).toBe('2026-11-28');
    expect(day.get('Old')).toBe('2026-11-26');
    expect(day.get('Clash')).toBe('2026-11-27');
  });
});

describe('echoes and One thing you noticed (ECHO-2, RIT-1)', () => {
  it('analyst v3: an echo needs a quote that checks out; only https sources are kept', async () => {
    const v3 = (await import('../src/insights/analyst/v3.samples.json')).default;
    const { db } = await seeded();
    await buildRequest(db);
    const r = await applyReply(db, JSON.stringify(v3.expectedOutput));
    expect(r.echoes).toBe(1);
    expect(r.rejected.some((x) => x.includes('Made-up echo'))).toBe(true);
    const echo = (await db.insights.toArray()).find((i) => i.kind === 'echo')!;
    expect(echo.echo).toMatchObject({ name: 'Loss aversion', confidence: 'medium' });
    expect(echo.echo!.sources.map((s) => s.url)).toEqual(['https://www.jstor.org/stable/1914185']);
  });

  it('Mine logs the echo as your own idea', async () => {
    const { progressCounts, setInsightStatus } = await import('../src/insights/loop');
    const v3 = (await import('../src/insights/analyst/v3.samples.json')).default;
    const { db } = await seeded();
    await buildRequest(db);
    await applyReply(db, JSON.stringify(v3.expectedOutput));
    const before = (await progressCounts(db)).ideas;
    const echo = (await db.insights.toArray()).find((i) => i.kind === 'echo')!;
    await setInsightStatus(db, echo.id, 'mine');
    expect((await progressCounts(db)).ideas).toBe(before + 1);
  });

  it('Close shows the newest pattern from the last two weeks, never an echo or a dismissed one', async () => {
    const { noticedForClose, setInsightStatus } = await import('../src/insights/loop');
    const v3 = (await import('../src/insights/analyst/v3.samples.json')).default;
    const { db } = await seeded();
    const now = Date.now();
    await buildRequest(db);
    await applyReply(db, JSON.stringify(v3.expectedOutput), now);
    const n = await noticedForClose(db, now);
    expect(n?.kind).not.toBe('echo');
    expect(n?.evidence[0]?.quote).toBeTruthy();
    await setInsightStatus(db, n!.id, 'dismissed');
    expect(await noticedForClose(db, now)).toBeNull();
    expect(await noticedForClose(db, now + 15 * 86_400_000)).toBeNull();
  });
});

describe('reply limits (owner, 9 Dec 2026)', () => {
  it('a refresh keeps up to 25 map ideas and 10 insights; anything past that is a runaway reply', async () => {
    const { REFRESH_LIMITS } = await import('../src/insights/loop');
    const { db } = await seeded();
    await buildRequest(db);
    const q = [{ entry: 'e1', quote: 'once I call, it’s real' }];
    const map = Array.from({ length: 30 }, (_, i) => ({ action: 'add', type: 'theme', label: `T${i}`, quotes: q, reason: 'r' }));
    const insights = Array.from({ length: 12 }, (_, i) => ({ kind: 'pattern', text: `I${i}`, quotes: q }));
    const r = await applyReply(db, JSON.stringify({ map, insights, prompts: [] }));
    expect(r.proposals).toBe(REFRESH_LIMITS.map);
    expect(r.insights).toBe(REFRESH_LIMITS.insights);
  });
});
