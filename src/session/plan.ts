/**
 * RIT-1: the morning session. Five stages in one full-screen flow (brief →
 * Session flow). This file is the plan and the stage bar maths; no drawing.
 */

export type Stage = 'prompt' | 'write' | 'reflect' | 'meditate' | 'close';

export const STAGES: readonly Stage[] = ['prompt', 'write', 'reflect', 'meditate', 'close'];

/**
 * Home's two paths (owner, 17 Dec 2026): Journal first is the order above;
 * Meditate first sits, then writes. Close is always last.
 */
export type FirstPath = 'journal' | 'meditate';
const MEDITATE_FIRST: readonly Stage[] = ['meditate', 'prompt', 'write', 'reflect', 'close'];

export function stagesFor(first: FirstPath = 'journal'): readonly Stage[] {
  return first === 'meditate' ? MEDITATE_FIRST : STAGES;
}

export function isFirstPath(v: unknown): v is FirstPath {
  return v === 'journal' || v === 'meditate';
}

export const STAGE_LABEL: Record<Stage, string> = {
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
  write: number;
  /** A meditation preset (brief: 5, 10, 15, 20, 30). */
  sit: number;
}

const PLANS: Record<Length, Omit<Plan, 'length'>> = {
  10: { write: 5, sit: 5 },
  20: { write: 10, sit: 10 },
  30: { write: 15, sit: 15 },
  45: { write: 20, sit: 20 },
};

export function planFor(length: Length): Plan {
  return { length, ...PLANS[length] };
}

export function isLength(n: unknown): n is Length {
  return LENGTHS.includes(n as Length);
}

/** Stage bar for an untimed stage: eases toward full (about two-thirds at 10 min), never reaches it. */
export function openEndedProgress(ms: number): number {
  return 1 - Math.exp(-Math.max(0, ms) / 600_000);
}

/** The next stage, or null after Close. */
export function nextStage(s: Stage, first: FirstPath = 'journal'): Stage | null {
  const order = stagesFor(first);
  return order[order.indexOf(s) + 1] ?? null;
}

/** Where to go once the writing part (prompt, write, reflect) is over or skipped. */
export function afterWriting(first: FirstPath = 'journal'): Stage {
  return first === 'meditate' ? 'close' : 'meditate';
}

export interface BarSegment {
  stage: Stage;
  /** 0–1, how full this segment is. */
  fill: number;
}

/** First Light's stage bar: stages behind are full, the current one fills as it goes. */
export function stageBar(current: Stage, progress = 0, first: FirstPath = 'journal'): BarSegment[] {
  const order = stagesFor(first);
  const at = order.indexOf(current);
  const p = Math.min(1, Math.max(0, progress));
  return order.map((stage, i) => ({ stage, fill: i < at ? 1 : i === at ? p : 0 }));
}

/**
 * Meditation length, chosen on the Meditate page (owner, 10 Dec 2026: writing
 * takes as long as it takes, so Today no longer asks how long you've got).
 * Presets from the brief (RIT-2).
 */
export const SIT_MINUTES = [5, 10, 15, 20, 30] as const;
export type SitMinutes = (typeof SIT_MINUTES)[number];
export const DEFAULT_SIT: SitMinutes = 10;
const SIT_KEY = 'daybook.sitMinutes';

export function savedSit(s: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): SitMinutes {
  try {
    const n = Number(s?.getItem(SIT_KEY));
    return SIT_MINUTES.includes(n as SitMinutes) ? (n as SitMinutes) : DEFAULT_SIT;
  } catch {
    return DEFAULT_SIT;
  }
}

export function saveSit(n: SitMinutes, s: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    s?.setItem(SIT_KEY, String(n));
  } catch {
    /* ignore */
  }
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
