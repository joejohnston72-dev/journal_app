import type { CSSProperties, ReactNode } from 'react';
import type { IrisOrigin } from './HoldToBegin';
import { irisRadius } from './hold';

/**
 * UX-4, owner's spec (8 Dec 2026): after Hold to begin, the completed orange
 * circle grows until it fills the screen with orange (--dur-iris), then the
 * next page fades in over it (--dur). Reduce Motion: both are 0 s.
 * Without an origin the page simply appears.
 */
export function Iris({ origin, children }: { origin?: IrisOrigin; children: ReactNode }) {
  if (!origin) return <>{children}</>;
  // The whole screen, safe areas included: the measured window can be shorter than the iPhone's screen.
  const to = irisRadius(origin.x, origin.y, Math.max(innerWidth, screen.width), Math.max(innerHeight, screen.height)) + 2;
  const style = {
    '--iris-x': `${origin.x}px`,
    '--iris-y': `${origin.y}px`,
    '--iris-from': `${origin.r}px`,
    '--iris-scale': String(to / origin.r),
  } as CSSProperties;
  return (
    <>
      <div className="flood" style={style} aria-hidden="true" />
      <div className="iris">{children}</div>
    </>
  );
}
