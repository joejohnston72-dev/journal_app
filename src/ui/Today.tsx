import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Entry, type Prompt } from '../db/schema';
import { fullDate, isoWeek } from '../lib/format';
import { findTodaysEntry, findTodaysNotes, todaysEntryNumber } from '../db/entries';
import { isDividerLine } from '../lib/sessions';
import { cleanPromptText } from '../prompts/clean';
import { getStreak, writtenDays } from '../progress/streaks';
import { isGentleReturn, lastPractice, todaysIntention } from '../session/record';
import { lighterPrompt } from '../prompts/starter';
import { DotArc } from './DotArc';
import type { IrisOrigin } from './HoldToBegin';
import { unlockAudio } from '../session/bell';
import { savedLength, type FirstPath, type Length } from '../session/plan';
import { loopStatus, refreshLine, type LoopStatus } from '../insights/due';
import { Icon } from './icons';
import { fallbackPrompt, localDay, ratePrompt, skipPrompt, todaysPrompt } from '../prompts/library';
import { greeting } from './timeOfDay';

interface Props {
  /** Opens the step-by-step Refresh with Claude. */
  onRefresh: () => void;
  /** UX-4: Settings lives behind a button at the top of Today. */
  onSettings: () => void;
  /** RIT-1: a path card starts the session; `first` says what comes first (owner, 17 Dec 2026). */
  onBegin: (opts: { iris: IrisOrigin; length: Length; gentle?: { text: string }; first: FirstPath }) => void;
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
  const lastSit = useLiveQuery(() => lastPractice(db), []);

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
      {streak && <DotArc streak={streak} />}
      <h1 className="today-greeting">{greeting(now)}</h1>
      <p className="today-ask">Where would you like to start?</p>
      {/* Two paths (owner, 17 Dec 2026): choose what comes first; the other follows, then Close. */}
      <div className="paths">
        <PathCard
          kind="meditate"
          title="Meditate first"
          line="Check in, breathe, sit. Then write."
          foot={lastSit ? `Last time: ${lastSit}` : undefined}
          onBegin={(iris) => onBegin({ iris, length: savedLength(), gentle: gentle ? { text } : undefined, first: 'meditate' })}
        />
        <PathCard
          kind="journal"
          title="Journal first"
          quote={text}
          long={long}
          foot={gentle ? 'Welcome back. Something light.' : 'Write, reflect. Then sit.'}
          onBegin={(iris) => onBegin({ iris, length: savedLength(), gentle: gentle ? { text } : undefined, first: 'journal' })}
        />
      </div>
        </>
      )}
      {done && streak && <DotArc streak={streak} />}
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

/** One of Home's two paths: a floating card that opens the session like an iris. */
function PathCard({ kind, title, line, quote, long, foot, onBegin }: { kind: FirstPath; title: string; line?: string; quote?: string; long?: boolean; foot?: string; onBegin: (iris: IrisOrigin) => void }) {
  return (
    <button
      type="button"
      className={`path-card path-${kind}`}
      onClick={(e) => {
        unlockAudio();
        const b = e.currentTarget.getBoundingClientRect();
        onBegin({ x: b.left + b.width / 2, y: b.top + b.height / 2, r: Math.min(b.width, b.height) / 2 });
      }}
    >
      <span className="path-badge" aria-hidden="true">
        <Icon name={kind === 'meditate' ? 'sit' : 'page'} size={26} />
      </span>
      <span className="path-body">
        <span className="path-title">{title}</span>
        {line && <span className="path-line">{line}</span>}
        {quote && <span className={long ? 'path-quote path-quote-long' : 'path-quote'}>{quote}</span>}
        {foot && <span className="path-foot">{foot}</span>}
      </span>
    </button>
  );
}
