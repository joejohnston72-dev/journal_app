import type { Entry, JournalDB, Session } from '../db/schema';
import { newId } from '../lib/id';
import { localDay } from '../prompts/library';
import { isDividerLine } from '../lib/sessions';
import type { Length, Stage } from './plan';

/**
 * RIT-1: the session record. Saved when the session starts (brief → Timer
 * spec) and filled in as it goes. Only this session's own row is ever
 * updated; entries are written by the editor as always.
 */

export async function startMorning(db: JournalDB, opts: { promptId: string | null; length: Length }, now = Date.now()): Promise<Session> {
  const row: Session = {
    id: newId(),
    date: localDay(new Date(now)),
    createdAt: now,
    promptId: opts.promptId,
    entryId: null,
    rating: null,
    note: null,
    kind: 'morning',
    lengthMin: opts.length,
    stage: 'prompt',
    sitSeconds: 0,
    words: 0,
    feeling: null,
    intention: null,
    completedAt: null,
  };
  await db.sessions.add(row);
  return row;
}

type Progress = Partial<Pick<Session, 'entryId' | 'rating' | 'note' | 'sitSeconds' | 'guided' | 'words' | 'feeling' | 'intention' | 'completedAt'>> & { stage?: Stage };

export async function updateMorning(db: JournalDB, id: string, patch: Progress): Promise<void> {
  await db.sessions.update(id, patch);
}

/** Prompt stage: what you set out to do yesterday, if you set an intention. */
export async function yesterdaysIntention(db: JournalDB, now = new Date()): Promise<string | null> {
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
  const rows = await db.sessions.where('date').equals(localDay(y)).toArray();
  const withIntention = rows.filter((r) => r.intention?.trim()).sort((a, b) => b.createdAt - a.createdAt);
  return withIntention[0]?.intention?.trim() ?? null;
}

export interface OnThisDay {
  entryId: string;
  yearsAgo: number;
  excerpt: string;
}

/** Prompt stage: a line from this date in an earlier year. Never from the bin. */
export async function onThisDay(db: JournalDB, now = new Date()): Promise<OnThisDay | null> {
  const md = localDay(now).slice(5);
  const year = now.getFullYear();
  let best: Entry | null = null;
  await db.entries.each((e) => {
    if (e.deletedAt || !e.body.trim()) return;
    const d = new Date(e.originalDate);
    if (d.getFullYear() >= year || localDay(d).slice(5) !== md) return;
    if (!best || d > new Date(best.originalDate)) best = e;
  });
  if (!best) return null;
  const e = best as Entry;
  return { entryId: e.id, yearsAgo: year - new Date(e.originalDate).getFullYear(), excerpt: excerpt(e.body) };
}

/** The first sentence, or the first 140 characters, without session dividers. */
export function excerpt(body: string, max = 140): string {
  const text = body
    .split('\n')
    .filter((l) => l.trim() && !isDividerLine(l))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = text.match(/^.+?[.!?](?=\s|$)/)?.[0] ?? text;
  return sentence.length <= max ? sentence : `${sentence.slice(0, max - 1).trimEnd()}…`;
}

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}
