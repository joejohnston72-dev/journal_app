import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/schema';
import { onThisDay, yesterdaysIntention, yesterdaysLine } from '../../session/record';
import { questionSalutation } from '../timeOfDay';

export interface ShownPrompt {
  id: string | null;
  text: string;
  why: string | null;
}

/**
 * RIT-1 Prompt: the letter in full. One primary action, Write; Not today
 * moves on to the sit without writing, Swap brings the next prompt, Lighter
 * offers a gentler one. Yesterday's intention and On this day sit beneath
 * the letter (they lived on Arrive, removed 8 Dec 2026).
 */
export function PromptStage({ prompt, onWrite, onNotToday, onSwap, onLighter, onPaper }: { prompt: ShownPrompt; onWrite: () => void; onNotToday: () => void; onSwap?: () => void; onLighter?: () => void; onPaper?: () => void }) {
  const intention = useLiveQuery(() => yesterdaysIntention(db), []);
  const otd = useLiveQuery(() => onThisDay(db), []);
  const thread = useLiveQuery(() => yesterdaysLine(db), []);
  return (
    <div className="stage">
      <p className="stage-intro">Read the question, take a breath, then write whatever comes.</p>
      <section className="letter" aria-label="Today’s prompt">
        <p className="letter-salutation">{questionSalutation()}</p>
        <p className="letter-text">{prompt.text}</p>
        {prompt.why && <p className="letter-why">— {prompt.why}</p>}
      </section>
      {(intention || thread) && (
        <section className="card quiet-card" aria-label="Yesterday’s thread">
          {intention && (
            <>
              <p className="eyebrow-caps">Yesterday you set out to</p>
              <p className="serif-line">{intention}</p>
            </>
          )}
          {thread && (
            <>
              <p className="eyebrow-caps">Yesterday you wrote</p>
              <p className="serif-line">“{thread}”</p>
            </>
          )}
        </section>
      )}
      {otd && (
        <p className="on-this-day">
          On this day {otd.yearsAgo === 1 ? 'last year' : `${otd.yearsAgo} years ago`}: “{otd.excerpt}”
        </p>
      )}
      <div className="stage-foot">
        <button className="btn btn-primary btn-block" onClick={onWrite}>
          Write
        </button>
        <div className="btn-trio">
          <button className="btn" onClick={onNotToday}>
            Not today
          </button>
          {onSwap && (
            <button className="btn" onClick={onSwap}>
              Swap
            </button>
          )}
          {onLighter && (
            <button className="btn" onClick={onLighter}>
              Lighter
            </button>
          )}
        </div>
        {onPaper && (
          <button className="btn btn-quiet small center-self" onClick={onPaper}>
            On paper today
          </button>
        )}
      </div>
    </div>
  );
}
