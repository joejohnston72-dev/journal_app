import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { keyboardInset, scrollDelta } from '../src/lib/caret';

describe('typing on iPhone (CAP-1, UX-3)', () => {
  it('measures the keyboard from the visible part of the screen', () => {
    expect(keyboardInset(844, 844, 0)).toBe(0);
    expect(keyboardInset(844, 508, 0)).toBe(336);
    expect(keyboardInset(844, 508, 20)).toBe(316);
    expect(keyboardInset(844, 900, 0)).toBe(0);
  });

  it('scrolls only when the caret line would be hidden', () => {
    // visible area 0–500, 110 px kept clear for the Done button
    expect(scrollDelta(100, 130, 0, 500, 110)).toBe(0);
    expect(scrollDelta(400, 430, 0, 500, 110)).toBe(40);
    expect(scrollDelta(-50, -20, 0, 500, 110)).toBe(-50);
  });

  it('the writing page follows the keyboard and has no red spell-check lines', () => {
    const editor = readFileSync(new URL('../src/ui/EntryEditor.tsx', import.meta.url), 'utf8');
    expect(editor).toContain('spellCheck={false}');
    expect(editor).toContain('watchKeyboard()');
    expect(editor).toContain('keepCaretVisible(el)');
    const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
    expect(css).toContain('bottom: var(--kb, 0px);');
  });
});
