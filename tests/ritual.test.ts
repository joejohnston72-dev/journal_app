import { describe, expect, it, vi } from 'vitest';
import { createEntry } from '../src/db/entries';
import { isGentleReturn, startMorning, todaysIntention, updateMorning, yesterdaysLine } from '../src/session/record';
import { writtenDays } from '../src/progress/streaks';
import { startFromLink, startLink } from '../src/session/link';
import { freshDb } from './helpers';

const S = (...d: string[]) => new Set(d);

describe('the remaining ritual ideas (RIT, UX-3)', () => {
  it("Yesterday's thread: one line from yesterday's page, never from the bin", async () => {
    const db = freshDb();
    await createEntry(db, { body: 'Walked to the harbour. The light was thin and gold.', originalDate: new Date(2026, 11, 7, 7).toISOString() });
    const binned = await createEntry(db, { body: 'Binned', originalDate: new Date(2026, 11, 7, 8).toISOString() });
    await db.entries.update(binned.id, { deletedAt: Date.now() });
    expect(await yesterdaysLine(db, new Date(2026, 11, 8, 7))).toBe('Walked to the harbour.');
    expect(await yesterdaysLine(db, new Date(2026, 11, 10, 7))).toBeNull();
  });

  it('Intention for the day shows on Today until the evening', async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20 }, new Date(2026, 11, 8, 7).getTime());
    await updateMorning(db, s.id, { intention: 'one long walk' });
    expect(await todaysIntention(db, new Date(2026, 11, 8, 12))).toBe('one long walk');
    expect(await todaysIntention(db, new Date(2026, 11, 8, 19))).toBeNull();
    expect(await todaysIntention(db, new Date(2026, 11, 9, 8))).toBeNull();
  });

  it('Gentle return: after 3 or more days away, not before, and not on the very first day', () => {
    expect(isGentleReturn(S('2026-12-04'), '2026-12-08')).toBe(true);
    expect(isGentleReturn(S('2026-12-05'), '2026-12-08')).toBe(false);
    expect(isGentleReturn(S(), '2026-12-08')).toBe(false);
    expect(isGentleReturn(S('2026-12-01', '2026-12-08'), '2026-12-08')).toBe(false);
  });

  it('Paper-first: a morning on paper counts like a written one', async () => {
    const db = freshDb();
    const s = await startMorning(db, { promptId: null, length: 20 }, new Date(2026, 11, 8, 7).getTime());
    expect((await writtenDays(db)).has('2026-12-08')).toBe(false);
    await updateMorning(db, s.id, { paperMinutes: 9 });
    expect((await writtenDays(db)).has('2026-12-08')).toBe(true);
  });

  it('Start my morning: ?begin opens the session once, then leaves the address clean', () => {
    const replaceState = vi.fn();
    expect(startFromLink({ search: '?begin', pathname: '/journal_app/', hash: '' }, { replaceState })).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/journal_app/');
    expect(startFromLink({ search: '', pathname: '/journal_app/', hash: '' }, { replaceState })).toBe(false);
    expect(startLink('https://joejohnston72-dev.github.io/journal_app/')).toBe('https://joejohnston72-dev.github.io/journal_app/?begin');
  });
});
