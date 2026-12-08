import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { getStreak, writtenDays } from '../progress/streaks';
import { arcLine } from '../progress/arc';
import { duration, lastSevenDays, milestone, monthDots } from '../progress/summary';
import { localDay } from '../prompts/library';
import { DotArc } from './DotArc';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** PROG-1, PROG-2 (Showcase 1, screen 10): the dot arc large, plain numbers, the month as quiet dots. */
export function Progress() {
  const now = new Date();
  const today = localDay(now);
  const streak = useLiveQuery(() => getStreak(db, new Date()), [today]);
  const week = useLiveQuery(() => lastSevenDays(db, new Date()), [today]);
  const days = useLiveQuery(() => writtenDays(db), []);
  const pageDays = useLiveQuery(async () => {
    const list: string[] = [];
    await db.entries.each((e) => {
      if (!e.deletedAt && e.body.trim()) list.push(localDay(new Date(e.originalDate)));
    });
    return list;
  }, []);
  if (!streak || !week || !days) return null;
  const cells = monthDots(days, now.getFullYear(), now.getMonth(), today);
  const note = pageDays ? milestone(pageDays, today) : null;

  return (
    <section className="progress" aria-label="Progress">
      <div className="progress-arc">
        <DotArc streak={streak} />
      </div>
      <p className="progress-line">{arcLine(streak)}</p>
      <p className="muted small center">A morning counts if you wrote or sat.</p>
      <dl className="stats">
        <div>
          <dt>writing, 7 days</dt>
          <dd>{duration(week.writingMs)}</dd>
        </div>
        <div>
          <dt>sitting, 7 days</dt>
          <dd>{duration(week.sittingMs)}</dd>
        </div>
        <div>
          <dt>words, 7 days</dt>
          <dd>{week.words.toLocaleString()}</dd>
        </div>
      </dl>
      <p className="eyebrow-caps month-name">{now.toLocaleDateString(undefined, { month: 'long' })}</p>
      <div className="month" role="grid" aria-label="This month">
        {DOW.map((d, i) => (
          <span key={`d${i}`} className="month-dow" aria-hidden="true">
            {d}
          </span>
        ))}
        {cells.map((c, i) =>
          c ? (
            <span key={c.day} className="month-cell" data-state={c.state} aria-label={`${c.n}${c.state === 'kept' ? ', kept' : ''}`}>
              <span className="month-n">{c.n}</span>
              <span className="month-dot" />
            </span>
          ) : (
            <span key={`p${i}`} />
          ),
        )}
      </div>
      {note && <p className="milestone">{note}</p>}
    </section>
  );
}
