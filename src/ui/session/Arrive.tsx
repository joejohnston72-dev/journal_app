import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { breathPhase } from '../../session/breath';
import { onThisDay, yesterdaysIntention } from '../../session/record';
import { clock } from '../../session/timer';
import { strike } from '../../session/bell';
import { useNow } from './useNow';

/**
 * RIT-1 Arrive: a slow breath pacer while the coffee brews, yesterday's
 * intention and On this day. A soft bell when the brew time is up; you move
 * on when you're ready.
 */
export function Arrive({ minutes, onProgress, onReady }: { minutes: number; onProgress: (p: number) => void; onReady: () => void }) {
  const [startedAt] = useState(Date.now());
  const now = useNow(250);
  const elapsed = now - startedAt;
  const left = minutes * 60_000 - elapsed;
  const breath = breathPhase(elapsed);
  const intention = useLiveQuery(() => yesterdaysIntention(db), []);
  const otd = useLiveQuery(() => onThisDay(db), []);
  const rang = useRef(false);

  useEffect(() => onProgress(Math.min(1, elapsed / (minutes * 60_000))), [elapsed, minutes, onProgress]);
  useEffect(() => {
    if (left <= 0 && !rang.current) {
      rang.current = true;
      strike('soft');
    }
  }, [left]);

  return (
    <div className="stage arrive">
      <div className="breath" data-phase={breath.phase} aria-live="polite">
        <span className="breath-circle" aria-hidden="true" />
        <p className="breath-word">{breath.phase === 'in' ? 'Breathe in' : 'Breathe out'}</p>
        <p className="muted small">4 · 6</p>
      </div>
      <p className="muted small center">{left > 0 ? `Brewing · ${clock(left)} left` : 'Your coffee is ready'}</p>
      {intention && (
        <section className="card quiet-card">
          <p className="eyebrow-caps">Yesterday you set out to</p>
          <p className="serif-line">{intention}</p>
        </section>
      )}
      {otd && (
        <p className="on-this-day">
          On this day {otd.yearsAgo === 1 ? 'last year' : `${otd.yearsAgo} years ago`}: “{otd.excerpt}”
        </p>
      )}
      <div className="stage-foot">
        <button className="btn btn-block" onClick={onReady}>
          I’m ready
        </button>
      </div>
    </div>
  );
}
