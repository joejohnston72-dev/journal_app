import { describe, expect, it } from 'vitest';
import { dotRadius, networkLayout, placeLabels, type Relation } from '../src/insights/layout';
import { relations } from '../src/insights/related';

const groups = ['theme', 'value', 'belief', 'goal', 'question', 'idea', 'pattern', 'framework', 'person'];
const make = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, group: groups[i % 9]!, weight: (i * 7) % 12 }));
// Related in small neighbourhoods, plus a few bridges, like a real map.
const rel = (n: number): Relation[] =>
  Array.from({ length: n }, (_, i): Relation[] => [
    [`n${i}`, `n${(i + 1) % n}`, 2],
    [`n${i}`, `n${(i + 5) % n}`, 1],
  ]).flat();

describe('the node network (MAP-1, MAP-5)', () => {
  it('bigger dots for things that come up more', () => {
    expect(dotRadius(0)).toBeLessThan(dotRadius(1));
    expect(dotRadius(1)).toBeLessThan(dotRadius(9));
  });

  it('no two dots touch at 60 things, all inside the map, same input same map', () => {
    const m = networkLayout(make(60), rel(60), groups);
    expect(m.dots).toHaveLength(60);
    for (const d of m.dots) {
      expect(d.x - d.r).toBeGreaterThanOrEqual(0);
      expect(d.y - d.r).toBeGreaterThanOrEqual(0);
      expect(d.x + d.r).toBeLessThanOrEqual(m.width);
      expect(d.y + d.r).toBeLessThanOrEqual(m.height);
    }
    for (let i = 0; i < m.dots.length; i++)
      for (let j = i + 1; j < m.dots.length; j++) {
        const a = m.dots[i]!;
        const b = m.dots[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id} vs ${b.id}`).toBeGreaterThanOrEqual(a.r + b.r);
      }
    expect(networkLayout(make(60), rel(60), groups)).toEqual(m);
  });

  it('related things sit closer than unrelated ones', () => {
    const m = networkLayout(make(60), rel(60), groups);
    const p = new Map(m.dots.map((d) => [d.id, d]));
    const dist = (a: string, b: string) => Math.hypot(p.get(a)!.x - p.get(b)!.x, p.get(a)!.y - p.get(b)!.y);
    const linked = rel(60).map(([a, b]) => dist(a, b));
    const unlinked = Array.from({ length: 60 }, (_, i) => dist(`n${i}`, `n${(i + 30) % 60}`));
    const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    expect(avg(linked)).toBeLessThan(avg(unlinked) * 0.7);
  });

  it('stays quick at 300 things', () => {
    const t = performance.now();
    networkLayout(make(300), rel(300), groups);
    expect(performance.now() - t).toBeLessThan(4000);
  });
});

describe('names on the network (MAP-1)', () => {
  const items = Array.from({ length: 40 }, (_, i) => ({
    id: `n${i}`,
    label: `A fairly long name number ${i}`,
    x: 20 + ((i * 37) % 350),
    y: 120 + ((i * 53) % 500),
    r: 6,
    rank: i % 7,
    size: 12,
  }));
  const view = { x0: 0, x1: 390, y0: 100, y1: 700 };

  it('never puts two names on top of each other, and keeps them on screen', () => {
    const spots = placeLabels(items, view);
    const box = (s: (typeof spots)[number]) => {
      const w = items.find((i) => i.id === s.id)!.label.length * s.size * 0.55;
      const x0 = s.anchor === 'middle' ? s.x - w / 2 : s.anchor === 'start' ? s.x : s.x - w;
      return { x0, x1: x0 + w, y0: s.y - s.size, y1: s.y + 3 };
    };
    for (const s of spots) {
      const b = box(s);
      expect(b.x0).toBeGreaterThanOrEqual(view.x0);
      expect(b.x1).toBeLessThanOrEqual(view.x1);
    }
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) {
        const a = box(spots[i]!);
        const b = box(spots[j]!);
        expect(a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0).toBe(true);
      }
  });

  it('names the most mentioned first and respects the cap', () => {
    const spots = placeLabels(items, view, { max: 5 });
    expect(spots).toHaveLength(5);
    expect(Math.min(...spots.map((s) => items.find((i) => i.id === s.id)!.rank))).toBeGreaterThanOrEqual(5);
  });
});

describe('what connects to what (MAP-1, MAP-5)', () => {
  it('links count most, then shared insights, then shared entries; keeps the strongest few', () => {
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
});

describe('the node network with few connections', () => {
  it('stays in one piece: nothing is flung far from the rest', () => {
    const m = networkLayout(make(60), [['n0', 'n1', 3]], groups);
    expect(m.width).toBeLessThan(1500);
    expect(m.height).toBeLessThan(1500);
  });
});
