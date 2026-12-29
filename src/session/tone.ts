import type { Stage } from './plan';

/**
 * UX-2, RIT-1: each part of a session has its own colour, so you can feel
 * where you are (owner, 29 Dec 2026). Colours are in tokens.css, per theme.
 */
export type Tone = 'dawn' | 'breathe' | 'sit' | 'write' | 'reflect';

export const STAGE_TONE: Record<Stage, Tone> = {
  prompt: 'write',
  write: 'write',
  reflect: 'reflect',
  meditate: 'sit',
  close: 'dawn',
};
