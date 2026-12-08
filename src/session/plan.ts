/**
 * RIT-1: the morning session. Six stages in one full-screen flow (brief →
 * Session flow). This file is the plan and the stage bar maths; no drawing.
 */

export type Stage = 'arrive' | 'prompt' | 'write' | 'reflect' | 'meditate' | 'close';

export const STAGES: readonly Stage[] = ['arrive', 'prompt', 'write', 'reflect', 'meditate', 'close'];

export const STAGE_LABEL: Record<Stage, string> = {
  arrive: 'Arrive',
  prompt: 'Prompt',
  write: 'Write',
  reflect: 'Reflect',
  meditate: 'Meditate',
  close: 'Close',
};

/** "How long have you got?" The choices under Hold to begin. */
export const LENGTHS = [10, 20, 30, 45] as const;
export type Length = (typeof LENGTHS)[number];
export const DEFAULT_LENGTH: Length = 20;

export interface Plan {
  length: Length;
  /** Minutes for each timed stage. Prompt, Reflect and Close take as long as they take. */
  arrive: number;
  write: number;
  /** A meditation preset (brief: 5, 10, 15, 20, 30). */
  sit: number;
}

const PLANS: Record<Length, Omit<Plan, 'length'>> = {
  10: { arrive: 1, write: 4, sit: 5 },
  20: { arrive: 1, write: 9, sit: 10 },
  30: { arrive: 2, write: 13, sit: 15 },
  45: { arrive: 2, write: 18, sit: 20 },
};

export function planFor(length: Length): Plan {
  return { length, ...PLANS[length] };
}

export function isLength(n: unknown): n is Length {
  return LENGTHS.includes(n as Length);
}

/** The next stage, or null after Close. */
export function nextStage(s: Stage): Stage | null {
  return STAGES[STAGES.indexOf(s) + 1] ?? null;
}

export interface BarSegment {
  stage: Stage;
  /** 0–1, how full this segment is. */
  fill: number;
}

/** First Light's stage bar: stages behind are full, the current one fills as it goes. */
export function stageBar(current: Stage, progress = 0): BarSegment[] {
  const at = STAGES.indexOf(current);
  const p = Math.min(1, Math.max(0, progress));
  return STAGES.map((stage, i) => ({ stage, fill: i < at ? 1 : i === at ? p : 0 }));
}

const KEY = 'daybook.sessionLength';

export function savedLength(s: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Length {
  try {
    const n = Number(s?.getItem(KEY));
    return isLength(n) ? n : DEFAULT_LENGTH;
  } catch {
    return DEFAULT_LENGTH;
  }
}

export function saveLength(n: Length, s: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    s?.setItem(KEY, String(n));
  } catch {
    /* ignore */
  }
}
