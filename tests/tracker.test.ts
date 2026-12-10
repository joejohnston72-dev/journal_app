import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { freshDb } from './helpers';
import { createEntry, moveToBin, todaysEntryNumber } from '../src/db/entries';
import { isoWeek } from '../src/lib/format';
import { cleanPromptText } from '../src/prompts/clean';

describe('prompt clean-up on Today (PRM-1, UX-4)', () => {
  it('shows just the question, dropping the label and list steps Joe saw', () => {
    const raw =
      'Philosophy: The universe is 13.8 billion years old, and your life is a blink. Does that make your problems smaller, or your life meaningless? Can both be true? Philosophy day. 1. Answer the question.';
    expect(cleanPromptText(raw)).toBe(
      'The universe is 13.8 billion years old, and your life is a blink. Does that make your problems smaller, or your life meaningless? Can both be true?',
    );
  });

  it('leaves ordinary prompts alone', () => {
    for (const t of ['What would make today feel full?', 'Write about a door you closed. What did it open?', 'Name three small things you noticed yesterday.'])
      expect(cleanPromptText(t)).toBe(t);
  });
});

describe('ISO week number', () => {
  it('follows ISO 8601 at the year edges', () => {
    expect(isoWeek(new Date(2026, 11, 10))).toEqual({ week: 50, year: 2026 });
    expect(isoWeek(new Date(2027, 0, 1))).toEqual({ week: 53, year: 2026 });
    expect(isoWeek(new Date(2026, 0, 1))).toEqual({ week: 1, year: 2026 });
    expect(isoWeek(new Date(2024, 11, 30))).toEqual({ week: 1, year: 2025 });
  });
});

describe('entry tracker (CAP-6)', () => {
  it('stamps each new entry with its number, ISO week and date, and never reuses a number', async () => {
    const db = freshDb();
    const a = await createEntry(db, { body: 'one', originalDate: new Date(2026, 11, 9, 7).toISOString() });
    const b = await createEntry(db, { body: 'two', originalDate: new Date(2026, 11, 10, 7).toISOString() });
    await moveToBin(db, b.id);
    const c = await createEntry(db, { body: 'three', originalDate: new Date(2026, 11, 10, 8).toISOString() });
    expect(a.stamp).toMatchObject({ number: 1, isoWeek: 50, isoYear: 2026, weekday: 'Wednesday', day: '2026-12-09', year: 2026 });
    expect(b.stamp?.number).toBe(2);
    expect(c.stamp?.number).toBe(3);
    expect((await db.entries.get(c.id))?.stamp?.weekday).toBe('Thursday');
  });

  it('Today shows the next number before writing, then that entry’s number', async () => {
    const db = freshDb();
    const now = new Date(2026, 11, 10, 7);
    await createEntry(db, { body: 'old', originalDate: new Date(2026, 11, 9, 7).toISOString() });
    expect(await todaysEntryNumber(db, now)).toBe(2);
    await createEntry(db, { body: 'today', originalDate: now.toISOString() });
    expect(await todaysEntryNumber(db, now)).toBe(2);
  });

  it('Today shows the tracker line under the date', () => {
    const src = readFileSync(new URL('../src/ui/Today.tsx', import.meta.url), 'utf8');
    expect(src).toContain('today-tracker');
    expect(src).toMatch(/Week \{isoWeek\(now\)\.week\}/);
    expect(src).toContain('Entry ${entryNo}');
  });
});

describe('Hold to begin stays a circle (UX-4)', () => {
  it('the button has an explicit square size, not a text-sized width', () => {
    const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
    const fix = css.slice(css.indexOf('Hold to begin fix'));
    expect(fix).toMatch(/width: 69%;\s*height: 69%;/);
    expect(fix).toContain('aspect-ratio: 1');
  });
});

describe('one prompt a day, no categories (owner, 10 Dec 2026)', () => {
  it('new prompts are stored as the question only', async () => {
    const { importPrompts } = await import('../src/prompts/library');
    const db = freshDb();
    await importPrompts(db, [{ text: 'Personal: What did you notice this week? Personal day. 2. Answer the question.' }], 'claude');
    expect((await db.prompts.toArray()).map((p) => p.text)).toEqual(['What did you notice this week?']);
  });

  it('the Claude prompts ask for the question only', async () => {
    const { ANALYST_INSTRUCTIONS } = await import('../src/insights/analyst');
    const { historyPromptText } = await import('../src/imports/history');
    expect(ANALYST_INSTRUCTIONS).toMatch(/no category label/);
    expect(historyPromptText('2026-12-10')).toMatch(/leave out any category label/);
  });
});
