import { useEffect, useRef, useState } from 'react';
import { bellsBetween, clock, newSit, pause, remainingMs, resume, satMs, start, stop, tick, type Sit } from '../../session/timer';
import { strike, unlockAudio } from '../../session/bell';
import { keepScreenOn } from '../../session/wakeLock';
import { useNow } from './useNow';

const SETTLE_SECONDS = 15;

/**
 * RIT-2 Meditate: an unguided timer with bowl bells and the screen kept on.
 * Time comes from the clock, so the sit is right even if the phone sleeps.
 */
export function Meditate({ minutes, onProgress, onDone }: { minutes: number; onProgress: (p: number) => void; onDone: (r: { seconds: number; guided: boolean }) => void }) {
  const [sit, setSit] = useState<Sit>(() => newSit(minutes, { settleSeconds: SETTLE_SECONDS, intervalMinutes: minutes >= 10 ? 5 : 0 }));
  const prev = useRef({ sit, at: Date.now() });
  const now = useNow(250);

  // Bring the timer up to the clock and ring any bells due since last look.
  useEffect(() => {
    if (sit.state !== 'settling' && sit.state !== 'running') return;
    const next = tick(sit, now);
    for (const b of bellsBetween(next, prev.current.sit, prev.current.at, now)) strike(b);
    prev.current = { sit: next, at: now };
    if (next !== sit) setSit(next);
  }, [now, sit]);

  useEffect(() => onProgress(sit.durationMs ? satMs(sit, now) / sit.durationMs : 0), [now, sit, onProgress]);

  const sitting = sit.state === 'settling' || sit.state === 'running' || sit.state === 'paused';
  useEffect(() => (sitting ? keepScreenOn() : undefined), [sitting]);

  const begin = () => {
    unlockAudio();
    const t = Date.now();
    const next = start(sit, t);
    prev.current = { sit, at: t };
    setSit(next);
  };
  const finish = (s: Sit) => onDone({ seconds: Math.round(satMs(s, Date.now()) / 1000), guided: false });

  const left = remainingMs(sit, now);
  return (
    <div className="stage meditate" data-sitting={sitting || undefined}>
      <div className="sit-body">
      <button
        className="sit-ring"
        aria-label={sit.state === 'running' || sit.state === 'settling' ? 'Pause' : sit.state === 'paused' ? 'Resume' : sit.state === 'idle' ? 'Begin the sit' : undefined}
        disabled={sit.state === 'finished'}
        onClick={() => (sit.state === 'idle' ? begin() : setSit(sit.state === 'paused' ? resume(sit, Date.now()) : pause(sit, Date.now())))}
      >
        <span className="sit-clock">{sit.state === 'settling' ? 'Settle in' : clock(left)}</span>
        <span className="muted small">
          {sit.state === 'paused' ? 'Paused · tap to go on' : `of ${minutes} min${sit.intervalMs ? ` · bell every ${sit.intervalMs / 60_000} min` : ''}`}
        </span>
      </button>
      <p className="sit-hint">{sit.state === 'idle' ? 'Tap the circle or Begin' : sit.state === 'paused' ? 'Paused' : sitting ? 'Tap the circle to pause' : '\u00a0'}</p>
      </div>
      <div className="stage-foot">
        {sit.state === 'idle' && (
          <button className="btn btn-primary btn-block" onClick={begin}>
            Begin
          </button>
        )}
        {sitting && (
          <button className="btn btn-quiet" onClick={() => finish(stop(sit, Date.now()))}>
            End the sit
          </button>
        )}
        {sit.state === 'finished' && (
          <button className="btn btn-primary btn-block" onClick={() => finish(sit)}>
            On to close
          </button>
        )}
      </div>
    </div>
  );
}
