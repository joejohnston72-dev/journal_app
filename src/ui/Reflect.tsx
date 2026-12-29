import { OPEN_FOLLOW_UP, cleanPromptText, followUpFor } from '../prompts/clean';
import { useLayoutEffect, useState, type RefObject } from 'react';
import type { SwipeNav } from './swipe';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { markAnswered, recordSession } from '../prompts/library';
import { PromptFeedback } from './Today';
import { updateMorning } from '../session/record';

interface Props {
  entryId: string;
  promptId?: string;
  onDone: () => void;
  /** RIT-1: inside Session mode the rating goes on that session's record, and the stage frame comes from the session. */
  sessionId?: string;
  /** In a session: what the button says, e.g. "On to close". */
  nextLabel?: string;
  /** In a session: what you've tapped and typed, kept if you go back a screen. */
  draft?: ReflectDraft;
  onDraft?: (d: ReflectDraft) => void;
  /** In a session: lets a swipe forward save, the same as the button. */
  nav?: RefObject<SwipeNav>;
}

export interface ReflectDraft {
  rating: number | null;
  note: string;
}

const LABELS = ['Hard going', 'Meh', 'Okay', 'Good', 'Really good'];

/** Close step (brief → Daily session, step 6): one more question with its answer box, then how the writing felt; prompt feedback is tucked away (owner, 29 Dec 2026: the old order made no sense). Skippable, no guilt. */
export function Reflect({ entryId, promptId, onDone, sessionId, nextLabel = 'On to meditate', draft, onDraft, nav }: Props) {
  const prompt = useLiveQuery(() => (promptId ? db.prompts.get(promptId) : undefined), [promptId]);
  const [rating, setRating] = useState<number | null>(draft?.rating ?? null);
  const [note, setNote] = useState(draft?.note ?? '');
  useLayoutEffect(() => {
    onDraft?.({ rating, note });
  }, [rating, note]);

  const finish = async (save: boolean) => {
    if (promptId) await markAnswered(db, promptId);
    if (save && (rating !== null || note.trim())) {
      if (sessionId) await updateMorning(db, sessionId, { rating, note: note.trim() || null });
      else await recordSession(db, { promptId: promptId ?? null, entryId, rating, note });
    }
    onDone();
  };

  useLayoutEffect(() => {
    if (!nav) return;
    nav.current = { forward: () => void finish(true) };
    return () => {
      nav.current = {};
    };
  });

  const body = (
    <>
          <section className="letter follow-up" aria-label="One more question">
            <p className="letter-salutation">About what you just wrote,</p>
            <p className="letter-text">{prompt?.followUp ? followUpFor(prompt.followUp, prompt.text) : OPEN_FOLLOW_UP}</p>
          </section>
          <textarea className="field" rows={3} spellCheck={false} aria-label="Your answer" placeholder="A line, if you like" value={note} onChange={(e) => setNote(e.target.value)} />
          <p className="close-label">How did the writing feel?</p>
          <div className="row" role="radiogroup" aria-label="How did the writing feel?">
            {LABELS.map((l, i) => (
              <button key={l} className="btn small" role="radio" aria-checked={rating === i + 1} onClick={() => setRating(rating === i + 1 ? null : i + 1)}>
                {l}
              </button>
            ))}
          </div>
          {prompt && (
            <details className="reflect-prompt">
              <summary className="muted small">Was today’s prompt a good one?</summary>
              <p className="muted small">{cleanPromptText(prompt.text)}</p>
              <PromptFeedback prompt={prompt} />
            </details>
          )}
          {sessionId ? (
            // In a session: one full-width action, and Skip sits in the stage bar.
            <div className="stage-foot">
              <button className="btn btn-primary btn-block" onClick={() => void finish(true)}>
                {nextLabel}
              </button>
            </div>
          ) : (
            <div className="row">
              <button className="btn btn-primary" onClick={() => void finish(true)}>
                Done
              </button>
              <button className="btn btn-quiet" onClick={() => void finish(false)}>
                Skip
              </button>
            </div>
          )}
    </>
  );
  if (sessionId) return body;
  return (
    <div className="editor" role="dialog" aria-label="About what you just wrote">
      <div className="editor-scroll">
        <div className="editor-inner">{body}</div>
      </div>
    </div>
  );
}
