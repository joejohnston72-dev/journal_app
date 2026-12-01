import { describe, expect, it } from 'vitest';
import { computeStreak, getStreak, streakLine } from '../src/progress/streaks';
import { createEntry, moveToBin } from '../src/db/entries';
import { recordSession } from '../src/prompts/library';
import { freshDb } from './helpers';

const S = (...d: string[]) => new Set(d);

describe('streaks (PROG-1)', () => {
  it('counts consecutive days ending today', () => {
    const s = computeStreak(S('2026-11-29', '2026-11-30', '2026-12-01'), '2026-12-01');
    expect(s).toMatchObject({ current: 3, longest: 3, graceUsed: 0, writtenToday: true });
  });

  it('today not written yet does not break the streak', () => {
    const s = computeStreak(S('2026-11-29', '2026-11-30'), '2026-12-01');
    expect(s).toMatchObject({ current: 2, writtenToday: false });
    expect(streakLine(s)).toBe('2 days of writing. Today is still open.');
  });

  it('bridges one missed day (grace), counts only written days', () => {
    const s = computeStreak(S('2026-11-27', '2026-11-28', '2026-11-30', '2026-12-01'), '2026-12-01');
    expect(s).toMatchObject({ current: 4, graceUsed: 1 });
  });

  it('two missed days in a row end the streak', () => {
    const s = computeStreak(S('2026-11-25', '2026-11-26', '2026-11-27', '2026-12-01'), '2026-12-01');
    expect(s).toMatchObject({ current: 1, longest: 3 });
  });

  it('no streak: warm copy, never guilt', () => {
    expect(streakLine(computeStreak(S(), '2026-12-01'))).toBe('Your days of writing will gather here.');
    const lapsed = computeStreak(S('2026-11-01'), '2026-12-01');
    expect(lapsed.current).toBe(0);
    expect(streakLine(lapsed)).not.toMatch(/broke|lost|miss/i);
  });

  it('week dots are the last 7 days, oldest first', () => {
    const s = computeStreak(S('2026-11-25', '2026-12-01'), '2026-12-01');
    expect(s.week.map((w) => w.day)).toEqual(['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
    expect(s.week.map((w) => w.written)).toEqual([true, false, false, false, false, false, true]);
  });

  it('crosses month and year boundaries', () => {
    expect(computeStreak(S('2026-12-30', '2026-12-31', '2027-01-01'), '2027-01-01').current).toBe(3);
  });

  it('reads entries and sessions; ignores binned and empty entries', async () => {
    const db = freshDb();
    const now = new Date(2026, 11, 1, 9);
    const day = (d: number) => new Date(2026, 10, d, 9).toISOString();
    await createEntry(db, { body: 'a', originalDate: day(29) });
    await createEntry(db, { body: '   ', originalDate: day(30) });
    const binned = await createEntry(db, { body: 'b', originalDate: day(28) });
    await moveToBin(db, binned.id);
    await recordSession(db, { promptId: null, entryId: null, rating: 4, note: null }, now.getTime());
    const s = await getStreak(db, now);
    // 29th written, 30th empty (grace), 1st via session.
    expect(s).toMatchObject({ current: 2, graceUsed: 1, writtenToday: true });
  });
});
