import { useEffect, useState } from 'react';
import { clock } from '../../session/timer';
import { openEndedProgress } from '../../session/plan';
import { useNow } from './useNow';

/**
 * Paper-first mornings: for notebook days, Write becomes a quiet clock that
 * counts up (no target: it takes as long as it takes). Prompt on screen; Done when
 * you are. The morning counts like any written one. (Scanning the page was
 * dropped with Photo and Scan, owner 8 Dec 2026.)
 */
export function PaperStage({ prompt, onProgress, onDone }: { prompt: string; onProgress: (p: number) => void; onDone: (minutesOnPaper: number) => void }) {
  const [startedAt] = useState(Date.now());
  const now = useNow(1000);
  const elapsed = now - startedAt;
  useEffect(() => onProgress(openEndedProgress(elapsed)), [elapsed, onProgress]);
  return (
    <div className="stage paper">
      <section className="letter" aria-label="Today’s prompt">
        <p className="letter-salutation">On paper today,</p>
        <p className="letter-text">{prompt}</p>
      </section>
      <div className="paper-time">
        <p className="sit-clock" aria-live="off">{clock(elapsed)}</p>
        <p className="muted small">Write in your notebook; there’s no rush.</p>
      </div>
      <div className="stage-foot">
        <button className="btn btn-primary btn-block" onClick={() => onDone(Math.round(elapsed / 60_000))}>
          Done on paper
        </button>
      </div>
    </div>
  );
}
