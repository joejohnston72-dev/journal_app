import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BREATHS, breathMs, countAt, fullnessAt, phaseAt, roundLabel, soundFor } from '../src/session/recommend';
import { BREATH_SOUNDS, claimAudio, setSound, soundOn } from '../src/session/bell';
import { OPEN_FOLLOW_UP, cleanPromptText, followUpFor } from '../src/prompts/clean';
import { followDistance, swipeAxis, swipeResult } from '../src/ui/swipe';
import { StageBar } from '../src/ui/session/StageBar';
import { SYNCED_SETTINGS } from '../src/sync/library';
import { MemoryStorage } from './helpers';

const noop = () => {};

describe('swiping between screens (UX-2)', () => {
  it('left goes on, right goes back, and a small nudge does nothing', () => {
    expect(swipeResult(-180, 400, 390)).toBe('forward');
    expect(swipeResult(180, 400, 390)).toBe('back');
    expect(swipeResult(-60, 80, 390)).toBe('forward');
    expect(swipeResult(-60, 600, 390)).toBeNull();
    expect(swipeResult(20, 20, 390)).toBeNull();
  });
  it('scrolling up and down is never a swipe', () => {
    expect(swipeAxis(5, 5)).toBeNull();
    expect(swipeAxis(20, 30)).toBe('y');
    expect(swipeAxis(30, 28)).toBe('y');
    expect(swipeAxis(-40, 10)).toBe('x');
  });
  it('the page barely gives when there is nowhere to go', () => {
    expect(followDistance(-200, true)).toBe(-120);
    expect(Math.abs(followDistance(300, false))).toBeLessThanOrEqual(18);
  });
});

describe('the breathing circle (MED-1)', () => {
  it('starts small, never jumps, and ends where the breath ends, for every breath', () => {
    for (const b of Object.values(BREATHS)) {
      expect(fullnessAt(b, 0)).toBe(0);
      for (let ms = 0; ms < breathMs(b); ms += 50) expect(Math.abs(fullnessAt(b, ms + 50) - fullnessAt(b, ms)), `${b.id} at ${ms}`).toBeLessThan(0.08);
    }
  });
  it('counts up with you on box breathing, down on long holds, not at all on natural breath', () => {
    const at = (id: keyof typeof BREATHS, ms: number) => {
      const p = phaseAt(BREATHS[id], ms);
      return countAt(p.phase, p.progress);
    };
    expect([0, 1000, 2000, 3999].map((ms) => at('box', ms))).toEqual([1, 2, 3, 4]);
    expect(at('cyclic', 90_000)).toBe(30);
    expect(at('count', 1000)).toBeNull();
  });
  it('box breathing sounds different on in, hold, out and empty hold', () => {
    expect(BREATHS.box.cycle.map(soundFor)).toEqual(['in', 'hold', 'out', 'empty']);
    expect(new Set(Object.values(BREATH_SOUNDS).map((s) => s.bell)).size).toBe(4);
  });
  it('says which breath you are on in the 30-breath rounds', () => {
    expect(roundLabel(BREATHS.cyclic, 23, 1)).toBe('Round 1 of 3 · breath 12 of 30');
    expect(roundLabel(BREATHS.box, 2, 2)).toBe('Round 2 of 8');
  });
});

describe('sounds (RIT-2)', () => {
  it('are on until switched off, and the choice follows your account', () => {
    const s = new MemoryStorage();
    expect(soundOn(s)).toBe(true);
    setSound(false, s);
    expect(soundOn(s)).toBe(false);
    expect(SYNCED_SETTINGS).toContain('daybook.sound');
  });
  it('ask to play on Silent only while meditating, then hand it back', () => {
    const audioSession = { type: 'auto' };
    const release = claimAudio({ audioSession } as never);
    expect(audioSession.type).toBe('playback');
    release();
    expect(audioSession.type).toBe('auto');
    expect(claimAudio({} as never)).not.toThrow();
  });
});

describe('knowing where you are (RIT-1)', () => {
  it('the bar names all five parts, says what is next, and offers a way back', () => {
    const html = renderToStaticMarkup(<StageBar stage="meditate" first="meditate" progress={0} detail="Breathe" next="Next: sit, 10 min" onBack={noop} onLeave={noop} />);
    for (const l of ['Meditate', 'Prompt', 'Write', 'Reflect', 'Close', 'Breathe', 'Next: sit, 10 min']) expect(html).toContain(`>${l}<`);
    expect(html).toContain('aria-label="Back"');
    expect(renderToStaticMarkup(<StageBar stage="meditate" progress={0} onLeave={noop} />)).toMatch(/aria-label="Back" disabled/);
  });
});

describe('Reflect makes sense (ECHO-1, PRM-1)', () => {
  it('drops the method and step numbers but keeps the second question', () => {
    const raw = 'What does rest give you? Be precise. Approach: Motivational interviewing (MI) 1. Answer the main question. 2. You like to move. What would catch up with you if you stood still?';
    expect(cleanPromptText(raw)).toBe('What does rest give you? Be precise. You like to move. What would catch up with you if you stood still?');
  });
  it('never asks about a number of things you were not asked for', () => {
    expect(followUpFor('Which of your three reasons felt most true?', 'What does rest give you?')).toBe(OPEN_FOLLOW_UP);
    expect(followUpFor('Which of your three reasons felt most true?', 'Give three reasons to rest.')).toBe('Which of your three reasons felt most true?');
    expect(followUpFor('What would change if you believed it?', 'What does rest give you?')).toBe('What would change if you believed it?');
  });
});
