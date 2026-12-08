/**
 * RIT-2: Apple Shortcuts the app hands off to (a web app can't reach Health
 * or other apps directly). The owner makes these two Shortcuts once; the
 * how-to page describes them (docs/how-to-use.md).
 */
export const SHORTCUTS = {
  guided: 'Daybook Medito',
  mindful: 'Daybook Mindful Minutes',
} as const;

export function runShortcut(name: string, text?: string): string {
  const q = new URLSearchParams({ name });
  if (text !== undefined) {
    q.set('input', 'text');
    q.set('text', text);
  }
  return `shortcuts://run-shortcut?${q.toString().replace(/\+/g, '%20')}`;
}

export const guidedShortcut = () => runShortcut(SHORTCUTS.guided);
/** Passes the minutes sat, for the Shortcut to log as Mindful Minutes. */
export const mindfulShortcut = (minutes: number) => runShortcut(SHORTCUTS.mindful, String(Math.max(1, minutes)));
