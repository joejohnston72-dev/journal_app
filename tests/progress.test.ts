import { describe, expect, it } from 'vitest';
import { duration, milestone, monthDots, writingTime, WRITING_GAP_MS } from '../src/progress/summary';

describe('Progress view (PROG-1, PROG-2)', () => {
  it('writing time counts each revision and short pauses, not long breaks', () => {
    const revs = [
      { entryId: 'a', openedAt: 0, savedAt: 60_000 },
      { entryId: 'a', openedAt: 90_000, savedAt: 150_000 }, // 30 s pause counts
      { entryId: 'a', openedAt: 150_000 + WRITING_GAP_MS + 1, savedAt: 150_000 + WRITING_GAP_MS + 1 + 60_000 }, // long break doesn't
      { entryId: 'b', openedAt: 0, savedAt: 30_000 },
    ];
    expect(writingTime(revs)).toBe(60_000 + 30_000 + 60_000 + 60_000 + 30_000);
  });

  it('shows time in plain hours and minutes', () => {
    expect(duration(102 * 60_000)).toBe('1h 42m');
    expect(duration(25 * 60_000)).toBe('25m');
    expect(duration(0)).toBe('0m');
  });

  it('the month: kept mornings, quiet past days, today, days ahead', () => {
    const cells = monthDots(new Set(['2026-12-01', '2026-12-07']), 2026, 11, '2026-12-08').filter(Boolean);
    expect(cells).toHaveLength(31);
    expect(cells[0]).toMatchObject({ n: 1, state: 'kept' });
    expect(cells[1]).toMatchObject({ n: 2, state: 'missed' });
    expect(cells[7]).toMatchObject({ n: 8, state: 'today' });
    expect(cells[8]).toMatchObject({ n: 9, state: 'ahead' });
  });

  it('a milestone is one quiet line, only in the week it happens', () => {
    const days = [...Array.from({ length: 99 }, (_, i) => `2025-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`), '2026-12-04'];
    expect(milestone(days, '2026-12-08')).toMatch(/^A quiet milestone on \w+: your hundredth page\.$/);
    expect(milestone(days, '2026-12-20')).toBeNull();
    expect(milestone(['2026-12-08'], '2026-12-08')).toBeNull();
  });
});
