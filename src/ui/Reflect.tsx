import { cleanPromptText } from '../prompts/clean';
import { useState } from 'react';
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
}

const LABELS = ['Hard going', 'Meh', 'Okay', 'Good', 'Really good'];

/** Close step (brief → Daily session, step 6): optional session rating + prompt feedback. Skippable, no guilt. */
export function Reflect({ entryId, promptId, onDone, sessionId }: Props) {
  const prompt = useLiveQuery(() => (promptId ? db.prompts.get(promptId) : undefined), [promptId]);
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState('');

  const finish = async (save: boolean) => {
    if (promptId) await markAnswered(db, promptId);
    if (save && (rating !== null || note.trim())) {
      if (sessionId) await updateMorning(db, sessionId, { rating, note: note.trim() || null });
      else await recordSession(db, { promptId: promptId ?? null, entryId, rating, note });
    }
    onDone();
  };

  const body = (
    <>
          {prompt?.followUp && (
            <section className="letter follow-up" aria-label="A question back">
              <p className="letter-salutation">A question back, from your last Claude update,</p>
              <p className="letter-text">{prompt.followUp}</p>
            </section>
          )}
          <h2>How was this session?</h2>
          <div className="row" role="radiogroup" aria-label="Session rating">
            {LABELS.map((l, i) => (
              <button key={l} className="btn small" role="radio" aria-checked={rating === i + 1} onClick={() => setRating(rating === i + 1 ? null : i + 1)}>
                {l}
              </button>
            ))}
          </div>
          <textarea className="field" rows={2} spellCheck={false} placeholder={prompt?.followUp ? "Answer in a line, if you like" : "One line, if you like"} value={note} onChange={(e) => setNote(e.target.value)} />
          {prompt && (
            <>
              <p className="eyebrow">The prompt</p>
              <p className="muted">{cleanPromptText(prompt.text)}</p>
              <PromptFeedback prompt={prompt} />
            </>
          )}
          {sessionId ? (
            // In a session: one full-width action, and Skip sits in the stage bar.
            <div className="stage-foot">
              <button className="btn btn-primary btn-block" onClick={() => void finish(true)}>
                On to meditate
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
    <div className="editor" role="dialog" aria-label="How was this session?">
      <div className="editor-scroll">
        <div className="editor-inner">{body}</div>
      </div>
    </div>
  );
}
