import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Prompt } from '../db/schema';
import { longDate } from '../lib/format';
import { getStreak, writtenDays } from '../progress/streaks';
import { isGentleReturn, todaysIntention } from '../session/record';
import { lighterPrompt } from '../prompts/starter';
import { DotArc } from './DotArc';
import { HoldToBegin, type IrisOrigin } from './HoldToBegin';
import { LENGTHS, savedLength, saveLength, type Length } from '../session/plan';
import { loopStatus, type LoopStatus } from '../insights/due';
import { Icon } from './icons';
import { fallbackPrompt, localDay, ratePrompt, skipPrompt, todaysPrompt } from '../prompts/library';

interface Props {
  /** Opens the Map tab, where the copy-and-paste update with Claude lives. */
  onUpdateMap: () => void;
  /** UX-4: Settings lives behind a button at the top of Today. */
  onSettings: () => void;
  /** RIT-1: Hold to begin starts the morning session. */
  onBegin: (opts: { iris: IrisOrigin; length: Length; gentle?: { text: string } }) => void;
}

export function Today({ onUpdateMap, onSettings, onBegin }: Props) {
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
  const gentle = useLiveQuery(async () => isGentleReturn(await writtenDays(db), day), [day]);
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (gentle && !chosen) setLength(10);
  }, [gentle, chosen]);

  if (servedId === undefined) return <main className="screen" />;
  const text = gentle ? lighterPrompt(now) : (served?.text ?? fallbackPrompt(now));

  return (
    <main className="screen today">
      <div className="today-top">
        <p className="eyebrow">{longDate(now)}</p>
        <button className="icon-btn" aria-label="Settings" onClick={onSettings}>
          <Icon name="settings" size={20} />
        </button>
      </div>
      {notice && <p className="notice small">{notice}</p>}
      {intention && <p className="today-intention">Today I’ll {intention.replace(/^today i[’']ll\s*/i, '')}</p>}
      <section className="letter" aria-label="Today’s prompt">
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
      {loop?.due && <LoopNudge loop={loop} onOpen={onUpdateMap} />}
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

/** LOOP-1: a quiet nudge to run the map update, which also plans the next prompts. Never a badge. */
function LoopNudge({ loop, onOpen }: { loop: LoopStatus; onOpen: () => void }) {
  const until = loop.plannedUntil
    ? new Date(loop.plannedUntil + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
    : null;
  return (
    <button className="today-nudge" onClick={onOpen}>
      {loop.waiting} {loop.waiting === 1 ? 'entry' : 'entries'} since your map last updated
      {until ? ` · prompts planned until ${until}` : ' · no prompts planned yet'}. <span className="today-nudge-go">Update with Claude</span>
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
