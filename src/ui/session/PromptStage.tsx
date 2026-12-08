export interface ShownPrompt {
  id: string | null;
  text: string;
  why: string | null;
}

/**
 * RIT-1 Prompt: the letter in full. One primary action, Write; Not today
 * moves on to the sit without writing, Swap brings the next prompt, Lighter
 * offers a gentler one.
 */
export function PromptStage({ prompt, onWrite, onNotToday, onSwap, onLighter }: { prompt: ShownPrompt; onWrite: () => void; onNotToday: () => void; onSwap?: () => void; onLighter: () => void }) {
  return (
    <div className="stage">
      <section className="letter" aria-label="Today’s prompt">
        <p className="letter-salutation">A question for this morning,</p>
        <p className="letter-text">{prompt.text}</p>
        {prompt.why && <p className="letter-why">— {prompt.why}</p>}
      </section>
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
          <button className="btn" onClick={onLighter}>
            Lighter
          </button>
        </div>
      </div>
    </div>
  );
}
