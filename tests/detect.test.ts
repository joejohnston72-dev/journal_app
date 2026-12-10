import { describe, expect, it } from 'vitest';
import { detectFile } from '../src/imports/detect';

describe('one Load a file (IMP-1, LOOP-1, DATA-6)', () => {
  it('tells every kind of file apart', () => {
    expect(detectFile('{"format":"daybook-history","part":1,"parts":1,"entries":[]}')).toBe('history');
    expect(detectFile('Here you go:\n```json\n{"format":"daybook-history","entries":[]}\n```')).toBe('history');
    expect(detectFile('{"format":"journal-app-snapshot","version":3,"entries":[],"revisions":[]}')).toBe('backup');
    expect(detectFile('```json\n{"map":[],"insights":[],"prompts":[]}\n```')).toBe('reply');
    expect(detectFile('{"prompts":["What matters today?"]}')).toBe('prompts');
    expect(detectFile('["One","Two"]')).toBe('prompts');
    expect(detectFile('What matters today?\nWho do you miss?')).toBe('prompts');
    expect(detectFile('{"hello":1}')).toBe('unknown');
    expect(detectFile('')).toBe('unknown');
  });
});
