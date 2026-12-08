import { describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterLoad, CLAUDE_URL, firstStep, plural, Refresh } from '../src/ui/Refresh';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('Refresh with Claude, step by step (LOOP-1, PRM-1)', () => {
  it('starts at saving a file, or picks up at the reply if a file already went to Claude', () => {
    expect(firstStep(false)).toBe('save');
    expect(firstStep(true)).toBe('load');
  });

  it('asks for a look at map suggestions only when there are some', () => {
    expect(afterLoad({ proposals: 0 })).toBe('done');
    expect(afterLoad({ proposals: 2 })).toBe('review');
    expect(plural(1, 'new prompt')).toBe('1 new prompt');
    expect(plural(7, 'new prompt')).toBe('7 new prompts');
  });

  it('shows one step at a time with where you are', () => {
    const save = text(renderToStaticMarkup(<Refresh onClose={() => {}} start="save" />));
    expect(save).toContain('Step 1 of 4');
    expect(save).toContain('Save the file');
    expect(save).not.toContain('Open Claude');

    const send = renderToStaticMarkup(<Refresh onClose={() => {}} start="send" />);
    expect(text(send)).toContain('Step 2 of 4');
    expect(send).toContain(`href="${CLAUDE_URL}"`);
    expect(text(send)).toContain('Claude has replied');

    const load = text(renderToStaticMarkup(<Refresh onClose={() => {}} start="load" />));
    expect(load).toContain('Step 3 of 4');
    expect(load).toContain('Load the reply file');
  });
});
