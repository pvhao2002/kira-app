import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { StreetHead } from '../art/load';
import { MAPS } from '../sim/maps';
import { buildTrack, type MapDef } from '../sim/track';
import { farLand, roadStrips, waters } from './land';
import { floorAt, footing } from './pavement';

/** A straight road of 400 m that climbs to 6 m in its second half. */
const def: MapDef = { ...MAPS[0], id: 'thu', open: true, path: '400', pads: [], widths: [[0, 20]], heights: [[0, 0], [0.5, 0], [0.75, 6], [1, 6]] };
const t = buildTrack(def);
const head = {
  pave: 7,
  sides: { left: [[0, 1, 'park']], right: [[0, 0.5, 'houses'], [0.5, 0.75, 'river'], [0.75, 1, 'quarry']] },
  behind: {
    houses: { land: [[34, 3]], slope: 0, wet: 0, shore: 0, tone: 0 },
    park: { land: [[5, 3.9], [13, 4], [60, 3.5]], slope: 1, wet: 0, shore: 0, tone: 0 },
    river: { land: [[420, 3]], slope: 0, wet: 1, shore: 0, tone: 0x57482f },
    quarry: { land: [[95, 3]], slope: 0, wet: 1, shore: 5, tone: 0x1f8f8a },
  },
  room: [[60, 60, 60, 60, 60], [400, 400, 400, 30, 400]],
  lanes: [[1, 21, 31]],
  water: 'strips',
} as unknown as StreetHead;

interface Corner { x: number; y: number; z: number; s: number; d: number; hw: number; kind: number; street: number }
const corners = (g: BufferGeometry): Corner[] => {
  const [p, r, w] = ['position', 'road', 'way'].map((name) => g.getAttribute(name));
  return Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i), y: p.getY(i), z: p.getZ(i), s: r.getX(i), d: r.getY(i), hw: r.getZ(i), kind: r.getW(i), street: w.getZ(i) }));
};
const all = roadStrips(t, def, head, 4).flatMap(corners);

describe('the ground', () => {
  it('opens the pavement where a side street meets the road', () => {
    const beside = all.filter((c) => c.d > c.hw + 1 && c.kind > 1.5);
    for (const c of beside) expect(c.street, `${c.s} m`).toBe(c.s > 21 && c.s < 31 ? 1 : 0);
    const kerb = (from: number, to: number) => Math.max(...all.filter((c) => c.d > c.hw + 0.5 && c.d < c.hw + 7.4 && c.s > from && c.s < to).map((c) => c.y));
    expect(kerb(33, 60)).toBeCloseTo(0.15, 2);
    expect(kerb(21, 31)).toBeLessThan(0.05);
    expect(footing(head, 1, 26)).toBeLessThan(0.05);
    expect(footing(head, -1, 26)).toBeCloseTo(0.15, 2);
    expect(footing(head, 1, 40)).toBeCloseTo(0.15, 2);
  });

  it('draws what a plan puts behind the pavement, one thing behind the other', () => {
    const at = all.filter((c) => c.s < 60 && c.d < -c.hw - 7.4 && c.kind >= 3);
    const of = (d: number) => at.filter((c) => Math.abs(-c.d - c.hw - 7.5 - d) < 0.01);
    expect(new Set(of(5).map((c) => `${c.kind.toFixed(1)} ${c.street}`))).toEqual(new Set(['3.9 0', '3.0 2']));
    expect(new Set(of(18).map((c) => `${c.kind.toFixed(1)} ${c.street}`))).toEqual(new Set(['3.0 2', '3.5 0']));
  });

  it('leaves the ground as it grew where a plan wants no pavement, and kerb stones too where the road has no lines', () => {
    const wild = { ...head, sides: { left: [[0, 1, 'forest']], right: [[0, 1, 'houses']] }, behind: { ...head.behind, forest: { ...head.behind.park, verge: 1 } } } as StreetHead;
    const beside = (lines: MapDef['lines']) => {
      const map = { ...def, lines };
      return roadStrips(buildTrack(map), map, wild, 1).flatMap(corners).filter((c) => Math.abs(c.d) > c.hw + 0.4 && Math.abs(c.d) < c.hw + 7.6);
    };
    const kinds = (list: Corner[], side: number) => new Set(list.filter((c) => c.d * side > 0 && c.kind > 0).map((c) => Math.floor(c.kind)));
    expect(kinds(beside([[0, 'fast']]), -1)).toEqual(new Set([1, 3]));
    expect(kinds(beside([[0, 'bare']]), -1)).toEqual(new Set([3]));
    expect(kinds(beside([[0, 'bare']]), 1)).toEqual(new Set([1, 2, 3]));
    // The farther from the wheels, the more grows there.
    const grown = beside([[0, 'fast']]).filter((c) => c.d < 0 && c.kind >= 3).sort((p, q) => q.d - p.d);
    expect(grown[0].kind).toBeLessThan(3.3);
    expect(grown.at(-1)!.kind).toBeGreaterThan(3.6);
  });

  it('ends where another part of the road is nearer', () => {
    expect(Math.min(...all.filter((c) => c.s < 200).map((c) => c.d))).toBeCloseTo(-60, 0);
    expect(Math.max(...all.filter((c) => c.s < 150).map((c) => c.d))).toBeCloseTo(10 + 7.5 + 34, 0);
  });

  it('stays below where the road climbs, but lifts the houses', () => {
    const top = all.filter((c) => c.s > 330);
    const far = top.filter((c) => c.d < -45 && c.kind >= 3);
    expect(far.length).toBeGreaterThan(0);
    for (const c of far) expect(c.y).toBeCloseTo(0.12, 1);
    // A bank leads down to it, not a wall.
    const steep = top.filter((c) => c.kind >= 3 && c.d < 0).map((c) => [-c.d - c.hw - 7.5, c.y]);
    for (const [d, y] of steep) expect(y).toBeGreaterThan(6 - d / 2 - 0.1);
  });

  it('tells how high things stand: on the road, on the pavement, in a side street, on the land behind', () => {
    // The road runs along +z, its right side is -x.
    const high = (d: number, s: number): number => floorAt(t, head, -d, s, s);
    expect(high(9.8, 100)).toBe(0);
    expect(high(-9.8, 100)).toBe(0);
    expect(high(12, 100)).toBeCloseTo(0.15, 3);
    expect(high(12, 26)).toBeCloseTo(0.02, 3);
    expect(high(-12, 26)).toBeCloseTo(0.15, 3);
    expect(high(-30, 100)).toBeCloseTo(0.12, 3);
    // Far beyond the end of the light nothing goes wrong.
    expect(high(-90, 380)).toBeCloseTo(0.12, 3);
  });

  it('puts water along the wet sides only, and no farther than there is room', () => {
    const g = waters(t, head)!;
    const p = g.getAttribute('position');
    const tone = g.getAttribute('tone');
    const seen = new Set<string>();
    for (let i = 0; i < p.count; i++) {
      // The road runs along +z, its right side is -x.
      const [d, s] = [-p.getX(i), p.getZ(i)];
      expect(d).toBeGreaterThan(17);
      expect(s).toBeGreaterThan(196);
      if (Math.abs(s - 300) < 3) expect(d).toBeLessThan(31);
      expect(p.getY(i)).toBeCloseTo(-1.05, 3);
      seen.add(tone.getX(i).toFixed(3));
    }
    expect(seen.size).toBe(2);
    expect(waters(t, { ...head, water: 'all' } as StreetHead)!.getAttribute('position').count).toBe(4);
    expect(waters(t, { ...head, water: null } as StreetHead)).toBeNull();
    // The land far away lies below such water, else it would hide it.
    expect(farLand(t, head).getAttribute('position').getY(0)).toBeLessThan(-1.1);
    expect(farLand(t, { ...head, water: null } as StreetHead).getAttribute('position').getY(0)).toBeGreaterThan(-0.2);
  });
});

describe('land from hills.py', () => {
  const hilly = { ...head, water: null, hills: { rock: 0x8b8375 }, pools: [[100, -30, 50, 0, 80, 20, 0x2f8f86], [0, -5, 0, Math.PI / 2, 10, 4, 0x57482f]] } as unknown as StreetHead;

  it('begins where the pavement ends: the road brings none of its own', () => {
    const own = roadStrips(t, def, hilly, 2).flatMap(corners);
    for (const c of own) expect(Math.abs(c.d), `${c.s} m`).toBeLessThanOrEqual(c.hw + 7.51);
    // Its edge goes down a little, into the land.
    const edge = own.filter((c) => Math.abs(c.d) > c.hw + 7.49 && c.s < 10);
    expect(Math.min(...edge.map((c) => c.y))).toBeCloseTo(-1.1, 1);
  });

  it('has water where a plan puts it, at its own height', () => {
    const p = waters(t, hilly)!.getAttribute('position');
    const xyz = Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)].map(Math.round));
    expect(xyz.slice(0, 4).sort((a, b) => a[0] - b[0] || a[2] - b[2])).toEqual([[90, -30, 10], [90, -30, 90], [110, -30, 10], [110, -30, 90]]);
    expect(new Set(xyz.slice(4).map((q) => q[0]))).toEqual(new Set([-5, 5]));
  });
});
