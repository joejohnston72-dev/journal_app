import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Entry, type Prompt } from '../db/schema';
import { fullDate, isoWeek } from '../lib/format';
import { findTodaysEntry, findTodaysNotes, todaysEntryNumber } from '../db/entries';
import { isDividerLine } from '../lib/sessions';
import { cleanPromptText } from '../prompts/clean';
import { getStreak, writtenDays } from '../progress/streaks';
import { isGentleReturn, todaysIntention } from '../session/record';
import { lighterPrompt } from '../prompts/starter';
import { DotArc } from './DotArc';
import { HoldToBegin, type IrisOrigin } from './HoldToBegin';
import { savedLength, type Length } from '../session/plan';
import { loopStatus, refreshLine, type LoopStatus } from '../insights/due';
import { Icon } from './icons';
import { fallbackPrompt, localDay, ratePrompt, skipPrompt, todaysPrompt } from '../prompts/library';
import { questionSalutation } from './timeOfDay';

interface Props {
  /** Opens the step-by-step Refresh with Claude. */
  onRefresh: () => void;
  /** UX-4: Settings lives behind a button at the top of Today. */
  onSettings: () => void;
  /** RIT-1: Hold to begin starts the morning session. */
  onBegin: (opts: { iris: IrisOrigin; length: Length; gentle?: { text: string } }) => void;
  /** Opens one of today's pages (the prompt answer or the quick notes). */
  onOpenEntry: (entryId: string) => void;
  /** Goes to the Journal library of every entry. */
  onJournal: () => void;
}

export function Today({ onRefresh, onSettings, onBegin, onOpenEntry, onJournal }: Props) {
  const now = new Date();
  const day = localDay(now);
  const [servedId, setServedId] = useState<string | null | undefined>(undefined);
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

  const answer = useLiveQuery(() => findTodaysEntry(db, new Date()), [day]);
  const notes = useLiveQuery(() => findTodaysNotes(db, new Date()), [day]);

  if (servedId === undefined) return <main className="screen" />;
  // Once today's prompt is answered it leaves Today; today's own pages take its place (owner, 13 Dec 2026).
  const done = !gentle && served?.status === 'answered';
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
      {done ? (
        <DoneToday answer={answer} notes={notes} onOpenEntry={onOpenEntry} onJournal={onJournal} />
      ) : (
        <>
      <section className={long ? 'letter letter-long' : 'letter'} aria-label="Today’s prompt">
        <p className="letter-salutation">{gentle ? 'Welcome back. Something light,' : questionSalutation(now)}</p>
        <p className="letter-text">{text}</p>
        {!gentle && served?.why && <p className="letter-why">— {served.why}</p>}
      </section>
      <div className="today-begin">
        {/* No time picker: writing takes as long as it takes; the sit length is chosen on Meditate (owner, 10 Dec 2026). */}
        <HoldToBegin label="Hold to begin" onBegin={(iris) => onBegin({ iris, length: savedLength(), gentle: gentle ? { text } : undefined })} />
      </div>
        </>
      )}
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

/** First few lines of a page for the Today card, divider lines skipped. */
function preview(body: string): string {
  return body
    .split('\n')
    .filter((l) => l.trim() && !isDividerLine(l))
    .join(' ')
    .slice(0, 220);
}

/** Today after the prompt is answered: today's pages and the way into the library. */
function DoneToday({
  answer,
  notes,
  onOpenEntry,
  onJournal,
}: {
  answer: Entry | undefined;
  notes: Entry | undefined;
  onOpenEntry: (entryId: string) => void;
  onJournal: () => void;
}) {
  const pages = [
    answer && { id: answer.id, label: 'Today’s page', text: preview(answer.body) },
    notes && { id: notes.id, label: 'Quick notes', text: preview(notes.body) },
  ].filter((x): x is { id: string; label: string; text: string } => !!x);
  return (
    <section className="today-done" aria-label="Today’s pages">
      <p className="letter-salutation">Today’s prompt is answered.</p>
      {pages.map((p) => (
        <button key={p.id} className="card today-page" onClick={() => onOpenEntry(p.id)}>
          <span className="eyebrow-caps">{p.label}</span>
          <span className="today-page-text">{p.text || 'Nothing written yet.'}</span>
        </button>
      ))}
      <button className="btn btn-quiet small" onClick={onJournal}>
        All entries
      </button>
    </section>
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
          <textarea className="field" rows={2} spellCheck={false} placeholder="What would make prompts like this better?" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn small">Save note</button>
        </form>
      )}
    </div>
  );
}
