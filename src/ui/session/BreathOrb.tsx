import { useEffect, useRef, type ReactNode } from 'react';
import { fullnessAt, type Breath } from '../../session/recommend';

const SMALL = 0.58;

/**
 * The breathing circle. Its size is worked out from the clock on every frame,
 * so it moves from the very first breath, never jumps, and can pause anywhere.
 * It keeps moving under Reduce Motion: this slow swell is the instruction itself,
 * not decoration, and without it there is nothing to breathe with.
 */
export function BreathOrb({ breath, elapsed, children }: { breath: Breath | null; elapsed: () => number; children: ReactNode }) {
  const orb = useRef<HTMLSpanElement>(null);
  const read = useRef(elapsed);
  read.current = elapsed;
  useEffect(() => {
    if (!breath) return;
    let id = 0;
    const draw = () => {
      const full = fullnessAt(breath, read.current());
      if (orb.current) {
        orb.current.style.transform = `scale(${SMALL + (1 - SMALL) * full})`;
        orb.current.style.opacity = String(0.6 + 0.4 * full);
      }
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [breath]);
  return (
    <span className="breath-orb-wrap">
      <span ref={orb} className="breath-orb" style={{ transform: `scale(${SMALL})` }} aria-hidden="true" />
      <span className="breath-inner">{children}</span>
    </span>
  );
}
