import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getTheme, THEME_NAMES } from '../src/lib/theme';

/** UX-4: the Daybook look. Reads the real stylesheet so a later edit can't quietly undo a pick. */
const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');

function rule(selector: string): string {
  const start = css.indexOf(`\n${selector} {`);
  expect(start, `${selector} rule`).toBeGreaterThan(-1);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
}

describe('Daybook look (UX-4)', () => {
  it('buttons are soft blocks, not pills', () => {
    expect(rule('.btn')).toMatch(/border-radius:\s*var\(--radius-btn\)/);
    expect(rule('.segmented')).toMatch(/border-radius:\s*var\(--radius-btn\)/);
  });

  it('Settings shows the theme names', () => {
    expect(THEME_NAMES).toEqual({ dark: 'Harbour Dawn', light: 'Linen', system: 'Match iPhone' });
  });

  it('follows the iPhone light/dark setting unless a theme was picked', () => {
    const mem = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null, setItem: (k: string, v: string) => void (o[k] = v) });
    expect(getTheme(mem({}))).toBe('system');
    // The old app saved 'dark' on every launch, so that wasn't a choice.
    expect(getTheme(mem({ 'journal.theme': 'dark' }))).toBe('system');
    expect(getTheme(mem({ 'journal.theme': 'light' }))).toBe('light');
    expect(getTheme(mem({ 'daybook.theme': 'dark' }))).toBe('dark');
  });
});

describe('floating pill tab bar (UX-4)', async () => {
  const { TABS } = await import('../src/App');
  it('has Today, Journal and Map; Settings sits behind a button on Today', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Today', 'Journal', 'Map']);
  });
  it('is a floating pill with a + Quick thought beside it', () => {
    expect(rule('.dock')).toMatch(/position:\s*fixed/);
    expect(rule('.tabbar')).toMatch(/border-radius:\s*999px/);
    expect(css).toMatch(/\n\.quick-add \{/);
  });
  it('stays put: the page never scrolls, each screen scrolls inside it (UX-3)', () => {
    expect(rule('html,\nbody')).toMatch(/overflow:\s*hidden/);
    expect(rule('.app')).toMatch(/\n\s*height:\s*100dvh/);
    expect(rule('.screen')).toMatch(/overflow:\s*hidden auto/);
    expect(rule('.screen')).toMatch(/min-height:\s*0/);
  });
});
