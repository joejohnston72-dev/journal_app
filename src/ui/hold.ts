/**
 * UX-1, UX-4: Hold to begin. A deliberate press starts the morning, so a
 * stray tap in a pocket or half-asleep doesn't. The timing lives here, apart
 * from the drawing, so it can be tested.
 */

/** Matches --dur-hold in tokens.css. */
export const HOLD_MS = 1500;

/** The ring's outer edge as a share of the hold circle's width (r 112, stroke 3, in a 232 box). The orange grows from here. */
export const RING_OUTER = 113.5 / 232;

/** A short beat with the ring complete before the orange grows, so the full circle reads. */
export const IRIS_BEAT_MS = 220;

export interface HoldTimers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const realTimers: HoldTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export class HoldGesture {
  private handle: unknown = null;
  private done = false;

  constructor(
    private readonly onComplete: () => void,
    private readonly ms = HOLD_MS,
    private readonly timers: HoldTimers = realTimers,
  ) {}

  get holding(): boolean {
    return this.handle !== null;
  }

  /** Finger down: the ring starts to fill. */
  press(): void {
    if (this.done || this.holding) return;
    this.handle = this.timers.set(() => {
      this.handle = null;
      this.finish();
    }, this.ms);
  }

  /** Finger up or slid off before the ring is full: nothing happens. */
  release(): void {
    if (!this.holding) return;
    this.timers.clear(this.handle);
    this.handle = null;
  }

  /** Keyboard and VoiceOver can't hold, so they begin straight away. */
  activate(): void {
    this.release();
    this.finish();
  }

  /** Ready for another morning (the screen came back). */
  reset(): void {
    this.release();
    this.done = false;
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.onComplete();
  }
}

/** Iris: the radius that reaches the farthest corner of the screen from (x, y), so the page opens past the edges. */
export function irisRadius(x: number, y: number, width: number, height: number): number {
  return Math.ceil(Math.max(Math.hypot(x, y), Math.hypot(width - x, y), Math.hypot(x, height - y), Math.hypot(width - x, height - y)));
}
