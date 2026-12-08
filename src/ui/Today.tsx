import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Prompt } from '../db/schema';
import { longDate } from '../lib/format';
import { findTodaysEntry } from '../db/entries';
import { getStreak, streakLine } from '../progress/streaks';
import { loopStatus, type LoopStatus } from '../insights/due';
import { Icon } from './icons';
import { fallbackPrompt, localDay, ratePrompt, skipPrompt, todaysPrompt } from '../prompts/library';

interface Props {
  onWrite: (opts: { entryId?: string; prompt?: string; promptId?: string; capture?: boolean }) => void;
  /** Opens the Map tab, where the copy-and-paste update with Claude lives. */
  onUpdateMap: () => void;
  /** UX-4: Settings lives behind a button at the top of Today. */
  onSettings: () => void;
}

export function Today({ onWrite, onUpdateMap, onSettings }: Props) {
  const now = new Date();
  const day = localDay(now);
  const [servedId, setServedId] = useState<string | null | undefined>(undefined);
  const [notice] = useState(() => sessionStorage.getItem('importNotice'));
  useEffect(() => sessionStorage.removeItem('importNotice'), []);

  useEffect(() => {
    void todaysPrompt(db, new Date()).then((p) => setServedId(p?.id ?? null));
  }, [day]);

  const served = useLiveQuery(() => (servedId ? db.prompts.get(servedId) : undefined), [servedId]);
  // One entry per day: the prompt answer and any quick thoughts all land here.
  const todays = useLiveQuery(() => findTodaysEntry(db, new Date()), [day]);
  const streak = useLiveQuery(() => getStreak(db, new Date()), [day]);
  const loop = useLiveQuery(() => loopStatus(db, new Date()), [day]);

  if (servedId === undefined) return <main className="screen" />;
  const text = served?.text ?? fallbackPrompt(now);

  return (
    <main className="screen">
      <div className="today-top">
        <p className="eyebrow">{longDate(now)}</p>
        <button className="icon-btn" aria-label="Settings" onClick={onSettings}>
          <Icon name="settings" size={20} />
        </button>
      </div>
      <h1>{now.getHours() < 12 ? 'Good morning' : 'Welcome back'}</h1>
      {streak && (
        <div className="streak" aria-label={streakLine(streak)}>
          <span className="streak-dots" aria-hidden="true">
            {streak.week.map((w) => (
              <span key={w.day} className="streak-dot" data-written={w.written || undefined} data-today={w.day === day || undefined} />
            ))}
          </span>
          <span className="muted small">{streakLine(streak)}</span>
        </div>
      )}
      {notice && <p className="notice small">{notice}</p>}
      <section className="card" aria-label="Today’s prompt">
        <p className="eyebrow">Today’s prompt</p>
        <p className="prompt-text">{text}</p>
        {served?.why && <p className="muted small">Why this prompt: {served.why}</p>}
        <button
          className="btn btn-primary"
          onClick={() => onWrite({ entryId: todays?.id, prompt: text, promptId: served?.id, capture: true })}
        >
          {todays ? 'Continue writing' : 'Write'}
        </button>
        {served && served.status !== 'answered' && (
          <div className="row">
            <button className="btn btn-quiet small" onClick={async () => setServedId((await skipPrompt(db, served.id))?.id ?? null)}>
              Skip for today
            </button>
          </div>
        )}
        {served && <PromptFeedback prompt={served} />}
      </section>
      <p className="muted small">Everything you write today stays together on one page.</p>
      {loop?.due && <LoopNudge loop={loop} onOpen={onUpdateMap} />}
    </main>
  );
}

/** LOOP-1: a quiet nudge to run the map update, which also plans the next prompts. Never a badge. */
function LoopNudge({ loop, onOpen }: { loop: LoopStatus; onOpen: () => void }) {
  const until = loop.plannedUntil
    ? new Date(loop.plannedUntil + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
    : null;
  return (
    <section className="card" aria-label="Update your map">
      <p className="eyebrow">When you have a few minutes</p>
      <p className="small">
        {loop.waiting} {loop.waiting === 1 ? 'entry' : 'entries'} since your map last updated.{' '}
        {until ? `Prompts are planned until ${until}.` : 'There are no prompts planned yet.'} Updating your map with Claude also plans your next
        prompts.
      </p>
      <button className="btn btn-quiet small" onClick={onOpen}>
        Update your map
      </button>
    </section>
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
