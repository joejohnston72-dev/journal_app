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
