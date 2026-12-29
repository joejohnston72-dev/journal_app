/**
 * MED-1: the meditation check-in (owner, 17 Dec 2026). Three one-tap
 * questions lead to one recommended practice for right now. Plain rules,
 * no AI. Based on Huberman Lab, "Essentials: The Science of Meditation &
 * Effective Meditation Practices" (10 Dec 2026):
 *  - train the opposite of where attention is stuck: in your head → eyes
 *    open, outward focus; pulled outward → eyes closed, inward focus;
 *  - longer exhale calms, longer or stronger inhale wakes, equal breaths
 *    steady you; a lying-down body scan (NSDR) is for rest.
 */

export type Feel = 'wired' | 'flat' | 'scattered' | 'steady';
export type Attention = 'inside' | 'outside' | 'unsure';
export type Want = 'calm' | 'energy' | 'focus' | 'rest';

export interface CheckIn {
  feel: Feel | null;
  attention: Attention | null;
  want: Want | null;
}

export const EMPTY_CHECK_IN: CheckIn = { feel: null, attention: null, want: null };

export interface Question<K extends keyof CheckIn> {
  key: K;
  label: string;
  /** How to tell, for when the mind isn't clear (owner, 17 Dec 2026). */
  hint: string;
  options: { id: NonNullable<CheckIn[K]>; label: string }[];
}

export const QUESTIONS: [Question<'feel'>, Question<'attention'>, Question<'want'>] = [
  {
    key: 'feel',
    label: 'I feel',
    hint: 'Check your body: racing or tight = Wired, heavy = Flat, jumpy = Scattered.',
    options: [
      { id: 'wired', label: 'Wired' },
      { id: 'flat', label: 'Flat' },
      { id: 'scattered', label: 'Scattered' },
      { id: 'steady', label: 'Steady' },
    ],
  },
  {
    key: 'attention',
    label: 'My attention is',
    hint: 'Close your eyes for 10 s. Thoughts take over = In my head. Sounds or phone pull you = Outward.',
    options: [
      { id: 'inside', label: 'In my head' },
      { id: 'outside', label: 'Outward' },
      { id: 'unsure', label: 'Not sure' },
    ],
  },
  {
    key: 'want',
    label: 'I want',
    hint: 'What would help the next hour most? Unsure? Skip it and the app picks from how you feel.',
    options: [
      { id: 'calm', label: 'Calm' },
      { id: 'energy', label: 'Energy' },
      { id: 'focus', label: 'Focus' },
      { id: 'rest', label: 'Rest' },
    ],
  },
];

export type BreathId = 'long-exhale' | 'strong-inhale' | 'cyclic' | 'box' | 'count' | 'double-inhale';

export interface Phase {
  /** What the guide says. */
  cue: 'In' | 'Hold' | 'Out' | 'In, in' | 'Breathe' | 'Hold, empty';
  seconds: number;
  /** Where the circle goes: 1 = full, 0 = small. */
  to: 0 | 1;
}

export interface Breath {
  id: BreathId;
  name: string;
  /** Short pattern line, e.g. "In 4 · hold 2 · out 7". */
  pattern: string;
  /** How to do it, in a sentence or two. */
  how: string;
  /** One cycle; the guide repeats it until `rounds` are done. */
  cycle: Phase[];
  rounds: number;
  /** Shown before starting, if any. */
  caution?: string;
}

const P = (cue: Phase['cue'], seconds: number, to: 0 | 1): Phase => ({ cue, seconds, to });

const cyclicRound: Phase[] = [...Array.from({ length: 30 }, () => [P('In', 1.5, 1), P('Out', 1.5, 0)]).flat(), P('Hold, empty', 30, 0), P('In', 3, 1), P('Hold', 15, 1), P('Out', 3, 0)];

export const BREATHS: Record<BreathId, Breath> = {
  'long-exhale': {
    id: 'long-exhale',
    name: 'Long exhale',
    pattern: 'In 4 · hold 2 · out 7',
    how: 'In through the nose for 4, hold 2, out slowly through the mouth for 7.',
    cycle: [P('In', 4, 1), P('Hold', 2, 1), P('Out', 7, 0)],
    rounds: 9,
  },
  'strong-inhale': {
    id: 'strong-inhale',
    name: 'Strong inhale',
    pattern: 'Big in 3 · short out 1',
    how: 'Deep, fast inhale through the nose, filling up. Short, easy exhale.',
    cycle: [P('In', 3, 1), P('Out', 1.5, 0)],
    rounds: 26,
  },
  cyclic: {
    id: 'cyclic',
    name: 'Cyclic breathing',
    pattern: '30 deep breaths · hold empty · in and hold',
    how: '30 deep breaths in a steady rhythm. Breathe all the way out and hold. Breathe in and hold 15 s. That is one round; do 3.',
    cycle: cyclicRound,
    rounds: 3,
    caution: 'Sitting or lying only, never in water or driving. Stop if dizzy or tingly. Skip it if pregnant or you have a heart condition.',
  },
  box: {
    id: 'box',
    name: 'Box breathing',
    pattern: 'In 4 · hold 4 · out 4 · hold 4',
    how: 'In 4, hold 4, out 4, hold 4. Even and quiet.',
    cycle: [P('In', 4, 1), P('Hold', 4, 1), P('Out', 4, 0), P('Hold', 4, 0)],
    rounds: 8,
  },
  count: {
    id: 'count',
    name: 'Count the out-breaths',
    pattern: 'Natural breath · count to 10',
    how: "Don't change the breath. Count each out-breath to 10, then start again.",
    cycle: [P('Breathe', 5, 1), P('Breathe', 5, 0)],
    rounds: 12,
  },
  'double-inhale': {
    id: 'double-inhale',
    name: 'Double inhale',
    pattern: 'In, in · long out',
    how: 'Two short sniffs in through the nose, then one long, slow exhale. Notice the chest and belly.',
    cycle: [P('In, in', 2, 1), P('Out', 6, 0)],
    rounds: 15,
  },
};

export type PracticeId = 'long-exhale' | 'strong-inhale' | 'box' | 'count' | 'body-scan';

export interface Practice {
  id: PracticeId;
  name: string;
  /** The breath part first; null for the body scan. */
  breath: BreathId | null;
  /** The stronger option for energy (cyclic breathing), offered, never default. */
  stronger?: BreathId;
  /** How to sit afterwards. */
  sit: string;
  /** Eyes open, outward (exteroceptive) or closed, inward (interoceptive). */
  focus: 'outward' | 'inward' | 'test' | 'body';
}

const SIT = {
  outward: 'Eyes open. Rest your gaze on one spot; when thoughts pull you in, come back to it.',
  inward: 'Eyes closed. Follow the breath at the nose; each time you drift, come back.',
  test: 'Eyes closed for one minute and notice where attention goes. Then sit the opposite way.',
  body: 'Lie down. Move attention slowly from toes to head, part by part.',
} as const;

/** What you want, or a sensible guess from how you feel. */
export function goalFor(c: CheckIn): Want {
  if (c.want) return c.want;
  if (c.feel === 'flat') return 'energy';
  if (c.feel === 'steady') return 'focus';
  return 'calm';
}

/** Opposite of where attention is stuck. */
function focusFor(c: CheckIn): 'outward' | 'inward' | 'test' {
  if (c.attention === 'inside') return 'outward';
  if (c.attention === 'outside') return 'inward';
  return 'test';
}

export function recommend(c: CheckIn): Practice {
  const want = goalFor(c);
  if (want === 'rest') return { id: 'body-scan', name: 'Body scan', breath: null, sit: SIT.body, focus: 'body' };
  if (want === 'energy') return { id: 'strong-inhale', name: 'Strong inhale', breath: 'strong-inhale', stronger: 'cyclic', sit: SIT.outward, focus: 'outward' };
  const focus = focusFor(c);
  if (want === 'focus') {
    if (c.feel === 'scattered' && c.attention === 'inside') return { id: 'count', name: 'Count the out-breaths', breath: 'count', sit: SIT.outward, focus: 'outward' };
    return { id: 'box', name: 'Box breathing', breath: 'box', sit: SIT[focus], focus };
  }
  return { id: 'long-exhale', name: 'Long exhale', breath: 'long-exhale', sit: SIT[focus], focus };
}

/** Total length of a breath's guided part, in ms. */
export function breathMs(b: Breath): number {
  return Math.round(b.cycle.reduce((n, p) => n + p.seconds, 0) * b.rounds * 1000);
}

/** Where the guide is at `ms` in: the phase, how far through it (0–1), and the round. */
export function phaseAt(b: Breath, ms: number): { phase: Phase; index: number; progress: number; round: number; done: boolean } {
  const cycleMs = b.cycle.reduce((n, p) => n + p.seconds, 0) * 1000;
  const total = cycleMs * b.rounds;
  if (ms >= total) return { phase: b.cycle[b.cycle.length - 1]!, index: b.cycle.length - 1, progress: 1, round: b.rounds, done: true };
  const t = Math.max(0, ms);
  const round = Math.floor(t / cycleMs) + 1;
  let inCycle = t % cycleMs;
  for (const [index, phase] of b.cycle.entries()) {
    const len = phase.seconds * 1000;
    if (inCycle < len) return { phase, index, progress: inCycle / len, round, done: false };
    inCycle -= len;
  }
  return { phase: b.cycle[0]!, index: 0, progress: 0, round, done: false };
}

/** How full the circle is (0–1) at `ms`: it moves smoothly from where the last part left it. */
export function fullnessAt(b: Breath, ms: number): number {
  if (ms <= 0) return 0;
  const { phase, index, progress, round, done } = phaseAt(b, ms);
  if (done) return phase.to;
  const before = index > 0 ? b.cycle[index - 1]!.to : round > 1 ? b.cycle[b.cycle.length - 1]!.to : 0;
  return before + (phase.to - before) * (0.5 - Math.cos(Math.PI * progress) / 2);
}

/** Which tone goes with this part of the breath. */
export function soundFor(p: Phase): 'in' | 'hold' | 'out' | 'empty' {
  if (p.cue === 'Hold' || p.cue === 'Hold, empty') return p.to ? 'hold' : 'empty';
  return p.to ? 'in' : 'out';
}

/** The number in the circle: counts up with you; long holds count down. None for quick or natural breaths. */
export function countAt(p: Phase, progress: number): number | null {
  if (p.cue === 'Breathe' || p.seconds < 3) return null;
  const gone = Math.floor(progress * p.seconds);
  return p.seconds > 8 ? Math.ceil(p.seconds - progress * p.seconds) : Math.min(p.seconds, gone + 1);
}

/** "Round 2 of 8", or for the 30-breath rounds "Round 1 of 3 · breath 12 of 30". */
export function roundLabel(b: Breath, index: number, round: number): string {
  const base = `Round ${round} of ${b.rounds}`;
  return b.id === 'cyclic' && index < 60 ? `${base} · breath ${Math.floor(index / 2) + 1} of 30` : base;
}

/** "2 min" */
export function breathMinutes(b: Breath): string {
  return `${Math.max(1, Math.round(breathMs(b) / 60_000))} min`;
}

export type SitRating = 'better' | 'same' | 'worse';

/** Last check-in, remembered (and synced) so the pills open where you left them. */
const CHECK_IN_KEY = 'daybook.checkIn';

export function savedCheckIn(s: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): CheckIn {
  try {
    const raw = JSON.parse(s?.getItem(CHECK_IN_KEY) ?? 'null') as Partial<CheckIn> | null;
    if (!raw) return EMPTY_CHECK_IN;
    const pick = <K extends keyof CheckIn>(k: K) => (QUESTIONS.find((q) => q.key === k)!.options.some((o) => o.id === raw[k]) ? (raw[k] as CheckIn[K]) : null);
    return { feel: pick('feel'), attention: pick('attention'), want: pick('want') };
  } catch {
    return EMPTY_CHECK_IN;
  }
}

export function saveCheckIn(c: CheckIn, s: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    s?.setItem(CHECK_IN_KEY, JSON.stringify(c));
  } catch {
    /* storage blocked */
  }
}
