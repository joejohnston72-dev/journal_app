import { describe, expect, it } from 'vitest';
import { pillLayout } from '../src/insights/layout';

const words = ['Why does my life matter', 'Luke', 'Dating and the rest of it', 'Alcohol and cocaine', 'Gratitude', 'Peace and stillness', 'Worth through being', 'Strength and resilience', 'Love and care', 'Faith and God', 'Leila', 'Holly', 'Am I the problem', 'Comparison', 'Weekend spiral', 'Self-reliance', 'Twelve-step recovery', 'Attachment theory', 'Brooks’s happiness', 'Space for something new'];
const groups = ['theme', 'value', 'belief', 'goal', 'question', 'idea', 'pattern', 'framework', 'person'];
const sixty = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, group: groups[i % 9]!, weight: i % 5, label: words[i % words.length]! }));

describe('the grouped map stays readable (MAP-1)', () => {
  it('close up: no two labels touch, even with 25 long ones', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...sixty[i]!, group: 'theme' }));
    const { pills, height } = pillLayout(many, 360);
    expect(pills).toHaveLength(25);
    for (const p of pills) {
      expect(p.x - p.w / 2).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w / 2).toBeLessThanOrEqual(360);
      expect(p.y - p.h / 2).toBeGreaterThanOrEqual(0);
      expect(p.y + p.h / 2).toBeLessThanOrEqual(height);
    }
    for (let i = 0; i < pills.length; i++)
      for (let j = i + 1; j < pills.length; j++) {
        const a = pills[i]!;
        const b = pills[j]!;
        const apart = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
        expect(apart, `${a.id} vs ${b.id}`).toBe(true);
      }
    expect(pillLayout(many, 360)).toEqual(pillLayout(many, 360));
  });
});

describe('the grouped world map (MAP-1)', () => {
  it('lays every node out once, islands never overlap, same input same map', async () => {
    const { worldLayout } = await import('../src/insights/layout');
    const w = worldLayout(sixty, groups, 0.6);
    expect(w.islands.flatMap((i) => i.pills).map((p) => p.id).sort()).toEqual(sixty.map((n) => n.id).sort());
    for (const a of w.islands)
      for (const b of w.islands) if (a !== b) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    for (const i of w.islands) {
      expect(i.x + i.w).toBeLessThanOrEqual(w.width);
      expect(i.y + i.h).toBeLessThanOrEqual(w.height);
    }
    expect(worldLayout(sixty, groups, 0.6)).toEqual(w);
  });
});
