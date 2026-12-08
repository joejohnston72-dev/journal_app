/**
 * RIT-2: the meditation timer, per the brief's timer spec.
 * States: idle → settling → running ↔ paused → finished or abandoned.
 * Time always comes from the clock (start time + paused time), never from a
 * counter, so the phone suspending the page can't make it drift.
 */

export type SitState = 'idle' | 'settling' | 'running' | 'paused' | 'finished' | 'abandoned';

export interface Sit {
  state: SitState;
  /** Planned sit, in ms (settle-in not included). */
  durationMs: number;
  settleMs: number;
  /** Interval bell every n ms; 0 = none. */
  intervalMs: number;
  /** When Begin was tapped. */
  startedAt: number | null;
  /** Total time spent paused so far. */
  pausedMs: number;
  pausedAt: number | null;
  endedAt: number | null;
}

export function newSit(minutes: number, opts: { settleSeconds?: number; intervalMinutes?: number } = {}): Sit {
  return {
    state: 'idle',
    durationMs: minutes * 60_000,
    settleMs: (opts.settleSeconds ?? 0) * 1000,
    intervalMs: (opts.intervalMinutes ?? 0) * 60_000,
    startedAt: null,
    pausedMs: 0,
    pausedAt: null,
    endedAt: null,
  };
}

/** Time sat so far (after the settle-in), paused time excluded. */
export function satMs(s: Sit, now: number): number {
  if (s.startedAt === null) return 0;
  const end = s.endedAt ?? (s.pausedAt ?? now);
  return Math.min(s.durationMs, Math.max(0, end - s.startedAt - s.pausedMs - s.settleMs));
}

export function remainingMs(s: Sit, now: number): number {
  return s.durationMs - satMs(s, now);
}

/** Brings the state up to date with the clock. Pure: returns a new Sit. */
export function tick(s: Sit, now: number): Sit {
  if (s.state === 'settling' && s.startedAt !== null && now - s.startedAt - s.pausedMs >= s.settleMs) s = { ...s, state: 'running' };
  if (s.state === 'running' && remainingMs(s, now) <= 0) s = { ...s, state: 'finished', endedAt: s.startedAt! + s.pausedMs + s.settleMs + s.durationMs };
  return s;
}

export function start(s: Sit, now: number): Sit {
  if (s.state !== 'idle') return s;
  return tick({ ...s, state: s.settleMs > 0 ? 'settling' : 'running', startedAt: now }, now);
}

export function pause(s: Sit, now: number): Sit {
  s = tick(s, now);
  if (s.state !== 'running' && s.state !== 'settling') return s;
  return { ...s, state: 'paused', pausedAt: now };
}

export function resume(s: Sit, now: number): Sit {
  if (s.state !== 'paused' || s.pausedAt === null) return s;
  const pausedMs = s.pausedMs + (now - s.pausedAt);
  const settled = now - s.startedAt! - pausedMs >= s.settleMs;
  return tick({ ...s, pausedMs, pausedAt: null, state: settled ? 'running' : 'settling' }, now);
}

/** Ending early keeps the minutes actually sat. */
export function stop(s: Sit, now: number): Sit {
  s = tick(s, now);
  if (s.state === 'finished' || s.state === 'abandoned' || s.state === 'idle') return s;
  const end = s.pausedAt ?? now;
  return { ...s, state: 'abandoned', endedAt: end, pausedAt: null };
}

export type Bell = 'start' | 'interval' | 'end';

/** Bells that rang between two moments of the clock (so a late tick still rings once, never twice). */
export function bellsBetween(s: Sit, before: Sit, from: number, to: number): Bell[] {
  const bells: Bell[] = [];
  const a = satMs(before, from);
  const b = satMs(s, to);
  if (before.state !== 'running' && before.state !== 'finished' && (s.state === 'running' || s.state === 'finished')) bells.push('start');
  if (s.intervalMs > 0) {
    for (let t = s.intervalMs; t < s.durationMs; t += s.intervalMs) if (a < t && b >= t) bells.push('interval');
  }
  if (before.state !== 'finished' && s.state === 'finished') bells.push('end');
  return bells;
}

/** "8:42" */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
