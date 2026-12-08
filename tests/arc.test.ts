import { describe, expect, it } from 'vitest';
import { computeStreak } from '../src/progress/streaks';
import { arcDots, arcLine } from '../src/progress/arc';

const S = (...d: string[]) => new Set(d);
const TODAY = '2026-12-07';

describe('dot arc on Today (PROG-1)', () => {
  it('draws seven days, oldest left, today right, highest in the middle', () => {
    const dots = arcDots(computeStreak(S(), TODAY).week);
    expect(dots).toHaveLength(7);
    expect(dots[0]).toMatchObject({ day: '2026-12-01', x: 14, y: 54, today: false });
    expect(dots[3]).toMatchObject({ x: 110, y: 20 });
    expect(dots[6]).toMatchObject({ day: TODAY, x: 206, y: 54, today: true });
  });

  it('marks kept, missed and today-still-open differently', () => {
    const s = computeStreak(S('2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06'), TODAY);
    expect(arcDots(s.week).map((d) => d.state)).toEqual(['written', 'written', 'missed', 'written', 'written', 'written', 'open']);
    expect(arcLine(s)).toBe('Five of the last seven mornings');
  });

  it('today written shows as kept', () => {
    const s = computeStreak(S(TODAY), TODAY);
    expect(arcDots(s.week)[6]!.state).toBe('written');
    expect(arcLine(s)).toBe('One of the last seven mornings');
  });

  it('a full week says so plainly', () => {
    const days = ['01', '02', '03', '04', '05', '06', '07'].map((d) => `2026-12-${d}`);
    expect(arcLine(computeStreak(S(...days), TODAY))).toBe('Every morning this week');
  });

  it('an empty week welcomes, never scolds', () => {
    expect(arcLine(computeStreak(S(), TODAY))).toBe('Your mornings will gather here.');
    expect(arcLine(computeStreak(S('2026-11-01', '2026-11-02'), TODAY))).toBe('Welcome back. Any day is a good day to begin again.');
  });
});
