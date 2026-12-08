/** RIT-1 Arrive: a slow breath pacer, 4 seconds in, 6 out. */
export const BREATH = { inMs: 4000, outMs: 6000 } as const;

export function breathPhase(elapsedMs: number): { phase: 'in' | 'out'; progress: number } {
  const cycle = BREATH.inMs + BREATH.outMs;
  const t = ((elapsedMs % cycle) + cycle) % cycle;
  return t < BREATH.inMs ? { phase: 'in', progress: t / BREATH.inMs } : { phase: 'out', progress: (t - BREATH.inMs) / BREATH.outMs };
}
