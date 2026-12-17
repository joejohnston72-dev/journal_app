/** Words for the time of day, so copy matches when Joe actually opens the app (owner, 13 Dec 2026). */
export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export function partOfDay(d = new Date()): PartOfDay {
  const h = d.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

/** "A question for this morning," / "…this afternoon," / "…this evening," / "A question for tonight,". */
export function questionSalutation(d = new Date()): string {
  const p = partOfDay(d);
  return p === 'night' ? 'A question for tonight,' : `A question for this ${p},`;
}

/** Home's greeting (owner, 17 Dec 2026): follows the clock like everything else. */
export function greeting(d = new Date()): string {
  const p = partOfDay(d);
  return p === 'night' ? 'Still up?' : `Good ${p}.`;
}
