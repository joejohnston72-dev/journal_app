import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/db/entries';
import { applyHistory, historyBatches, historyPromptText, parseHistory, previewHistory, undoHistory } from '../src/imports/history';
import { getPendingRequest } from '../src/insights/loop';
import { freshDb } from './helpers';

const NOTE = `# 3 March 2024\nCouldn’t sleep. I keep saying yes to things I don’t want.\n\n# 4 March 2024\nWalked to the sea. Felt lighter.`;

const file = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'daybook-history',
    part: 1,
    parts: 1,
    entries: [
      { ref: 'h1', date: '2024-03-03', title: 'Saying yes', source: 'notes', prompt: 'What did you say yes to?', text: 'Couldn’t sleep. I keep saying yes to things I don’t want.' },
      { ref: 'h2', date: '2024-03-04', title: '', source: 'notes', prompt: null, text: 'Walked to the sea. Felt lighter.' },
      { ref: 'h3', date: '2025-01-10', title: 'Session', source: 'therapy', text: 'I think I learned to be useful so I would be wanted.' },
    ],
    course: [
      { day: '2099-01-01', text: 'Where do you feel most yourself?', why: 'Next in the course', followUp: 'When did you last feel that?' },
      { day: null, text: 'What would you stop doing?' },
    ],
    map: [{ action: 'add', type: 'pattern', label: 'Saying yes', note: 'Agreeing to avoid friction', quotes: [{ entry: 'h1', quote: 'I keep saying yes to things I don’t want' }], reason: 'Repeats' }],
    insights: [
      { kind: 'pattern', text: 'Usefulness and being wanted', quotes: [{ entry: 'h3', quote: 'learned to be useful so I would be wanted' }] },
      { kind: 'idea', text: 'Made up', quotes: [{ entry: 'h2', quote: 'words I never wrote' }] },
    ],
    ...extra,
  });

describe('history import (IMP-1, IMP-3)', () => {
  it('reads Claude’s file, also inside a code block, and refuses other files', () => {
    expect(parseHistory(file()).entries).toHaveLength(3);
    expect(parseHistory('Here you go:\n```json\n' + file() + '\n```').course).toHaveLength(2);
    expect(() => parseHistory('{"map": []}')).toThrow(/isn’t a history file/);
    expect(() => parseHistory('hello')).toThrow();
  });

  it('previews duplicates, bad and future dates, and changed wording', async () => {
    const db = freshDb();
    await createEntry(db, { body: 'Walked to the sea. Felt lighter.' });
    const f = parseHistory(
      file({
        entries: [
          { ref: 'h1', date: '2024-03-03', source: 'notes', text: 'Couldn’t sleep. I keep saying yes to things I don’t want.' },
          { ref: 'h2', date: '2024-03-04', source: 'notes', text: 'Walked to the sea. Felt lighter.' },
          { ref: 'h3', date: '2024-13-40', source: 'notes', text: 'Bad date' },
          { ref: 'h4', date: '2030-01-01', source: 'notes', text: 'Tidied up by Claude.' },
          { ref: 'h5', date: '2024-03-03', source: 'notes', text: 'Couldn’t  sleep. I keep saying yes to things I don’t want.' },
        ],
      }),
    );
    const rows = await previewHistory(db, f, [NOTE], '2026-12-08');
    expect(rows.map((r) => r.issues)).toEqual([[], ['duplicate'], ['bad-date', 'changed'], ['future', 'changed'], ['repeat']]);
    expect(rows.map((r) => r.include)).toEqual([true, false, false, true, false]);
  });

  it('adds entries with original dates, links answered prompts, plans the course, and checks quotes', async () => {
    const db = freshDb();
    const f = parseHistory(file());
    const r = await applyHistory(db, f, await previewHistory(db, f));
    expect(r.entries).toBe(3);
    expect(r.answered).toBe(1);
    expect(r.course).toBe(2);
    expect(r.analysis?.proposals).toBe(1);
    expect(r.analysis?.insights).toBe(1);
    expect(r.analysis?.rejected.join()).toMatch(/Made up/);

    const entries = await db.entries.orderBy('originalDate').toArray();
    expect(entries.map((e) => e.originalDate.slice(0, 10))).toEqual(['2024-03-03', '2024-03-04', '2025-01-10']);
    expect(entries.every((e) => e.kind === 'import')).toBe(true);
    expect(entries[2]!.source).toMatch(/^Therapy chat · History/);
    const answered = await db.prompts.get(entries[0]!.promptId!);
    expect(answered?.status).toBe('answered');
    const course = await db.prompts.where('status').equals('queued').toArray();
    expect(course.map((p) => p.text).sort()).toEqual(['What would you stop doing?', 'Where do you feel most yourself?']);
    expect(course.every((p) => p.scheduledFor)).toBe(true);
    expect(course.find((p) => p.followUp)?.followUp).toBe('When did you last feel that?');
    // Imported entries count as already read, so the next Refresh doesn't resend years of history.
    expect((await db.analysisRuns.toArray())[0]!.entries).toHaveProperty(entries[0]!.id);
  });

  it('keeps a Refresh file that was already sent to Claude', async () => {
    const db = freshDb();
    const pending = { id: 'p1', createdAt: 1, entries: {}, nodes: {}, mapSummary: '' };
    await db.meta.put({ key: 'insights.pendingRequest', value: pending });
    const f = parseHistory(file());
    await applyHistory(db, f, await previewHistory(db, f));
    expect(await getPendingRequest(db)).toEqual(pending);
  });

  it('importing the same file twice adds nothing new', async () => {
    const db = freshDb();
    const f = parseHistory(file());
    await applyHistory(db, f, await previewHistory(db, f));
    const again = await previewHistory(db, f);
    expect(again.every((r) => !r.include)).toBe(true);
    const r = await applyHistory(db, f, again);
    expect(r.entries).toBe(0);
    expect(r.course).toBe(0);
    expect(await db.entries.count()).toBe(3);
  });

  it('after a reinstall, re-importing the same file brings back prompts, map and insights without new entries', async () => {
    const phone = freshDb();
    const f = parseHistory(file());
    await applyHistory(phone, f, await previewHistory(phone, f));
    const mapBefore = (await phone.mapProposals.count()) + (await phone.mapNodes.count());
    const insightsBefore = await phone.insights.count();
    expect(mapBefore).toBeGreaterThan(0);

    // Reinstall: entries come back from the cloud, everything else is gone.
    const fresh = freshDb();
    for (const e of await phone.entries.toArray()) await createEntry(fresh, { body: e.body, originalDate: e.originalDate, kind: 'import' });
    const r = await applyHistory(fresh, f, await previewHistory(fresh, f));
    expect(r.entries).toBe(0);
    expect(await fresh.entries.count()).toBe(3);
    expect(r.course).toBe(2);
    expect((await fresh.mapProposals.count()) + (await fresh.mapNodes.count())).toBe(mapBefore);
    expect(await fresh.insights.count()).toBe(insightsBefore);

    // A third import doubles nothing up.
    await applyHistory(fresh, f, await previewHistory(fresh, f));
    expect((await fresh.mapProposals.count()) + (await fresh.mapNodes.count())).toBe(mapBefore);
    expect(await fresh.insights.count()).toBe(insightsBefore);
    expect(await fresh.prompts.where('source').equals('claude').count()).toBe(2);
  });

  it('undo moves the batch to the bin and takes its prompts off the calendar', async () => {
    const db = freshDb();
    const f = parseHistory(file());
    const { batchId } = await applyHistory(db, f, await previewHistory(db, f));
    const u = await undoHistory(db, batchId);
    expect(u).toEqual({ entries: 3, prompts: 2 });
    expect(await db.entries.count()).toBe(3);
    expect((await db.entries.toArray()).every((e) => e.deletedAt)).toBe(true);
    expect(await db.prompts.where('status').equals('queued').count()).toBe(0);
    expect((await db.mapProposals.toArray()).every((p) => p.status === 'rejected')).toBe(true);
    expect((await historyBatches(db))[0]!.undoneAt).toBeTruthy();
    expect(await undoHistory(db, batchId)).toEqual({ entries: 0, prompts: 0 });
  });

  it('fills today into the ready-made prompt', () => {
    const t = historyPromptText('2026-12-08');
    expect(t).toContain('Today is 2026-12-08');
    expect(t).toContain('"format": "daybook-history"');
    expect(t).toMatch(/word for word/);
  });
});

describe('history prompt samples (rule 5)', () => {
  it('the h3 sample imports cleanly: every entry is word for word from the note, every quote checks out', async () => {
    const { default: sample } = await import('../src/imports/history.h3.samples.json');
    const db = freshDb();
    const f = parseHistory(JSON.stringify(sample.expected));
    const rows = await previewHistory(db, f, [sample.input.note], sample.input.today);
    expect(rows.every((r) => r.issues.length === 0)).toBe(true);
    const r = await applyHistory(db, f, rows);
    expect(r.analysis?.rejected).toEqual([]);
    expect(r.entries).toBe(2);
  });
});

describe('Load a file (owner, 10 Dec 2026)', () => {
  it('one button and one paste box, with the old-journal steps tucked underneath', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const { LoadFile } = await import('../src/ui/HistoryImport');
    const html = renderToStaticMarkup(createElement(LoadFile));
    expect(html.match(/type="file"/g)).toHaveLength(1);
    expect(html).toContain('Load a file');
    expect(html).toContain('Bringing in your old journal?');
    expect(html).toContain('Copy the prompt');
    expect(html).not.toContain('Import preview');
  });
});

describe('room for more (owner, 9 Dec 2026)', () => {
  it('a history file can bring far more than one refresh: 40 map ideas and 20 insights all land', async () => {
    const db = freshDb();
    const entries = Array.from({ length: 40 }, (_, i) => ({ ref: `h${i + 1}`, date: `2020-01-${String((i % 28) + 1).padStart(2, '0')}`, source: 'notes', text: `Day ${i + 1}: I noticed thing number ${i + 1} today.` }));
    const map = entries.map((e, i) => ({ action: 'add', type: 'theme', label: `Theme ${i + 1}`, quotes: [{ entry: e.ref, quote: `I noticed thing number ${i + 1} today` }], reason: 'r' }));
    const insights = entries.slice(0, 20).map((e, i) => ({ kind: 'pattern', text: `Insight ${i + 1}`, quotes: [{ entry: e.ref, quote: `thing number ${i + 1}` }] }));
    const f = parseHistory(JSON.stringify({ format: 'daybook-history', entries, course: [], map, insights }));
    const r = await applyHistory(db, f, await previewHistory(db, f));
    expect(r.analysis?.proposals).toBe(40);
    expect(r.analysis?.insights).toBe(20);
  });

  it('the prompts ask for more, and say so in a new version', async () => {
    const { ANALYST_INSTRUCTIONS, ANALYST_VERSION } = await import('../src/insights/analyst');
    expect(ANALYST_VERSION).toBe('v5');
    expect(ANALYST_INSTRUCTIONS).toMatch(/Up to 15 changes/);
    expect(ANALYST_INSTRUCTIONS).toMatch(/1–6 short observations/);
    expect(ANALYST_INSTRUCTIONS).toMatch(/Echoes: up to 3/);
    const t = historyPromptText('2026-12-09');
    expect(t).toMatch(/history prompt h3/);
    expect(t).toMatch(/up to 60 nodes/);
    expect(t).toMatch(/Up to 25 short observations/);
    expect(t).toMatch(/Echoes\. Up to 8/);
  });
});
