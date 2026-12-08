import { useEffect, useState } from 'react';
import { clock } from '../../session/timer';
import { strike } from '../../session/bell';
import { useNow } from './useNow';

/**
 * Paper-first mornings: for notebook days, Write becomes a quiet timer. The
 * prompt stays on screen; a soft bell when the planned time is up; Done when
 * you are. The morning counts like any written one. (Scanning the page was
 * dropped with Photo and Scan, owner 8 Dec 2026.)
 */
export function PaperStage({ minutes, prompt, onProgress, onDone }: { minutes: number; prompt: string; onProgress: (p: number) => void; onDone: (minutesOnPaper: number) => void }) {
  const [startedAt] = useState(Date.now());
  const now = useNow(1000);
  const elapsed = now - startedAt;
  const left = minutes * 60_000 - elapsed;
  const [rang, setRang] = useState(false);
  useEffect(() => onProgress(Math.min(1, elapsed / (minutes * 60_000))), [elapsed, minutes, onProgress]);
  useEffect(() => {
    if (left <= 0 && !rang) {
      setRang(true);
      strike('soft');
    }
  }, [left, rang]);
  return (
    <div className="stage paper">
      <section className="letter" aria-label="Today’s prompt">
        <p className="letter-salutation">On paper today,</p>
        <p className="letter-text">{prompt}</p>
      </section>
      <div className="paper-time">
        <p className="sit-clock" aria-live="off">{left > 0 ? clock(left) : 'Time’s up'}</p>
        <p className="muted small">{left > 0 ? `of ${minutes} min · write in your notebook` : 'Finish your sentence; there’s no rush.'}</p>
      </div>
      <div className="stage-foot">
        <button className="btn btn-primary btn-block" onClick={() => onDone(Math.round(elapsed / 60_000))}>
          Done on paper
        </button>
      </div>
    </div>
  );
}
