import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { strike, unlockAudio } from '../session/bell';
import { HoldGesture, IRIS_BEAT_MS, RING_OUTER } from './hold';
import { reducedMotion } from './motion';

export interface IrisOrigin {
  x: number;
  y: number;
  /** Radius of the circle the page opens from. */
  r: number;
}

interface Props {
  label: string;
  onBegin: (origin: IrisOrigin) => void;
  /** A smaller circle, e.g. Hold to close. */
  small?: boolean;
  /** Shown inside the circle under the label, e.g. "20 min ▾". */
  children?: ReactNode;
}

/**
 * UX-4: the still pool on Today. Hold, and the ring fills (1.5 s); let go
 * early and it drains. Once the ring is a complete circle it holds for a beat,
 * then the circle grows until its orange fills the screen, and the next page
 * fades in over it (owner's spec, 8 Dec 2026; see Iris.tsx).
 */
export function HoldToBegin({ label, onBegin, small, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const beat = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const begin = useRef(onBegin);
  begin.current = onBegin;
  const [gesture] = useState(
    () =>
      new HoldGesture(() => {
        setHolding(false);
        setDone(true);
        // The bowl strikes as the ring completes (Showcase 1, screen 2).
        strike('start');
        const b = ref.current?.getBoundingClientRect();
        const origin = b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width * RING_OUTER } : { x: innerWidth / 2, y: innerHeight / 2, r: 100 };
        beat.current = setTimeout(() => begin.current(origin), reducedMotion() ? 0 : IRIS_BEAT_MS);
      }),
  );
  // Coming back to Today later: ready to hold again.
  useEffect(
    () => () => {
      clearTimeout(beat.current);
      gesture.reset();
    },
    [gesture],
  );

  const press = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    unlockAudio();
    gesture.reset();
    gesture.press();
    setHolding(true);
  };
  const release = () => {
    gesture.release();
    setHolding(false);
  };

  return (
    <div ref={ref} className={small ? 'hold hold-small' : 'hold'} data-holding={holding || undefined} data-done={done || undefined}>
      <svg className="hold-ring" viewBox="0 0 232 232" aria-hidden="true">
        <circle cx="116" cy="116" r="112" className="hold-track" />
        <circle cx="116" cy="116" r="112" className="hold-fill" pathLength={100} />
        <circle cx="116" cy="116" r="96" className="hold-halo" />
      </svg>
      <button
        className="hold-button"
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          // detail 0 = keyboard or VoiceOver activation: begin straight away.
          if (e.detail === 0) {
            unlockAudio();
            gesture.reset();
            gesture.activate();
          }
        }}
      >
        {label}
      </button>
      {children}
    </div>
  );
}
