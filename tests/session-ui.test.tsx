import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { StageBar } from '../src/ui/session/StageBar';
import { PromptStage } from '../src/ui/session/PromptStage';
import { CloseStage, FEELINGS } from '../src/ui/session/CloseStage';
import { breathPhase } from '../src/session/breath';
import { guidedShortcut, mindfulShortcut } from '../src/session/shortcuts';
import { LIGHTER_PROMPTS, lighterPrompt } from '../src/prompts/starter';

const noop = () => {};

describe('Session mode screens (RIT-1, RIT-2)', () => {
  it('stage bar: six segments, the current one part-filled, and a way out', () => {
    const html = renderToStaticMarkup(<StageBar stage="write" progress={0.5} onLeave={noop} onSkip={noop} />);
    expect(html.match(/class="stage-seg"/g)).toHaveLength(6);
    expect(html).toContain('scaleX(1)');
    expect(html).toContain('scaleX(0.5)');
    expect(html).toContain('aria-valuetext="Write"');
    expect(html).toContain('aria-label="Leave session"');
    expect(html).toContain('>Skip</button>');
  });

  it('prompt: Write is the one primary action, with Not today, Swap and Lighter', () => {
    const html = renderToStaticMarkup(<PromptStage prompt={{ id: 'p', text: 'What would make this week feel well spent?', why: 'from your Thursday page' }} onWrite={noop} onNotToday={noop} onSwap={noop} onLighter={noop} />);
    expect(html.match(/btn-primary/g)).toHaveLength(1);
    for (const l of ['Write', 'Not today', 'Swap', 'Lighter']) expect(html).toContain(`>${l}</button>`);
    expect(html).toContain('— from your Thursday page');
  });

  it('close: words and minutes, how you feel, one intention, hold to close', () => {
    const html = renderToStaticMarkup(<CloseStage words={312} sitMinutes={15} onClose={noop} />);
    expect(html).toContain('312 words · 15 min sat');
    for (const f of FEELINGS) expect(html).toContain(`>${f}</button>`);
    expect(html).toContain('Today I’ll…');
    expect(html).toContain('>Hold to close</button>');
  });

  it('close never scolds when nothing was written or sat', () => {
    const html = renderToStaticMarkup(<CloseStage words={0} sitMinutes={0} onClose={noop} />);
    expect(html).not.toMatch(/0 words|0 min/);
  });

  it('breath pacer: 4 seconds in, 6 out', () => {
    expect(breathPhase(0).phase).toBe('in');
    expect(breathPhase(3999).phase).toBe('in');
    expect(breathPhase(4000).phase).toBe('out');
    expect(breathPhase(10_000).phase).toBe('in');
  });

  it('Lighter gives a different gentle prompt each time', () => {
    const d = new Date(2026, 11, 8);
    expect(LIGHTER_PROMPTS).toContain(lighterPrompt(d));
    expect(lighterPrompt(d, 1)).not.toBe(lighterPrompt(d, 0));
  });

  it('hands off to Shortcuts for Medito and Mindful Minutes', () => {
    expect(guidedShortcut()).toBe('shortcuts://run-shortcut?name=Daybook%20Medito');
    expect(mindfulShortcut(15)).toBe('shortcuts://run-shortcut?name=Daybook%20Mindful%20Minutes&input=text&text=15');
    expect(mindfulShortcut(0)).toMatch(/text=1$/);
  });
});
