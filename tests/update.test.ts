import { describe, expect, it, vi } from 'vitest';
import { FRESH_LAUNCH_MS, keepUpToDate } from '../src/lib/update';

function setup(hasController: boolean) {
  const on: Record<string, (() => void)[]> = {};
  const listen = (k: string, f: () => void) => (on[k] ??= []).push(f);
  const reg = { update: vi.fn(() => Promise.resolve()) };
  let t = 0;
  const doc = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: (k: string, f: () => void) => listen(`doc:${k}`, f) };
  const sw = { controller: hasController ? {} : null, register: vi.fn(() => Promise.resolve(reg)), addEventListener: (k: string, f: () => void) => listen(`sw:${k}`, f) };
  const reload = vi.fn();
  keepUpToDate('sw.js', { sw: sw as never, doc: doc as never, reload, now: () => t });
  const fire = (k: string) => on[k]?.forEach((f) => f());
  return { reg, doc, reload, fire, setTime: (n: number) => (t = n) };
}

describe('getting new versions onto the phone (UX-3)', () => {
  it('checks for an update each time the app comes back to the front', async () => {
    const s = setup(true);
    await Promise.resolve();
    s.fire('doc:visibilitychange');
    expect(s.reg.update).toHaveBeenCalledTimes(1);
  });

  it('just opened: switches to the new version straight away', () => {
    const s = setup(true);
    s.setTime(FRESH_LAUNCH_MS - 1);
    s.fire('sw:controllerchange');
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('in use: waits until the app goes to the background, never mid-writing', () => {
    const s = setup(true);
    s.setTime(60_000);
    s.fire('sw:controllerchange');
    expect(s.reload).not.toHaveBeenCalled();
    s.doc.visibilityState = 'hidden';
    s.fire('doc:visibilitychange');
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('first install never reloads', () => {
    const s = setup(false);
    s.fire('sw:controllerchange');
    expect(s.reload).not.toHaveBeenCalled();
  });
});
