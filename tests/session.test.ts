import { describe, expect, it } from 'vitest';
import { LENGTHS, STAGES, nextStage, planFor, savedLength, saveLength, stageBar } from '../src/session/plan';
import { bellsBetween, clock, newSit, pause, remainingMs, resume, satMs, start, stop, tick } from '../src/session/timer';

describe('session plan (RIT-1)', () => {
  it('has the five stages in order, starting at the prompt (no brew stage)', () => {
    expect(STAGES).toEqual(['prompt', 'write', 'reflect', 'meditate', 'close']);
    expect(nextStage('meditate')).toBe('close');
    expect(nextStage('close')).toBeNull();
  });

  it('every length fits, leaves room for the untimed stages, and sits a brief preset', () => {
    for (const n of LENGTHS) {
      const p = planFor(n);
      expect(p.write + p.sit).toBeLessThanOrEqual(n);
      expect([5, 10, 15, 20, 30]).toContain(p.sit);
    }
  });

  it('the stage bar fills behind you and as you go', () => {
    expect(stageBar('write', 0.5).map((s) => s.fill)).toEqual([1, 0.5, 0, 0, 0]);
    expect(stageBar('prompt', 2)[0]!.fill).toBe(1);
  });

  it('remembers how long you have', () => {
    const o: Record<string, string> = {};
    const s = { getItem: (k: string) => o[k] ?? null, setItem: (k: string, v: string) => void (o[k] = v) };
    expect(savedLength(s)).toBe(20);
    saveLength(30, s);
    expect(savedLength(s)).toBe(30);
    o['daybook.sessionLength'] = '7';
    expect(savedLength(s)).toBe(20);
  });
});

const MIN = 60_000;

describe('meditation timer (RIT-2)', () => {
  it('runs from the clock: a long gap (phone asleep) lands on the right time', () => {
    let s = start(newSit(10), 0);
    expect(s.state).toBe('running');
    s = tick(s, 4 * MIN);
    expect(remainingMs(s, 4 * MIN)).toBe(6 * MIN);
    s = tick(s, 99 * MIN);
    expect(s.state).toBe('finished');
    expect(satMs(s, 99 * MIN)).toBe(10 * MIN);
  });

  it('settles in first, then runs', () => {
    let s = start(newSit(5, { settleSeconds: 30 }), 0);
    expect(s.state).toBe('settling');
    expect(satMs(s, 20_000)).toBe(0);
    s = tick(s, 30_000);
    expect(s.state).toBe('running');
    expect(satMs(s, 90_000)).toBe(MIN);
  });

  it('pausing stops the clock; resuming picks up where it was', () => {
    let s = start(newSit(10), 0);
    s = pause(s, 3 * MIN);
    expect(remainingMs(s, 8 * MIN)).toBe(7 * MIN);
    s = resume(s, 8 * MIN);
    expect(remainingMs(s, 9 * MIN)).toBe(6 * MIN);
    s = tick(s, 15 * MIN);
    expect(s.state).toBe('finished');
  });

  it('ending early keeps the minutes sat', () => {
    let s = start(newSit(10), 0);
    s = stop(s, 4 * MIN);
    expect(s.state).toBe('abandoned');
    expect(satMs(s, 50 * MIN)).toBe(4 * MIN);
  });

  it('rings start, each interval and end, once each, even after a late tick', () => {
    const s0 = newSit(15, { intervalMinutes: 5 });
    const s1 = start(s0, 0);
    expect(bellsBetween(s1, s0, 0, 0)).toEqual(['start']);
    const s2 = tick(s1, 11 * MIN);
    expect(bellsBetween(s2, s1, 0, 11 * MIN)).toEqual(['interval', 'interval']);
    const s3 = tick(s2, 20 * MIN);
    expect(bellsBetween(s3, s2, 11 * MIN, 20 * MIN)).toEqual(['end']);
    expect(bellsBetween(tick(s3, 21 * MIN), s3, 20 * MIN, 21 * MIN)).toEqual([]);
  });

  it('shows minutes and seconds', () => {
    expect(clock(8 * MIN + 42_000)).toBe('8:42');
    expect(clock(0)).toBe('0:00');
  });
});

import { freshDb } from './helpers';
import { countWords, excerpt, onThisDay, startMorning, updateMorning, yesterdaysIntention } from '../src/session/record';
import { createEntry, moveToBin } from '../src/db/entries';
import { writtenDays } from '../src/progress/streaks';

describe('session record (RIT-1, PROG-1)', () => {
  it('is saved at the start and filled in as it goes', async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20 }, new Date(2026, 11, 8, 7).getTime());
    expect((await db.sessions.get(s.id))?.stage).toBe('prompt');
    await updateMorning(db, s.id, { stage: 'close', sitSeconds: 600, intention: 'finish the proposal', completedAt: 1 });
    expect(await db.sessions.get(s.id)).toMatchObject({ stage: 'close', sitSeconds: 600, intention: 'finish the proposal' });
  });

  it("Prompt shows yesterday's intention", async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20 }, new Date(2026, 11, 7, 7).getTime());
    await updateMorning(db, s.id, { intention: '  a long walk ' });
    expect(await yesterdaysIntention(db, new Date(2026, 11, 8, 7))).toBe('a long walk');
    expect(await yesterdaysIntention(db, new Date(2026, 11, 9, 7))).toBeNull();
  });

  it('a morning counts if you wrote or sat, not just for opening a session', async () => {
    const db = freshDb();
    const day = new Date(2026, 11, 8, 7).getTime();
    const s = await startMorning(db, { promptId: null, length: 20 }, day);
    expect((await writtenDays(db)).has('2026-12-08')).toBe(false);
    await updateMorning(db, s.id, { sitSeconds: 300 });
    expect((await writtenDays(db)).has('2026-12-08')).toBe(true);
  });

  it('On this day: an earlier year, never from the bin', async () => {
    const db = freshDb();
    const kept = await createEntry(db, { body: 'I want a quieter December than last. And more.', originalDate: new Date(2025, 11, 8, 9).toISOString() });
    const binned = await createEntry(db, { body: 'Binned thought.', originalDate: new Date(2024, 11, 8, 9).toISOString() });
    await moveToBin(db, binned.id);
    const otd = await onThisDay(db, new Date(2026, 11, 8, 7));
    expect(otd).toEqual({ entryId: kept.id, yearsAgo: 1, excerpt: 'I want a quieter December than last.' });
    expect(await onThisDay(db, new Date(2026, 11, 9, 7))).toBeNull();
  });

  it('excerpts and word counts', () => {
    expect(excerpt('x'.repeat(200))).toHaveLength(140);
    expect(countWords('  one two\nthree ')).toBe(3);
    expect(countWords('')).toBe(0);
  });
});

describe('sit length and open-ended writing (owner, 10 Dec 2026)', async () => {
  const { savedSit, saveSit, openEndedProgress } = await import('../src/session/plan');
  it('remembers the sit length chosen on Meditate', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(savedSit(s)).toBe(10);
    saveSit(20, s);
    expect(savedSit(s)).toBe(20);
  });
  it('writing has no target: the bar grows but never fills', () => {
    expect(openEndedProgress(0)).toBe(0);
    expect(openEndedProgress(60 * 60_000)).toBeLessThan(1);
    expect(openEndedProgress(20 * 60_000)).toBeGreaterThan(openEndedProgress(10 * 60_000));
  });
});
