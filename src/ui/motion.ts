import { flushSync } from 'react-dom';

/**
 * UX-2: calm, fluid movement between screens. Uses the browser's View
 * Transitions (Safari 18 and later): the old screen eases out as the new one
 * eases in, 400 ms, nothing bounces. With Reduce Motion, or on an older
 * browser, the change happens straight away, as before.
 */
export type Direction = 'forward' | 'back' | 'up' | 'down' | 'fade';

/** Moving right along the tab bar slides forward; left slides back. */
export function tabDirection<T>(order: readonly T[], from: T, to: T): Direction {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a === -1 || b === -1 || a === b) return 'fade';
  return b > a ? 'forward' : 'back';
}

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };

export function canAnimate(doc: Document | undefined = globalThis.document): boolean {
  if (!doc || typeof (doc as DocWithVT).startViewTransition !== 'function') return false;
  return !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function withTransition(update: () => void, direction: Direction = 'fade', doc: Document | undefined = globalThis.document): void {
  if (!doc || !canAnimate(doc)) {
    update();
    return;
  }
  const root = doc.documentElement;
  root.dataset.nav = direction;
  const t = (doc as DocWithVT).startViewTransition!(() => flushSync(update));
  void t.finished.finally(() => {
    if (root.dataset.nav === direction) delete root.dataset.nav;
  });
}
