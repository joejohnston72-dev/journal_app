import { useEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from './motion';

/**
 * UX-2: swipe between screens (owner, 29 Dec 2026). Swipe left goes forward,
 * right goes back. The page follows your finger, then eases on or settles
 * back. Up-and-down scrolling, the map, and selecting text are left alone.
 */
export type SwipeTo = 'back' | 'forward';

/** Which way a finger is going, once it has moved enough to tell. */
export function swipeAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < 12) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
}

/** A clear swipe: a third of the way across, or a quick flick. */
export function swipeResult(dx: number, ms: number, width: number): SwipeTo | null {
  const far = Math.abs(dx) > width * 0.3;
  const flick = Math.abs(dx) > 48 && Math.abs(dx) / Math.max(1, ms) > 0.45;
  if (!far && !flick) return null;
  return dx < 0 ? 'forward' : 'back';
}

/** How far the page follows: with the finger, or barely when there's nowhere to go. */
export function followDistance(dx: number, canGo: boolean): number {
  return canGo ? dx * 0.6 : Math.sign(dx) * Math.min(18, Math.abs(dx) * 0.12);
}

/** Moving after a long press is selecting text, not swiping. */
const LONG_PRESS_MS = 350;
const LEAVE_ALONE = '.map-canvas, .hold, input, select, [data-noswipe]';

export interface SwipeNav {
  back?: () => void;
  forward?: () => void;
}

/** `moves` is the part of the page that follows the finger. `nav` is read live, so it can change with each screen. */
export function useSwipe(ref: RefObject<HTMLElement | null>, nav: SwipeNav, moves: string): void {
  const live = useRef(nav);
  live.current = nav;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let from: { x: number; y: number; at: number } | null = null;
    let axis: 'x' | 'y' | null = null;
    let page: HTMLElement | null = null;

    const settle = (dx: number, canGo: boolean) => {
      const p = page;
      page = null;
      if (!p) return;
      const start = { transform: p.style.transform, opacity: p.style.opacity || '1' };
      p.style.transform = '';
      p.style.opacity = '';
      if (dx && !reducedMotion()) p.animate?.([start, { transform: 'none', opacity: '1' }], { duration: canGo ? 300 : 200, easing: 'ease-out' });
    };
    const down = (e: TouchEvent) => {
      if (axis === 'x') settle(1, true);
      from = null;
      axis = null;
      const t = e.touches[0]!;
      const target = e.target as Element;
      if (e.touches.length > 1 || target.closest(LEAVE_ALONE)) return;
      if (target instanceof HTMLTextAreaElement && target.selectionStart !== target.selectionEnd) return;
      from = { x: t.clientX, y: t.clientY, at: e.timeStamp };
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const t = e.touches[0]!;
      const dx = t.clientX - from.x;
      if (!axis) {
        axis = swipeAxis(dx, t.clientY - from.y);
        if (axis === 'y' || (axis === 'x' && e.timeStamp - from.at > LONG_PRESS_MS)) from = null;
        if (axis !== 'x' || !from) return;
        page = el.querySelector<HTMLElement>(moves);
      }
      if (e.cancelable) e.preventDefault();
      const canGo = Boolean(dx < 0 ? live.current.forward : live.current.back);
      if (!page || reducedMotion()) return;
      page.style.transform = `translateX(${followDistance(dx, canGo)}px)`;
      page.style.opacity = canGo ? String(1 - Math.min(0.5, Math.abs(dx) / el.clientWidth)) : '';
    };
    const up = (e: TouchEvent) => {
      const start = from;
      const was = axis;
      from = null;
      axis = null;
      if (!start || was !== 'x') return;
      const dx = e.changedTouches[0]!.clientX - start.x;
      const to = e.type === 'touchcancel' ? null : swipeResult(dx, e.timeStamp - start.at, el.clientWidth);
      const go = to && live.current[to];
      settle(dx, Boolean(go));
      go?.();
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', up);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', up);
    };
  }, [ref, moves]);
}
