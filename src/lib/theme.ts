export type Theme = 'dark' | 'light' | 'system';

/** Written only when the user picks a theme in Settings. */
const KEY = 'daybook.theme';
/** Before Daybook the app saved its default on every launch, so only a saved 'light' was a real choice. */
const OLD_KEY = 'journal.theme';

/** UX-4: the names shown in Settings. Harbour Dawn is the dark theme; Linen is its light partner. */
export const THEME_NAMES: Record<Theme, string> = {
  system: 'Match iPhone',
  dark: 'Harbour Dawn',
  light: 'Linen',
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function store(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Default (owner's decision, 8 Dec 2026): follow the iPhone's light/dark setting. */
export function getTheme(s: Store | undefined = store()): Theme {
  try {
    const t = s?.getItem(KEY);
    if (t === 'light' || t === 'system' || t === 'dark') return t;
    if (s?.getItem(OLD_KEY) === 'light') return 'light';
  } catch {
    /* ignore */
  }
  return 'system';
}

export function applyTheme(t: Theme = getTheme()): void {
  document.documentElement.dataset.theme = t;
}

/** Settings: show the theme now and remember the choice. */
export function chooseTheme(t: Theme, s: Store | undefined = store()): void {
  applyTheme(t);
  try {
    s?.setItem(KEY, t);
  } catch {
    /* ignore */
  }
}
