import type { CSSProperties, ReactNode } from 'react';
import type { IrisOrigin } from './HoldToBegin';
import { irisRadius } from './hold';

/**
 * UX-4: after Hold to begin, the writing page opens like an iris from the
 * ring's inner edge, widening past the screen edges (--dur-iris, 0 s with Reduce Motion).
 * Without an origin the page simply appears, as before.
 */
export function Iris({ origin, children }: { origin?: IrisOrigin; children: ReactNode }) {
  if (!origin) return <>{children}</>;
  const style = {
    '--iris-x': `${origin.x}px`,
    '--iris-y': `${origin.y}px`,
    '--iris-from': `${origin.r}px`,
    // The whole screen, safe areas included: the measured window can be shorter than the iPhone's screen.
    '--iris-to': `${irisRadius(origin.x, origin.y, Math.max(innerWidth, screen.width), Math.max(innerHeight, screen.height)) + 2}px`,
  } as CSSProperties;
  return (
    <div className="iris" style={style}>
      {children}
    </div>
  );
}
