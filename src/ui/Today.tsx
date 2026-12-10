import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Prompt } from '../db/schema';
import { fullDate, isoWeek } from '../lib/format';
import { todaysEntryNumber } from '../db/entries';
import { cleanPromptText } from '../prompts/clean';
import { getStreak, writtenDays } from '../progress/streaks';
import { isGentleReturn, todaysIntention } from '../session/record';
import { lighterPrompt } from '../prompts/starter';
import { DotArc } from './DotArc';
import { HoldToBegin, type IrisOrigin } from './HoldToBegin';
import { LENGTHS, savedLength, saveLength, type Length } from '../session/plan';
import { loopStatus, refreshLine, type LoopStatus } from '../insights/due';
import { Icon } from './icons';
import { fallbackPrompt, localDay, ratePrompt, skipPrompt, todaysPrompt } from '../prompts/library';

interface Props {
  /** Opens the step-by-step Refresh with Claude. */
  onRefresh: () => void;
  /** UX-4: Settings lives behind a button at the top of Today. */
  onSettings: () => void;
  /** RIT-1: Hold to begin starts the morning session. */
  onBegin: (opts: { iris: IrisOrigin; length: Length; gentle?: { text: string } }) => void;
}

export function Today({ onRefresh, onSettings, onBegin }: Props) {
  const now = new Date();
  const day = localDay(now);
  const [servedId, setServedId] = useState<string | null | undefined>(undefined);
  const [length, setLength] = useState<Length>(() => savedLength());
  const [notice] = useState(() => sessionStorage.getItem('importNotice'));
  useEffect(() => sessionStorage.removeItem('importNotice'), []);

  useEffect(() => {
    void todaysPrompt(db, new Date()).then((p) => setServedId(p?.id ?? null));
  }, [day]);

  const served = useLiveQuery(() => (servedId ? db.prompts.get(servedId) : undefined), [servedId]);
  const streak = useLiveQuery(() => getStreak(db, new Date()), [day]);
  const loop = useLiveQuery(() => loopStatus(db, new Date()), [day]);
  const intention = useLiveQuery(() => todaysIntention(db, new Date()), [day]);
  // Gentle return: after a few days away, a light prompt and a short session. No counts, anywhere.
  const entryNo = useLiveQuery(() => todaysEntryNumber(db, new Date()), [day]);
  const gentle = useLiveQuery(async () => isGentleReturn(await writtenDays(db), day), [day]);
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (gentle && !chosen) setLength(10);
  }, [gentle, chosen]);

  if (servedId === undefined) return <main className="screen" />;
  const text = gentle ? lighterPrompt(now) : cleanPromptText(served?.text ?? fallbackPrompt(now));
  // Today fits one screen: a long prompt sets a little smaller.
  const long = text.length > 140;

  return (
    <main className="screen today">
      <div className="today-top">
        <div className="today-date">
          <p className="eyebrow">{fullDate(now)}</p>
          <p className="today-tracker">
            Week {isoWeek(now).week}
            {entryNo ? ` · Entry ${entryNo}` : ''}
          </p>
        </div>
        <button className="icon-btn" aria-label="Settings" onClick={onSettings}>
          <Icon name="settings" size={20} />
        </button>
      </div>
      {notice && <p className="notice small">{notice}</p>}
      {intention && <p className="today-intention">Today I’ll {intention.replace(/^today i[’']ll\s*/i, '')}</p>}
      <section className={long ? 'letter letter-long' : 'letter'} aria-label="Today’s prompt">
        <p className="letter-salutation">{gentle ? 'Welcome back. Something light,' : 'A question for this morning,'}</p>
        <p className="letter-text">{text}</p>
        {!gentle && served?.why && <p className="letter-why">— {served.why}</p>}
      </section>
      <div className="today-begin">
        <HoldToBegin label="Hold to begin" onBegin={(iris) => onBegin({ iris, length, gentle: gentle ? { text } : undefined })}>
          <span className="length-in-circle" aria-hidden="true">
            {length} min
          </span>
        </HoldToBegin>
        <LengthChips value={length} onChange={(n) => (setChosen(true), setLength(n), saveLength(n))} />
      </div>
      {streak && <DotArc streak={streak} />}
      {!gentle && served && served.status !== 'answered' && (
        <button className="btn btn-quiet small not-today" onClick={async () => setServedId((await skipPrompt(db, served.id))?.id ?? null)}>
          Not today
        </button>
      )}
      {loop?.due && <RefreshNotice loop={loop} onOpen={onRefresh} />}
    </main>
  );
}

/**
 * "How long have you got?" Four tappable chips under the circle. No dropdown:
 * one tap, nothing pops up, and it never starts the hold by accident.
 */
export function LengthChips({ value, onChange }: { value: Length; onChange: (n: Length) => void }) {
  return (
    <div className="length-chips" role="radiogroup" aria-label="How long have you got?">
      {LENGTHS.map((n) => (
        <button key={n} type="button" role="radio" aria-checked={n === value} onClick={() => onChange(n)}>
          {n}
          <span className="length-unit"> min</span>
        </button>
      ))}
    </div>
  );
}

/** LOOP-1: one quiet line when prompts run low or there's plenty new for Claude. Never a badge. */
function RefreshNotice({ loop, onOpen }: { loop: LoopStatus; onOpen: () => void }) {
  return (
    <button className="today-nudge" onClick={onOpen}>
      {refreshLine(loop)} <span className="today-nudge-go">Start</span>
    </button>
  );
}

/** PRM-3: per-prompt signal for the generator. Optional and quiet. */
export function PromptFeedback({ prompt }: { prompt: Prompt }) {
  const [note, setNote] = useState(prompt.feedback ?? '');
  const [open, setOpen] = useState(false);
  const set = (r: 1 | -1) => ratePrompt(db, prompt.id, prompt.rating === r ? null : r);
  return (
    <div className="prompt-feedback">
      <div className="row">
        <button className="btn btn-quiet small" aria-pressed={prompt.rating === 1} onClick={() => void set(1)}>
          Good prompt
        </button>
        <button className="btn btn-quiet small" aria-pressed={prompt.rating === -1} onClick={() => void set(-1)}>
          Not for me
        </button>
        <button className="btn btn-quiet small" onClick={() => setOpen(!open)}>
          {prompt.feedback ? 'Edit note' : 'Add a note'}
        </button>
      </div>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await ratePrompt(db, prompt.id, prompt.rating, note);
            setOpen(false);
          }}
        >
          <textarea className="field" rows={2} placeholder="What would make prompts like this better?" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn small">Save note</button>
        </form>
      )}
    </div>
  );
}
