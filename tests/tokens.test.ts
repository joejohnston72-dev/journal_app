import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * UX-4: the Daybook themes (Harbour Dawn, Linen) stay readable half-awake.
 * Reads the real tokens.css so a colour edit that breaks contrast fails here.
 */
const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  expect(start, `${selector} block`).toBeGreaterThan(-1);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const themes = {
  'Harbour Dawn': block(":root[data-theme='dark']"),
  Linen: block(":root[data-theme='light']"),
};

describe('theme contrast (WCAG)', () => {
  for (const [name, t] of Object.entries(themes)) {
    it(`${name}: writing text is 7:1 on every background`, () => {
      for (const bg of ['bg', 'deep', 'surface']) expect(contrast(t.text!, t[bg]!)).toBeGreaterThanOrEqual(7);
    });
    it(`${name}: quiet text and accents are 4.5:1`, () => {
      for (const fg of ['text-soft', 'muted', 'accent', 'warn']) {
        for (const bg of ['bg', 'surface']) expect(contrast(t[fg]!, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(t['accent-ink']!, t.accent!), 'button text').toBeGreaterThanOrEqual(4.5);
    });
  }

  it('every session colour reads as text and carries button text, in both themes (UX-2)', () => {
    for (const t of Object.values(themes)) {
      expect(t['tone-dawn']).toBe(t.accent);
      for (const tone of ['tone-breathe', 'tone-sit', 'tone-write', 'tone-reflect']) {
        for (const bg of ['bg', 'deep', 'surface']) expect(contrast(t[tone]!, t[bg]!), `${tone} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['accent-ink']!, t[tone]!), `button on ${tone}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('"Match iPhone" in light mode uses exactly the Linen colours', () => {
    expect(block(":root[data-theme='system']")).toEqual(themes.Linen);
  });
});
