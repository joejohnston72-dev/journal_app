import { flushSync } from 'react-dom';

/**
 * UX-2: calm, fluid movement between screens. Uses the browser's View
 * Transitions (Safari 18 and later): the old screen eases out as the new one
 * eases in, 400 ms, nothing bounces. With Reduce Motion on, screens still
 * cross-fade (no sliding), the way iOS itself does it. An older browser
 * gets a plain fade-in from CSS. Inside a session, 'stage' keeps the bar
 * still while the content drifts and the stage's colour melts into the next.
 */
export type Direction = 'forward' | 'back' | 'up' | 'down' | 'fade' | 'stage' | 'stage-back';

/** Moving right along the tab bar slides forward; left slides back. */
export function tabDirection<T>(order: readonly T[], from: T, to: T): Direction {
  const a = order.indexOf(from);
  const b = order.indexOf(to);
  if (a === -1 || b === -1 || a === b) return 'fade';
  return b > a ? 'forward' : 'back';
}

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready?: Promise<void> } };

export function canAnimate(doc: Document | undefined = globalThis.document): boolean {
  return !!doc && typeof (doc as DocWithVT).startViewTransition === 'function';
}

export function reducedMotion(): boolean {
  return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Plain-English motion status for Settings, so a missing animation can be explained. */
export function motionStatus(doc: Document | undefined = globalThis.document): string {
  if (!canAnimate(doc)) return 'This iPhone’s Safari can’t do smooth screen changes (needs iOS 18 or later), so screens fade in instead.';
  if (reducedMotion()) return 'Reduce Motion is on in iPhone Settings, so screens cross-fade instead of sliding.';
  return 'Smooth screen changes are on.';
}

export function withTransition(update: () => void, direction: Direction = 'fade', doc: Document | undefined = globalThis.document): void {
  if (!doc || !canAnimate(doc)) {
    update();
    return;
  }
  if (reducedMotion()) direction = 'fade';
  const root = doc.documentElement;
  root.dataset.nav = direction;
  const t = (doc as DocWithVT).startViewTransition!(() => flushSync(update));
  // A second change cutting the first short is fine: the screen still changes.
  t.ready?.catch(() => {});
  void t.finished.finally(() => {
    if (root.dataset.nav === direction) delete root.dataset.nav;
  });
}
