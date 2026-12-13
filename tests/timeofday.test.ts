import { describe, expect, it } from 'vitest';
import { partOfDay, questionSalutation } from '../src/ui/timeOfDay';

describe('time-of-day wording follows the clock (owner, 13 Dec 2026)', () => {
  const at = (h: number) => new Date(2026, 11, 13, h, 30);
  it('names the right part of the day', () => {
    expect([5, 11, 12, 16, 17, 21, 22, 2].map((h) => partOfDay(at(h)))).toEqual([
      'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night',
    ]);
  });
  it('greets the prompt for the actual time', () => {
    expect(questionSalutation(at(8))).toBe('A question for this morning,');
    expect(questionSalutation(at(14))).toBe('A question for this afternoon,');
    expect(questionSalutation(at(19))).toBe('A question for this evening,');
    expect(questionSalutation(at(23))).toBe('A question for tonight,');
  });
});
