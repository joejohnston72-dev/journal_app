import type { Streak } from './streaks';

/**
 * PROG-1 on Today: the dot arc — week dots rising like a sunrise over a
 * horizon line, with a ripple round each morning kept. Oldest day on the left,
 * today on the right. Pure geometry and copy; the drawing lives in Today.tsx.
 */

export type ArcState = 'written' | 'missed' | 'open';

export interface ArcDot {
  day: string;
  x: number;
  y: number;
  /** written = a morning kept; missed = a past day without one; open = today, not yet. */
  state: ArcState;
  today: boolean;
}

/** SVG viewBox for the arc: 220 × 64, horizon at y = 60. */
export const ARC = { width: 220, height: 64, horizon: 60 } as const;

export function arcDots(week: Streak['week']): ArcDot[] {
  const last = week.length - 1;
  return week.map((w, i) => {
    const t = last > 0 ? i / last : 0.5;
    const today = i === last;
    return {
      day: w.day,
      x: Math.round(14 + t * 192),
      y: Math.round((54 - 34 * Math.sin(Math.PI * t)) * 10) / 10,
      state: w.written ? 'written' : today ? 'open' : 'missed',
      today,
    };
  });
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

/** The line under the arc. Counts, never scolds (brief → Calm UI rule 9). */
export function arcLine(s: Streak): string {
  const kept = s.week.filter((w) => w.written).length;
  if (kept === 0) return s.longest > 0 ? 'Welcome back. Any day is a good day to begin again.' : 'Your mornings will gather here.';
  if (kept === s.week.length) return 'Every morning this week';
  return `${WORDS[kept]} of the last seven mornings`;
}

/** What VoiceOver reads for the arc: the line, plus whether today is kept yet. */
export function arcLabel(s: Streak): string {
  return `${arcLine(s)}; ${s.writtenToday ? 'today kept' : 'today not yet'}`;
}
