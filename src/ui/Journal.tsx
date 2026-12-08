import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Entry } from '../db/schema';
import { displayTitle } from '../db/entries';
import { excerpt, onThisDay } from '../session/record';
import { Calendar } from './Calendar';
import { Progress } from './Progress';

interface Props {
  onOpen: (entryId: string) => void;
  onWriteToday: () => void;
}

type View = 'pages' | 'progress' | 'calendar';
const VIEWS: { id: View; label: string }[] = [
  { id: 'pages', label: 'Pages' },
  { id: 'progress', label: 'Progress' },
  { id: 'calendar', label: 'Calendar' },
];

/** PROG-1 to PROG-4: Pages and Progress share the Journal tab; Calendar plans prompts by date. */
export function Journal({ onOpen, onWriteToday }: Props) {
  const [view, setView] = useState<View>(() => {
    try {
      const v = localStorage.getItem('journalView');
      return v === 'progress' || v === 'calendar' ? v : 'pages';
    } catch {
      return 'pages';
    }
  });
  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem('journalView', v);
    } catch {
      /* per-device convenience only */
    }
  };

  return (
    <main className="screen">
      <div className="segmented segmented-full" role="tablist" aria-label="Journal view">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} onClick={() => pick(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
      {view === 'pages' && <Pages onOpen={onOpen} />}
      {view === 'progress' && <Progress />}
      {view === 'calendar' && <Calendar onOpen={onOpen} onWriteToday={onWriteToday} />}
    </main>
  );
}

/** Showcase 2's index (Margins): dates in the margin, a line of each page, On this day at the foot. */
function Pages({ onOpen }: { onOpen: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [showBin, setShowBin] = useState(false);
  const all = useLiveQuery(() => db.entries.orderBy('originalDate').reverse().toArray(), []);
  const otd = useLiveQuery(() => onThisDay(db), []);
  if (!all) return null;
  const q = query.trim().toLowerCase();
  const match = (e: Entry) => !q || e.body.toLowerCase().includes(q) || e.title.toLowerCase().includes(q);
  const live = all.filter((e) => !e.deletedAt && match(e));
  const binned = all.filter((e) => e.deletedAt);

  return (
    <>
      <label className="search">
        <span className="visually-hidden">Search your pages</span>
        <input type="search" placeholder="Search your pages" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {all.length === 0 && <p className="muted">Nothing here yet. Your pages will gather here, newest first.</p>}
      {all.length > 0 && live.length === 0 && q && <p className="muted">No pages mention “{query.trim()}”.</p>}
      <IndexList entries={live} onOpen={onOpen} />
      {otd && !q && (
        <div className="index-row index-foot">
          <span className="index-date">{marginDate(new Date().toISOString())}</span>
          <button className="index-body" onClick={() => onOpen(otd.entryId)}>
            <span className="eyebrow-caps">On this day, {otd.yearsAgo === 1 ? 'last year' : `${otd.yearsAgo} years ago`}</span>
            <span className="index-quote">“{otd.excerpt}”</span>
          </button>
        </div>
      )}
      {binned.length > 0 && (
        <>
          <button className="btn btn-quiet small bin-toggle" onClick={() => setShowBin(!showBin)}>
            {showBin ? 'Hide bin' : `Bin (${binned.length})`}
          </button>
          {showBin && <IndexList entries={binned} onOpen={onOpen} />}
        </>
      )}
    </>
  );
}

export function marginDate(iso: string): string {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

/** The page's first line after its title, for the index. */
export function indexLine(e: Pick<Entry, 'title' | 'body'>): string {
  const title = displayTitle(e);
  const rest = e.body.trim().startsWith(title) ? e.body.trim().slice(title.length) : e.body;
  return excerpt(rest, 90);
}

export function IndexList({ entries, onOpen }: { entries: Entry[]; onOpen: (id: string) => void }) {
  if (!entries.length) return null;
  return (
    <ul className="index">
      {entries.map((e) => {
        const line = indexLine(e);
        return (
          <li key={e.id} className="index-row">
            <span className="index-date">{marginDate(e.originalDate)}</span>
            <button className="index-body" onClick={() => onOpen(e.id)}>
              <span className="index-title">{displayTitle(e)}</span>
              {line && <span className="index-line">{line}</span>}
              {e.conflict ? <span className="marker">two versions kept</span> : e.dirty ? <span className="marker">not backed up yet</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
