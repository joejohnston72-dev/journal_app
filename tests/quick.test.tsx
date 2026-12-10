import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CAPTURES, itemAt } from '../src/ui/quickMenu';
import { QuickAdd } from '../src/ui/QuickAdd';
import { isDividerLine } from '../src/lib/sessions';

describe('Quick thought menu (CAP-1, Showcase 1 screen 9)', () => {
  it('offers Thought and Link or quote for now', () => {
    expect(CAPTURES.map((c) => c.label)).toEqual(['Link or quote', 'Thought']);
  });

  it('sliding up picks the item under the finger, none until you move', () => {
    expect(itemAt(0, 56, 2)).toBeNull();
    expect(itemAt(40, 56, 2)).toBe(0);
    expect(itemAt(100, 56, 2)).toBe(1);
    expect(itemAt(400, 56, 2)).toBeNull();
  });

  it('the + is a real button that says it opens a menu', () => {
    const html = renderToStaticMarkup(<QuickAdd onPick={() => {}} />);
    expect(html).toContain('aria-label="Quick thought"');
    expect(html).toContain('aria-haspopup="menu"');
  });

  it('a Link or quote session label fits the page divider', () => {
    expect(isDividerLine('—— Link or quote · 12:45 pm ——')).toBe(true);
  });
});

describe('the + menu on iPhone (CAP-1)', () => {
  it('holding + never starts a text selection, and the menu is a line with a dot per choice', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
    expect(css).toMatch(/html\[data-holding\][\s\S]*?-webkit-user-select:\s*none;[\s\S]*?-webkit-touch-callout:\s*none;/);
    expect(css).toMatch(/\.quick-add\s*\{[^}]*touch-action:\s*none;/);
    expect(css).toMatch(/\.quick-menu::before\s*\{[^}]*background:[^;]*var\(--accent\)/);
    expect(css).toMatch(/\.quick-item\s*\{[^}]*height:\s*56px;/);
  });
});

describe('quick notes stay apart from the prompt answer (CAP-1, owner 10 Dec 2026)', () => {
  it('today has a prompt page and a separate Quick notes page; neither finds the other', async () => {
    const { createEntry, findTodaysEntry, findTodaysNotes } = await import('../src/db/entries');
    const { freshDb } = await import('./helpers');
    const db = freshDb();
    const today = new Date(2026, 11, 10, 9);
    const at = new Date(2026, 11, 10, 7).toISOString();
    const answer = await createEntry(db, { body: 'my answer', originalDate: at, promptId: 'p1' });
    expect(await findTodaysNotes(db, today)).toBeUndefined();
    const notes = await createEntry(db, { body: 'a quick note', originalDate: at, kind: 'quick' });
    expect((await findTodaysEntry(db, today))?.id).toBe(answer.id);
    expect((await findTodaysNotes(db, today))?.id).toBe(notes.id);
    expect((await db.entries.get(answer.id))?.body).toBe('my answer');
  });

  it('a Quick notes page is called that in the Journal, and says so on the page', async () => {
    const { displayTitle } = await import('../src/db/entries');
    expect(displayTitle({ title: '', body: 'buy milk', kind: 'quick' })).toBe('Quick notes');
    expect(displayTitle({ title: '', body: 'my answer', kind: 'text' })).toBe('my answer');
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/ui/EntryEditor.tsx', import.meta.url), 'utf8');
    expect(src).toContain('{QUICK_NOTES_TITLE} · kept apart from today’s prompt');
    expect(src).toContain("kind: quick ? 'quick' : undefined");
  });
});
