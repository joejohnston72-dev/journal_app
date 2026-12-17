import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeStreak } from '../src/progress/streaks';
import { arcLabel } from '../src/progress/arc';
import { DotArc } from '../src/ui/DotArc';

const S = (...d: string[]) => new Set(d);
const TODAY = '2026-12-07';
const five = computeStreak(S('2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06'), TODAY);

describe('dot arc on Today (PROG-1, UX-4)', () => {
  it('VoiceOver hears the line and whether today is kept', () => {
    expect(arcLabel(five)).toBe('Five of the last seven days; today not yet');
    expect(arcLabel(computeStreak(S(TODAY), TODAY))).toBe('One of the last seven days; today kept');
  });

  it('draws kept mornings with ripples, missed days quietly, today as an open ring', () => {
    const html = renderToStaticMarkup(<DotArc streak={five} />);
    expect(html.match(/class="arc-ripple"/g)).toHaveLength(5);
    expect(html.match(/class="arc-missed"/g)).toHaveLength(1);
    expect(html.match(/class="arc-open"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Five of the last seven days; today not yet"');
    expect(html).toContain('<figcaption aria-hidden="true">Five of the last seven days</figcaption>');
  });

  it('never shows a number or a flame', () => {
    const html = renderToStaticMarkup(<DotArc streak={five} />);
    expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/\d|🔥/);
  });
});

describe('no time picker on Today (owner, 10 Dec 2026)', () => {
  it('Today has no length chips; Meditate offers the sit presets as chips, no dropdown', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(new URL('../src/ui/Today.tsx', import.meta.url), 'utf8')).not.toContain('length-chips');
    const { Meditate } = await import('../src/ui/session/Meditate');
    const html = renderToStaticMarkup(<Meditate onProgress={() => {}} onDone={() => {}} />);
    expect(html).not.toContain('<select');
    const chips = html.slice(html.indexOf('aria-label="How long to sit?"'));
    expect(chips.match(/role="radio"/g)).toHaveLength(5);
    expect(chips).toMatch(/aria-checked="true"[^>]*>10/);
  });
});
