/**
 * RIT-2: the one sound identity, a singing-bowl strike, made with Web Audio
 * (no sound files, works offline). Inharmonic partials with long, slow decays.
 * iOS only lets a page make sound after a tap, so call unlockAudio() from one.
 */

/** Partials of a small bowl, relative to the fundamental: [ratio, level, decay seconds]. */
export const BOWL: readonly [number, number, number][] = [
  [1, 1, 7],
  [2.71, 0.45, 5],
  [5.02, 0.22, 3],
  [8.1, 0.08, 1.6],
];

let ctx: AudioContext | null = null;

export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function strike(kind: 'start' | 'interval' | 'end' | 'soft' = 'start'): void {
  if (!ctx) return;
  const base = kind === 'end' ? 196 : 262;
  const level = kind === 'interval' || kind === 'soft' ? 0.18 : 0.3;
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = level;
  out.connect(ctx.destination);
  for (const [ratio, amp, decay] of BOWL) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = base * ratio;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(amp, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + decay + 0.1);
  }
  // The end bell rings twice, softly, as a bowl does when struck again.
  if (kind === 'end') setTimeout(() => strike('soft'), 2500);
}
