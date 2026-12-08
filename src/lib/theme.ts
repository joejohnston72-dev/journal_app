export type Theme = 'dark' | 'light' | 'system';
const KEY = 'journal.theme';

/** UX-4: the names shown in Settings. Harbour Dawn is the dark morning default; Linen is its light partner. */
export const THEME_NAMES: Record<Theme, string> = {
  dark: 'Harbour Dawn',
  light: 'Linen',
  system: 'Match iPhone',
};

export function getTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'light' || t === 'system' || t === 'dark') return t;
  } catch {
    /* ignore */
  }
  return 'dark';
}

export function applyTheme(t: Theme = getTheme()): void {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* ignore */
  }
}
