import { describe, expect, it } from 'vitest';
import { bubbleLabel, bubbleLayout, bubbleRadius } from '../src/insights/layout';

const words = ['Why does my life matter', 'Luke', 'Dating and the rest of it', 'Alcohol and cocaine', 'Gratitude', 'Peace and stillness', 'Worth through being', 'Strength and resilience', 'Love and care', 'Faith and God', 'Leila', 'Holly', 'Am I the problem', 'Comparison', 'Weekend spiral', 'Self-reliance', 'Twelve-step recovery', 'Attachment theory', 'Brooks’s happiness', 'Space for something new'];
const groups = ['theme', 'value', 'belief', 'goal', 'question', 'idea', 'pattern', 'framework', 'person'];
const sixty = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, group: groups[i % 9]!, weight: (i * 7) % 12, label: words[i % words.length]! }));

describe('the bubble map (MAP-1)', () => {
  it('bigger bubbles for things that come up more', () => {
    expect(bubbleRadius(0)).toBeLessThan(bubbleRadius(1));
    expect(bubbleRadius(1)).toBeLessThan(bubbleRadius(9));
  });

  it('no two bubbles touch at 60+ things, all inside the map, same input same map', () => {
    const m = bubbleLayout(sixty, groups);
    expect(m.bubbles.map((b) => b.id).sort()).toEqual(sixty.map((n) => n.id).sort());
    for (const b of m.bubbles) {
      expect(b.x - b.r).toBeGreaterThanOrEqual(0);
      expect(b.y - b.r).toBeGreaterThanOrEqual(0);
      expect(b.x + b.r).toBeLessThanOrEqual(m.width);
      expect(b.y + b.r).toBeLessThanOrEqual(m.height);
    }
    for (let i = 0; i < m.bubbles.length; i++)
      for (let j = i + 1; j < m.bubbles.length; j++) {
        const a = m.bubbles[i]!;
        const b = m.bubbles[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(a.r + b.r);
      }
    expect(bubbleLayout(sixty, groups)).toEqual(m);
  });

  it('labels wrap to at most three lines that fit the bubble', () => {
    const l = bubbleLabel('Leaving social events early because they drain me', 30);
    expect(l.lines.length).toBeLessThanOrEqual(3);
    for (const line of l.lines) expect(line.length * l.size * 0.56).toBeLessThanOrEqual(30 * 1.75);
    expect(bubbleLabel('Luke', 44).lines).toEqual(['Luke']);
  });
});
