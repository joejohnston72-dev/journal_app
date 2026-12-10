import { cleanPromptText } from '../prompts/clean';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Prompt } from '../db/schema';
import { fallbackPrompt, localDay } from '../prompts/library';
import { movePrompt, promptsInRange } from '../prompts/schedule';
import { canMove, monthDays, moveBlockedReason } from '../progress/calendar';
import { writtenDays } from '../progress/streaks';

/**
 * PROG-2 + PRM-5: month view of the days you wrote and the prompt planned for
 * each day. One prompt per day. Move a prompt by dragging it onto another day,
 * or with "Move" then a tap (works on every phone). Moving onto a day that
 * already has a prompt swaps the two. Past and already-shown days stay put.
 */

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface Props {
  onOpen: (entryId: string) => void;
  onWriteToday: () => void;
}

export function Calendar({ onOpen, onWriteToday }: Props) {
  const today = localDay();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selected, setSelected] = useState(today);
  const [moving, setMoving] = useState<Prompt | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const cells = monthDays(cursor.y, cursor.m);
  const from = cells.find(Boolean)!;
  const to = [...cells].reverse().find(Boolean)!;

  const data = useLiveQuery(async () => {
    const [prompts, written, entries] = await Promise.all([
      promptsInRange(db, from, to),
      writtenDays(db),
      db.entries.filter((e) => !e.deletedAt).toArray(),
    ]);
    const entryByDay = new Map<string, string>();
    for (const e of entries) entryByDay.set(localDay(new Date(e.originalDate)), e.id);
    return { prompts, written, entryByDay };
  }, [from, to]);

  const move = async (p: Prompt, day: string) => {
    setMoving(null);
    setDragging(null);
    const blocked = moveBlockedReason(p, day, data?.prompts.get(day), today);
    if (blocked) return setMessage(blocked);
    try {
      await movePrompt(db, p.id, day);
      setSelected(day);
      setMessage(null);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'That prompt could not be moved.');
    }
  };

  const tapDay = (day: string) => {
    if (moving) void move(moving, day);
    else setSelected(day);
  };

  const shiftMonth = (n: number) => {
    const d = new Date(cursor.y, cursor.m + n, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
  };

  const title = new Date(cursor.y, cursor.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const sel = data?.prompts.get(selected);
  const selEntry = data?.entryByDay.get(selected);

  return (
    <section aria-label="Calendar">
      <div className="cal-head">
        <button className="btn btn-quiet" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
          ‹
        </button>
        <p className="cal-title">{title}</p>
        <button className="btn btn-quiet" aria-label="Next month" onClick={() => shiftMonth(1)}>
          ›
        </button>
      </div>

      {moving && (
        <div className="notice small row">
          <span>Tap a day for this prompt. If that day has one, they swap.</span>
          <button className="btn btn-quiet small" onClick={() => setMoving(null)}>
            Cancel
          </button>
        </div>
      )}

      <div className="cal-grid" role="grid">
        {WEEKDAYS.map((w, i) => (
          <span key={i} className="cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {cells.map((day, i) => {
          if (!day) return <span key={`x${i}`} />;
          const p = data?.prompts.get(day);
          const movable = canMove(p, today);
          const written = data?.written.has(day);
          const label = `${new Date(day + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${written ? ', written' : ''}${p ? `, prompt: ${cleanPromptText(p.text)}` : ''}`;
          return (
            <button
              key={day}
              className="cal-day"
              aria-label={label}
              aria-pressed={day === selected}
              data-today={day === today || undefined}
              data-past={day < today || undefined}
              data-target={(moving || dragging) && day >= today ? true : undefined}
              draggable={movable}
              onDragStart={(e) => {
                if (!movable) return;
                e.dataTransfer.setData('text/plain', p.id);
                e.dataTransfer.effectAllowed = 'move';
                setDragging(p.id);
              }}
              onDragEnd={() => setDragging(null)}
              onDragOver={(e) => {
                if (dragging && day >= today) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData('text/plain');
                const dragged = id ? [...(data?.prompts.values() ?? [])].find((x) => x.id === id) : undefined;
                if (dragged) void move(dragged, day);
              }}
              onClick={() => tapDay(day)}
            >
              <span className="cal-num">{Number(day.slice(8))}</span>
              <span className="cal-marks" aria-hidden="true">
                {written && <span className="cal-written" />}
                {p && <span className="cal-prompt" data-done={p.status !== 'queued' || undefined} />}
              </span>
            </button>
          );
        })}
      </div>

      {message && <p className="muted small">{message}</p>}

      <div className="card cal-detail">
        <p className="eyebrow">
          {new Date(selected + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          {sel && ` · ${sel.status === 'queued' ? 'planned' : sel.status === 'answered' ? 'answered' : 'shown'}`}
        </p>
        <p className="prompt-text">{sel ? cleanPromptText(sel.text) : selected === today ? fallbackPrompt() : selected < today ? 'No prompt this day.' : 'No prompt planned yet.'}</p>
        <div className="row">
          {canMove(sel, today) && (
            <button className="btn small" onClick={() => setMoving(sel)}>
              Move to another day
            </button>
          )}
          {selected === today ? (
            <button className="btn btn-quiet small" onClick={onWriteToday}>
              {selEntry ? 'Continue today' : 'Write today'}
            </button>
          ) : (
            selEntry && (
              <button className="btn btn-quiet small" onClick={() => onOpen(selEntry)}>
                Read this day
              </button>
            )
          )}
        </div>
      </div>
    </section>
  );
}
