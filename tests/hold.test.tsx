import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { HOLD_MS, HoldGesture, irisRadius } from '../src/ui/hold';
import { HoldToBegin } from '../src/ui/HoldToBegin';

function fakeTimers() {
  let pending: { fn: () => void; at: number } | null = null;
  let now = 0;
  return {
    timers: { set: (fn: () => void, ms: number) => (pending = { fn, at: now + ms }), clear: () => (pending = null) },
    advance(ms: number) {
      now += ms;
      if (pending && pending.at <= now) {
        const p = pending;
        pending = null;
        p.fn();
      }
    },
  };
}

describe('Hold to begin (UX-1, UX-4)', () => {
  it('begins only after a full 1.5 s hold', () => {
    const t = fakeTimers();
    const begin = vi.fn();
    const g = new HoldGesture(begin, HOLD_MS, t.timers);
    g.press();
    t.advance(1499);
    expect(begin).not.toHaveBeenCalled();
    t.advance(1);
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it('letting go early does nothing', () => {
    const t = fakeTimers();
    const begin = vi.fn();
    const g = new HoldGesture(begin, HOLD_MS, t.timers);
    g.press();
    t.advance(1000);
    g.release();
    t.advance(5000);
    expect(begin).not.toHaveBeenCalled();
  });

  it('keyboard and VoiceOver begin straight away, once', () => {
    const begin = vi.fn();
    const g = new HoldGesture(begin, HOLD_MS, fakeTimers().timers);
    g.activate();
    g.activate();
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it('the hold length matches the design token', () => {
    const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
    expect(tokens).toContain(`--dur-hold: ${HOLD_MS}ms;`);
  });

  it('is a real button with its label', () => {
    const html = renderToStaticMarkup(<HoldToBegin label="Hold to begin" onBegin={() => {}} />);
    expect(html).toMatch(/<button[^>]*class="hold-button"[^>]*>Hold to begin<\/button>/);
  });
});

describe('iris opening (UX-4)', () => {
  it('reaches the farthest corner, so the page opens past the edges', () => {
    // Centre of an iPhone screen: half the diagonal.
    expect(irisRadius(195, 422, 390, 844)).toBe(Math.ceil(Math.hypot(195, 422)));
    // From the top-left corner it must reach the bottom-right.
    expect(irisRadius(0, 0, 390, 844)).toBe(Math.ceil(Math.hypot(390, 844)));
  });

  it('takes no time with Reduce Motion', () => {
    const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
    const reduce = tokens.slice(tokens.indexOf('prefers-reduced-motion'));
    expect(reduce).toMatch(/--dur-iris:\s*0ms/);
  });
});

describe('ring, then iris (owner spec, 8 Dec)', () => {
  it('the orange grows from the completed ring to fill the screen, then the page fades in', async () => {
    const { RING_OUTER, IRIS_BEAT_MS } = await import('../src/ui/hold');
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
    expect(RING_OUTER * 232).toBeCloseTo(113.5);
    expect(css).toMatch(/\.flood\s*\{[^}]*background:\s*var\(--accent\);/);
    expect(css).toMatch(/\.iris\s*\{[^}]*animation:\s*fade-in var\(--dur\) var\(--ease\) var\(--dur-iris\) backwards;/);
    expect(IRIS_BEAT_MS).toBeGreaterThan(0);
    expect(IRIS_BEAT_MS).toBeLessThan(400);
    expect(css).toMatch(/\.hold\[data-done\] \.hold-fill\s*\{\s*stroke-dashoffset:\s*0;/);
  });
});
