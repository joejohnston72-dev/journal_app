import { useLayoutEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { noticedForClose } from '../../insights/loop';
import { HoldToBegin } from '../HoldToBegin';
import { partOfDay } from '../timeOfDay';

export interface CloseDraft {
  feeling: string | null;
  intention: string;
}

export const FEELINGS = ['Heavy', 'Flat', 'Steady', 'Light'] as const;

/**
 * RIT-1 Close (from First Light): words and minutes, a quick "How do you
 * feel?", one intention for the day. Hold to close. "One thing you noticed"
 * is the newest pattern from your last Claude update, with your own words.
 */
export function CloseStage({ words, sitMinutes, draft, onDraft, onClose }: { words: number; sitMinutes: number; draft?: CloseDraft; onDraft?: (d: CloseDraft) => void; onClose: (r: { feeling: string | null; intention: string | null }) => void }) {
  const [feeling, setFeeling] = useState<string | null>(draft?.feeling ?? null);
  const [intention, setIntention] = useState(draft?.intention ?? '');
  // Kept if you go back a screen.
  useLayoutEffect(() => {
    onDraft?.({ feeling, intention });
  }, [feeling, intention]);
  const noticed = useLiveQuery(() => noticedForClose(db), []);
  const summary = [words ? `${words} ${words === 1 ? 'word' : 'words'}` : null, sitMinutes ? `${sitMinutes} min sat` : null].filter(Boolean).join(' · ');
  return (
    <div className="stage close">
      <h2 className="close-title">That’s your {partOfDay()}.</h2>
      {summary && <p className="muted small">{summary}</p>}
      {noticed && (
        <section className="card quiet-card noticed" aria-label="One thing you noticed">
          <p className="eyebrow-caps">One thing you noticed</p>
          <p className="serif-line">{noticed.text}</p>
          {noticed.evidence[0] && <p className="muted small">You wrote: “{noticed.evidence[0].quote}”</p>}
        </section>
      )}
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
      <input id="intention" className="field serif-field" spellCheck={false} placeholder="One intention, if you like" value={intention} onChange={(e) => setIntention(e.target.value)} />
      <div className="stage-foot center-foot">
        <HoldToBegin small label="Hold to close" onBegin={() => onClose({ feeling, intention: intention.trim() || null })} />
      </div>
    </div>
  );
}
