import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { canAnimate, tabDirection, withTransition } from '../src/ui/motion';

const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
const ORDER = ['today', 'journal', 'map', 'settings'] as const;

function fakeDoc(withVT: boolean) {
  const root = { dataset: {} as Record<string, string> };
  const startViewTransition = vi.fn((cb: () => void) => {
    cb();
    return { finished: Promise.resolve() };
  });
  return { doc: { documentElement: root, ...(withVT ? { startViewTransition } : {}) } as unknown as Document, root, startViewTransition };
}

describe('moving between screens (UX-2)', () => {
  it('slides the way you moved along the tab bar', () => {
    expect(tabDirection(ORDER, 'today', 'journal')).toBe('forward');
    expect(tabDirection(ORDER, 'map', 'today')).toBe('back');
    expect(tabDirection(ORDER, 'today', 'settings')).toBe('forward');
    expect(tabDirection(ORDER, 'settings', 'today')).toBe('back');
    expect(tabDirection(ORDER, 'today', 'today')).toBe('fade');
  });

  it('eases the change when the browser can', async () => {
    const { doc, root, startViewTransition } = fakeDoc(true);
    const update = vi.fn();
    withTransition(update, 'forward', doc);
    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(root.dataset.nav).toBe('forward');
    await Promise.resolve();
    await Promise.resolve();
    expect(root.dataset.nav).toBeUndefined();
  });

  it('older browsers still change screen, straight away', () => {
    const { doc } = fakeDoc(false);
    const update = vi.fn();
    expect(canAnimate(doc)).toBe(false);
    withTransition(update, 'up', doc);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('Reduce Motion: no transition, the change is instant', () => {
    const { doc, startViewTransition } = fakeDoc(true);
    const g = globalThis as { matchMedia?: unknown };
    const before = g.matchMedia;
    g.matchMedia = () => ({ matches: true });
    const update = vi.fn();
    withTransition(update, 'forward', doc);
    expect(startViewTransition).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
    g.matchMedia = before;
  });

  it('motion stays calm: shared timing tokens, small drifts, nothing bounces', () => {
    expect(css).toMatch(/::view-transition-old\(\*\),\s*::view-transition-new\(\*\)\s*\{\s*animation-duration:\s*var\(--dur\);\s*animation-timing-function:\s*var\(--ease\);/);
    for (const m of css.matchAll(/translate[XY]\((-?\d+)px\)/g)) expect(Math.abs(Number(m[1]))).toBeLessThanOrEqual(48);
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).not.toMatch(/cubic-bezier\([^)]*-\d|bounce|elastic/i);
  });
});
