import { describe, expect, it } from 'vitest';
import { canMove, monthDays, moveBlockedReason } from '../src/progress/calendar';
import { importPrompts, localDay, markAnswered, todaysPrompt } from '../src/prompts/library';
import { movePrompt, promptsInRange, scheduleUnscheduled } from '../src/prompts/schedule';
import type { Prompt } from '../src/db/schema';
import { freshDb } from './helpers';

const P = (o: Partial<Prompt>): Prompt => ({ id: 'x', text: 't', status: 'queued', scheduledFor: '2026-12-05', ...o }) as Prompt;
const today = '2026-12-01';

describe('calendar (PROG-2, PRM-5)', () => {
  it('month grid starts on Monday and pads to whole weeks', () => {
    const dec = monthDays(2026, 11); // 1 Dec 2026 is a Tuesday
    expect(dec[0]).toBeNull();
    expect(dec[1]).toBe('2026-12-01');
    expect(dec.filter(Boolean)).toHaveLength(31);
    expect(dec.length % 7).toBe(0);
  });

  it('only unshown prompts on today or later can move', () => {
    expect(canMove(P({}), today)).toBe(true);
    expect(canMove(P({ status: 'served', scheduledFor: today }), today)).toBe(false);
    expect(canMove(P({ scheduledFor: '2026-11-30' }), today)).toBe(false);
  });

  it('never moves onto a past day or a day already shown', () => {
    expect(moveBlockedReason(P({}), '2026-11-30', undefined, today)).toMatch(/Past days/);
    expect(moveBlockedReason(P({}), today, P({ id: 'y', status: 'served', scheduledFor: today }), today)).toMatch(/already been shown/);
    expect(moveBlockedReason(P({}), '2026-12-09', P({ id: 'y', scheduledFor: '2026-12-09' }), today)).toBeNull();
  });

  it('moving onto a planned day swaps, keeping one prompt per day', async () => {
    const db = freshDb();
    await importPrompts(db, [{ text: 'A?' }, { text: 'B?' }, { text: 'C?' }], 'own');
    await scheduleUnscheduled(db, localDay());
    const before = await promptsInRange(db, '2000-01-01', '2999-12-31');
    const a = [...before.values()].find((p) => p.text === 'A?')!;
    const c = [...before.values()].find((p) => p.text === 'C?')!;
    await movePrompt(db, a.id, c.scheduledFor!);
    const after = await promptsInRange(db, '2000-01-01', '2999-12-31');
    expect(after.size).toBe(before.size);
    expect(after.get(c.scheduledFor!)!.text).toBe('A?');
    expect(after.get(a.scheduledFor!)!.text).toBe('C?');
    // Today serves what the calendar says, once the days before it are answered (unanswered ones carry forward).
    for (const p of after.values()) if (p.text !== 'A?') await markAnswered(db, p.id);
    const [y, m, d] = c.scheduledFor!.split('-').map(Number);
    expect((await todaysPrompt(db, new Date(y!, m! - 1, d!, 8)))?.text).toBe('A?');
  });
});
