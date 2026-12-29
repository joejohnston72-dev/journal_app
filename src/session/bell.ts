/**
 * RIT-2: every sound in the app, made with Web Audio (no sound files, works
 * offline). A singing-bowl strike marks the sit; soft airy tones follow the
 * breath (owner, 29 Dec 2026: "gentle and quiet", breathing was visual only).
 * iOS only lets a page make sound after a tap, so call unlockAudio() from one.
 */

/** Partials of a small bowl, relative to the fundamental: [ratio, level, decay seconds]. */
export const BOWL: readonly [number, number, number][] = [
  [1, 1, 7],
  [2.71, 0.45, 5],
  [5.02, 0.22, 3],
  [8.1, 0.08, 1.6],
];

const SOUND_KEY = 'daybook.sound';

/** Sound is on unless you turned it off. One switch for bells, tones and chimes. */
export function soundOn(s: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): boolean {
  try {
    return s?.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSound(on: boolean, s: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    s?.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked: applies until the app closes */
  }
  if (on) unlockAudio();
  // Mutes what is already ringing, too.
  if (ctx && master) master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.08);
}

let ctx: AudioContext | null = null;
/** Everything plays through here, so the switch works on sounds already playing. */
let master: GainNode | null = null;
/** The breath tones' own channel, faded out when the guide stops. */
let breathBus: GainNode | null = null;
let air: AudioBuffer | null = null;

export function unlockAudio(): void {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = soundOn() ? 1 : 0;
      master.connect(ctx.destination);
    }
    // iOS also has 'interrupted' (a call, another app), which resumes the same way.
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    ctx = null;
    master = null;
  }
}

type AudioNav = Navigator & { audioSession?: { type: string } };

/**
 * iPhone mutes web sounds while the Silent switch is on. During a guided
 * breath or sit we ask to be treated like a meditation or music app
 * (iOS 16.4+), then hand it back. Older versions just stay silent.
 */
export function claimAudio(nav: AudioNav | undefined = globalThis.navigator as AudioNav | undefined): () => void {
  const session = nav?.audioSession;
  if (!session || !soundOn()) return () => {};
  try {
    session.type = 'playback';
  } catch {
    return () => {};
  }
  return () => {
    try {
      session.type = 'auto';
    } catch {
      /* ignore */
    }
  };
}

export function strike(kind: 'start' | 'interval' | 'end' | 'soft' = 'start'): void {
  if (!ctx || !master || !soundOn()) return;
  const base = kind === 'end' ? 196 : 262;
  const level = kind === 'interval' || kind === 'soft' ? 0.18 : 0.3;
  const now = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = level;
  out.connect(master);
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

/** One round, quiet note: soft attack, long tail. */
function note(hz: number, level: number, decay: number, to: AudioNode, at: number): void {
  const osc = ctx!.createOscillator();
  const g = ctx!.createGain();
  osc.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(level, at + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  osc.connect(g).connect(to);
  osc.start(at);
  osc.stop(at + decay + 0.1);
}

/** Moving to the next part: two quiet notes, rising. */
export function chime(): void {
  if (!ctx || !master || !soundOn()) return;
  const now = ctx.currentTime;
  note(392, 0.05, 1.6, master, now);
  note(587.33, 0.04, 2.2, master, now + 0.16);
}

export type BreathSound = 'in' | 'hold' | 'out' | 'empty';

/** How each part of the breath sounds. Levels are deliberately low; the bowl's is 0.3. */
export const BREATH_SOUNDS: Record<BreathSound, { bell: number; pad: [from: number, to: number]; air: [from: number, to: number]; cutoff: [from: number, to: number] }> = {
  // Rises and opens as you fill up.
  in: { bell: 392, pad: [0, 0.05], air: [0, 0.03], cutoff: [300, 1200] },
  // Stays level and still.
  hold: { bell: 493.88, pad: [0.05, 0.03], air: [0, 0], cutoff: [900, 900] },
  // Falls and closes as you let go.
  out: { bell: 293.66, pad: [0.045, 0], air: [0.035, 0], cutoff: [1100, 250] },
  // Empty: one low note, then quiet.
  empty: { bell: 196, pad: [0, 0], air: [0, 0], cutoff: [400, 400] },
};
/** An open chord (G, D, G) that sits under every part, so they belong together. */
const PAD = [196, 293.66, 392] as const;

/** Two seconds of soft noise, looped: the sound of air. */
function airBuffer(c: AudioContext): AudioBuffer {
  if (air) return air;
  air = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = air.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return air;
}

/** Plays one part of the breath for as long as it lasts, easing in and out at the edges. */
export function breathTone(kind: BreathSound, seconds: number): void {
  if (!ctx || !master || !soundOn() || seconds <= 0) return;
  if (!breathBus) {
    breathBus = ctx.createGain();
    breathBus.connect(master);
  }
  const s = BREATH_SOUNDS[kind];
  const now = ctx.currentTime;
  const end = now + seconds;
  const fade = Math.min(0.35, seconds / 3);
  const tail = 0.6;
  note(s.bell, 0.06, Math.min(3, seconds + 1), breathBus, now);

  const swell = ([from, to]: [number, number], via: AudioNode) => {
    const g = ctx!.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(from || to * 0.1, now + fade);
    g.gain.linearRampToValueAtTime(to, end);
    g.gain.linearRampToValueAtTime(0, end + tail);
    via.connect(g).connect(breathBus!);
  };
  const filter = () => {
    const f = ctx!.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(s.cutoff[0], now);
    f.frequency.linearRampToValueAtTime(s.cutoff[1], end);
    return f;
  };
  if (s.pad[0] || s.pad[1]) {
    const f = filter();
    for (const hz of PAD) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      osc.connect(f);
      osc.start(now);
      osc.stop(end + tail + 0.1);
    }
    swell(s.pad, f);
  }
  if (s.air[0] || s.air[1]) {
    const src = ctx.createBufferSource();
    src.buffer = airBuffer(ctx);
    src.loop = true;
    const f = filter();
    src.connect(f);
    src.start(now);
    src.stop(end + tail + 0.1);
    swell(s.air, f);
  }
}

/** Pausing, skipping or leaving: the breath fades away rather than cutting off. */
export function stopBreath(): void {
  if (!ctx || !breathBus) return;
  const bus = breathBus;
  breathBus = null;
  bus.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  setTimeout(() => bus.disconnect(), 1200);
}
