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

describe('what connects to what (MAP-1, MAP-5)', () => {
  it('links count most, then shared insights, then shared entries; keeps the strongest few', async () => {
    const { relations } = await import('../src/insights/related');
    const ev = (entryId: string) => ({ entryId, quote: 'q', date: '2026-12-01', runId: null });
    const nodes = [
      { id: 'a', links: ['b'], evidence: [ev('e1')] },
      { id: 'b', links: ['a'], evidence: [] },
      { id: 'c', links: [], evidence: [ev('e1'), ev('e2')] },
      { id: 'd', links: [], evidence: [ev('e2')] },
    ];
    const r = relations(nodes, [{ nodeIds: ['a', 'd'], status: 'new' }, { nodeIds: ['b', 'c'], status: 'dismissed' }]);
    expect(r).toEqual([
      ['a', 'b', 3],
      ['a', 'd', 2],
      ['a', 'c', 1],
      ['c', 'd', 1],
    ]);
    expect(relations(nodes, [], 1).length).toBeLessThan(4);
  });

  it('related bubbles end up closer than unrelated ones', () => {
    const plain = bubbleLayout(sixty, groups);
    const tied = bubbleLayout(sixty, groups, [['n0', 'n40', 6]]);
    const dist = (m: typeof plain) => {
      const a = m.bubbles.find((b) => b.id === 'n0')!;
      const b = m.bubbles.find((b) => b.id === 'n40')!;
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    expect(dist(tied)).toBeLessThan(dist(plain));
  });
});
