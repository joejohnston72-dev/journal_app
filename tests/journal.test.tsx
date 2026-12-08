import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IndexList, indexLine } from '../src/ui/Journal';
import type { Entry } from '../src/db/schema';

const entry = (o: Partial<Entry>): Entry =>
  ({ id: 'e1', createdAt: 0, updatedAt: 0, originalDate: '2026-12-07T08:00:00.000Z', title: '', titleSource: 'auto', body: '', kind: 'text', source: null, isPrivate: false, promptId: null, sessionId: null, deletedAt: null, headRevisionId: null, baseRevisionId: null, dirty: 0, conflict: null, ...o }) as Entry;

describe('Journal index (PROG-1, Showcase 2)', () => {
  it('a row: date in the margin, the title, then the next line', () => {
    const e = entry({ body: 'Fewer things, done properly\nOne long walk, the proposal, dinner with no phone.' });
    const html = renderToStaticMarkup(<IndexList entries={[e]} onOpen={() => {}} />);
    expect(html).toContain('class="index-date"');
    expect(html).toContain('<span class="index-title">Fewer things, done properly</span>');
    expect(html).toContain('One long walk, the proposal, dinner with no phone.');
  });

  it('shows "not backed up yet" until the server has it', () => {
    expect(renderToStaticMarkup(<IndexList entries={[entry({ body: 'x', dirty: 1 })]} onOpen={() => {}} />)).toContain('not backed up yet');
    expect(renderToStaticMarkup(<IndexList entries={[entry({ body: 'x', dirty: 0 })]} onOpen={() => {}} />)).not.toContain('not backed up');
  });

  it('the index line skips the title and keeps it short', () => {
    expect(indexLine({ title: '', body: 'Title line\n' + 'word '.repeat(60) })).toHaveLength(90);
  });
});
