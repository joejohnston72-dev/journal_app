import type { Entry, JournalDB, Session } from '../db/schema';
import { newId } from '../lib/id';
import { localDay } from '../prompts/library';
import { isDividerLine } from '../lib/sessions';
import { stagesFor, type FirstPath, type Length, type Stage } from './plan';

/**
 * RIT-1: the session record. Saved when the session starts (brief → Timer
 * spec) and filled in as it goes. Only this session's own row is ever
 * updated; entries are written by the editor as always.
 */

export async function startMorning(db: JournalDB, opts: { promptId: string | null; length: Length; first?: FirstPath }, now = Date.now()): Promise<Session> {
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
    stage: stagesFor(opts.first)[0],
    firstPath: opts.first ?? 'journal',
    sitSeconds: 0,
    words: 0,
    feeling: null,
    intention: null,
    completedAt: null,
  };
  await db.sessions.add(row);
  return row;
}

type Progress = Partial<Pick<Session, 'entryId' | 'rating' | 'note' | 'sitSeconds' | 'guided' | 'words' | 'feeling' | 'intention' | 'completedAt' | 'paperMinutes' | 'checkIn' | 'practice' | 'breathId' | 'breathSeconds' | 'sitRating'>> & { stage?: Stage };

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

/** Yesterday's thread: one line you wrote yesterday, to pick up from. Never from the bin. */
export async function yesterdaysLine(db: JournalDB, now = new Date()): Promise<string | null> {
  const y = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
  let best: Entry | null = null;
  await db.entries.each((e) => {
    if (e.deletedAt || !e.body.trim() || localDay(new Date(e.originalDate)) !== y) return;
    if (!best || e.updatedAt > best.updatedAt) best = e;
  });
  const line = best ? excerpt((best as Entry).body) : '';
  return line || null;
}

/** Intention for the day: set at Close, shown on Today until the evening (no evening check-in). */
export const INTENTION_UNTIL_HOUR = 18;
export async function todaysIntention(db: JournalDB, now = new Date()): Promise<string | null> {
  if (now.getHours() >= INTENTION_UNTIL_HOUR) return null;
  const rows = await db.sessions.where('date').equals(localDay(now)).toArray();
  const set = rows.filter((r) => r.intention?.trim()).sort((a, b) => b.createdAt - a.createdAt);
  return set[0]?.intention?.trim() ?? null;
}

/**
 * Gentle return: after 3 or more days away, a lighter way back in. Never a
 * count of days missed, anywhere; this only answers yes or no.
 */
export const RETURN_AFTER_DAYS = 3;
export function isGentleReturn(days: Set<string>, today: string): boolean {
  if (days.has(today) || days.size === 0) return false;
  const [y, m, d] = today.split('-').map(Number);
  for (let i = 1; i <= RETURN_AFTER_DAYS; i++) if (days.has(localDay(new Date(y!, m! - 1, d! - i, 12)))) return false;
  return true;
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

/** "Long exhale · 10 min": the last sit that had a check-in, for Home's Meditate card. */
export async function lastPractice(db: JournalDB): Promise<string | null> {
  const rows = (await db.sessions.toArray()).filter((s) => s.practice && (s.sitSeconds ?? 0) > 0);
  if (!rows.length) return null;
  const last = rows.reduce((a, b) => (b.createdAt > a.createdAt ? b : a));
  const name = PRACTICE_NAMES[last.practice!] ?? null;
  if (!name) return null;
  const mins = Math.max(1, Math.round((last.sitSeconds ?? 0) / 60));
  return `${name} · ${mins} min`;
}

const PRACTICE_NAMES: Record<string, string> = {
  'long-exhale': 'Long exhale',
  'strong-inhale': 'Strong inhale',
  box: 'Box breathing',
  count: 'Count the out-breaths',
  'body-scan': 'Body scan',
};
