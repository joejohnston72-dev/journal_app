import { useEffect, useRef, useState } from 'react';
import { bellsBetween, clock, newSit, pause, remainingMs, resume, satMs, start, stop, tick, type Sit } from '../../session/timer';
import { strike, unlockAudio } from '../../session/bell';
import { keepScreenOn } from '../../session/wakeLock';
import { mindfulShortcut, guidedShortcut } from '../../session/shortcuts';
import { useNow } from './useNow';

const SETTLE_SECONDS = 15;

/**
 * RIT-2 Meditate: an unguided timer with bowl bells, the screen kept on, or
 * "Guided in Medito" through a Shortcut and "I sat" on return. Time comes from
 * the clock, so the sit is right even if the phone sleeps.
 */
export function Meditate({ minutes, onProgress, onDone }: { minutes: number; onProgress: (p: number) => void; onDone: (r: { seconds: number; guided: boolean }) => void }) {
  const [mode, setMode] = useState<'timer' | 'guided'>('timer');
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

  if (mode === 'guided') return <Guided minutes={minutes} onBack={() => setMode('timer')} onDone={(seconds) => onDone({ seconds, guided: true })} />;

  const left = remainingMs(sit, now);
  return (
    <div className="stage meditate" data-sitting={sitting || undefined}>
      {sit.state === 'idle' && (
        <div className="segmented" role="tablist" aria-label="How to sit">
          <button role="tab" aria-selected="true">
            Unguided
          </button>
          <button role="tab" aria-selected="false" onClick={() => setMode('guided')}>
            Guided in Medito
          </button>
        </div>
      )}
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
          <>
            <a className="btn btn-block" href={mindfulShortcut(Math.round(satMs(sit, now) / 60_000))}>
              Log to Apple Health
            </a>
            <button className="btn btn-primary btn-block" onClick={() => finish(sit)}>
              On to close
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Guided({ minutes, onBack, onDone }: { minutes: number; onBack: () => void; onDone: (seconds: number) => void }) {
  const [opened, setOpened] = useState(false);
  const [sat, setSat] = useState(minutes);
  return (
    <div className="stage meditate">
      <div className="segmented" role="tablist" aria-label="How to sit">
        <button role="tab" aria-selected="false" onClick={onBack}>
          Unguided
        </button>
        <button role="tab" aria-selected="true">
          Guided in Medito
        </button>
      </div>
      <p className="center muted">A Shortcut opens Medito. Come back here when you’ve finished.</p>
      <div className="stage-foot">
        <a className="btn btn-block" href={guidedShortcut()} onClick={() => setOpened(true)}>
          Open Medito
        </a>
        {opened && (
          <label className="row center-row">
            <span>I sat for</span>
            <select className="field field-inline" value={sat} onChange={(e) => setSat(Number(e.target.value))}>
              {[5, 10, 15, 20, 30].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn btn-primary btn-block" onClick={() => onDone(opened ? sat * 60 : 0)}>
          {opened ? 'I sat' : 'Skip the sit'}
        </button>
      </div>
    </div>
  );
}
