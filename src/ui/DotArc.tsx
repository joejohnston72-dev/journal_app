import { ARC, arcDots, arcLabel, arcLine } from '../progress/arc';
import type { Streak } from '../progress/streaks';

/**
 * PROG-1: the dot arc. The week rises like a sunrise over a horizon line;
 * each morning kept is a dot with a faint ripple, a missed day is a small
 * quiet dot, and today (not yet) is an open ring. No numbers, no flames.
 */
export function DotArc({ streak }: { streak: Streak }) {
  const dots = arcDots(streak.week);
  return (
    <figure className="dot-arc">
      <svg role="img" aria-label={arcLabel(streak)} viewBox={`0 0 ${ARC.width} ${ARC.height}`} width={ARC.width} height={ARC.height}>
        <line x1="0" y1={ARC.horizon} x2={ARC.width} y2={ARC.horizon} className="arc-horizon" />
        {dots.map((d) =>
          d.state === 'written' ? (
            <g key={d.day} className="arc-kept">
              <circle cx={d.x} cy={d.y} r="9" className="arc-ripple" />
              <circle cx={d.x} cy={d.y} r="4" />
            </g>
          ) : d.state === 'open' ? (
            <circle key={d.day} cx={d.x} cy={d.y} r="5" className="arc-open" />
          ) : (
            <circle key={d.day} cx={d.x} cy={d.y} r="3.5" className="arc-missed" />
          ),
        )}
      </svg>
      <figcaption aria-hidden="true">{arcLine(streak)}</figcaption>
    </figure>
  );
}
