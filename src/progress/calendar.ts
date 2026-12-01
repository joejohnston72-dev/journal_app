import type { Prompt } from '../db/schema';
import { addDays } from '../prompts/schedule';

/** Month grid, Monday first. null = padding cell outside the month. */
export function monthDays(year: number, month: number): (string | null)[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let i = 0; i < count; i++) cells.push(addDays(start, i));
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** A prompt can be moved when it has not been shown yet and its day is today or later. */
export const canMove = (p: Prompt | undefined, today: string): p is Prompt =>
  !!p && p.status === 'queued' && !!p.scheduledFor && p.scheduledFor >= today;

/**
 * Why a prompt cannot go to `day`, or null if it can. Past days and days whose
 * prompt has been shown keep what they had, so history never changes.
 */
export function moveBlockedReason(p: Prompt, day: string, there: Prompt | undefined, today: string): string | null {
  if (!canMove(p, today)) return 'Only prompts that have not been shown yet can be moved.';
  if (day < today) return 'Past days keep the prompt they had.';
  if (there && there.status !== 'queued') return 'That day’s prompt has already been shown, so it stays.';
  return null;
}
