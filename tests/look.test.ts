import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_NAMES } from '../src/lib/theme';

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
});
