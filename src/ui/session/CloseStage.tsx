import { useState } from 'react';
import { HoldToBegin } from '../HoldToBegin';

export const FEELINGS = ['Heavy', 'Flat', 'Steady', 'Light'] as const;

/**
 * RIT-1 Close (from First Light): words and minutes, a quick "How do you
 * feel?", one intention for the day. Hold to close. "One thing you noticed"
 * (a pattern or a quote) arrives with Reflect and echoes (step 6).
 */
export function CloseStage({ words, sitMinutes, onClose }: { words: number; sitMinutes: number; onClose: (r: { feeling: string | null; intention: string | null }) => void }) {
  const [feeling, setFeeling] = useState<string | null>(null);
  const [intention, setIntention] = useState('');
  const summary = [words ? `${words} ${words === 1 ? 'word' : 'words'}` : null, sitMinutes ? `${sitMinutes} min sat` : null].filter(Boolean).join(' · ');
  return (
    <div className="stage close">
      <h2 className="close-title">That’s your morning.</h2>
      {summary && <p className="muted small">{summary}</p>}
      <p className="close-label">How do you feel?</p>
      <div className="row" role="radiogroup" aria-label="How do you feel?">
        {FEELINGS.map((f) => (
          <button key={f} className="btn small" role="radio" aria-checked={feeling === f} onClick={() => setFeeling(feeling === f ? null : f)}>
            {f}
          </button>
        ))}
      </div>
      <label className="close-label" htmlFor="intention">
        Today I’ll…
      </label>
      <input id="intention" className="field serif-field" placeholder="One intention, if you like" value={intention} onChange={(e) => setIntention(e.target.value)} />
      <div className="stage-foot center-foot">
        <HoldToBegin small label="Hold to close" onBegin={() => onClose({ feeling, intention: intention.trim() || null })} />
      </div>
    </div>
  );
}
