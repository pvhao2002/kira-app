import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Crowd, StreetHead } from '../art/load';
import { buildTrack } from '../sim/track';
import { linear } from './air';
import { gather, onlookers, turning } from './crowd';

// A straight road towards +z: right is -x.
const t = buildTrack({ id: 'thu', city: 'sg', name: 'Thử', note: '', level: 1, laps: 1, open: true, path: '700 L1@3000 300', widths: [[0, 24]], heights: [[0, 0]], pads: [] });
const at = (s: number, d: number): [number, number, number] => {
  const i = Math.round(s / t.ds);
  return [t.x[i] - t.tz[i] * d, t.y[i], t.z[i] + t.tx[i] * d];
};
const crowd: Crowd = {
  across: 16, down: 8, wide: 1.1, high: 2.2, foot: 0.05, sides: [-36, 4, 44],
  people: [
    { name: 'uncle', cell: 0, poses: 3, calm: 0, straight: 0, dyes: [0x5b7f86, 0x7c3a3a] },
    { name: 'sign', cell: 9, poses: 2, calm: 0, straight: 1, dyes: [0x8a4a3a] },
    { name: 'grandfather', cell: 15, poses: 1, calm: 1, straight: 0, dyes: [] },
  ],
};
const cards = [[-1, ...at(90, 13), 0, 2.2, 90], [0, ...at(100, 14), 2.6, 1.02, 100], [0, ...at(110, -14), -2.6, 1, 110], [1, ...at(120, -14), -2.6, 1, 120], [2, ...at(130, 14), 2.6, 0.97, 130]];
const head = { props: [[], []], cards, lanes: [] } as unknown as StreetHead;
// Two pieces of furniture come first in the table of the light.
const light = Uint8Array.from([1, 1, 2, 2, 3, 3, 200, 180, 90, 100, 60, 70, 0, 50]);
const people = onlookers(t, head, { propLight: light }, crowd, 3);

describe('the people beside the road', () => {
  it('stand where the street says, on the pavement, in the light that falls there', () => {
    expect(people.map((p) => p.s)).toEqual([100, 110, 120, 130]);
    const [x, y, z] = at(100, 14);
    expect(people[0].foot.map((q) => +q.toFixed(3))).toEqual([x, y + 0.15, z, 1.02].map((q) => +q.toFixed(3)));
    expect(people.map((p) => p.light.slice(0, 2))).toEqual([[200, 180], [90, 100], [60, 70], [0, 50]]);
  });

  it('are the mirror image on the left of the road, but not with words in their hands', () => {
    expect(people.map((p) => p.light[3])).toEqual([0, 255, 0, 0]);
  });

  it('know their pictures, and who moves all the time', () => {
    expect(people.map((p) => p.who.slice(0, 3))).toEqual([[0, 3, 2.6], [0, 3, -2.6], [9, 2, -2.6], [15, 1, 2.6]]);
    expect(people.map((p) => p.light[2])).toEqual([255, 255, 255, 0]);
    // Two of the same do not wave in step.
    expect(people[0].who[3]).not.toBe(people[1].who[3]);
  });

  it('wear one of their own colours, the same one on every machine', () => {
    const grey = (hex: number): number => linear(hex).dot(new Vector3(0.3, 0.6, 0.1));
    // The picture shows the first of them: its grey times `dyed` is the new colour.
    const own = crowd.people[0].dyes.map((q) => linear(q).toArray().map((c) => +c.toFixed(4)));
    for (const p of people.slice(0, 2)) expect(own).toContainEqual(p.dyed.map((c) => +(c * grey(0x5b7f86)).toFixed(4)));
    expect(people[3].dyed).toEqual([0, 0, 0]);
    expect(onlookers(t, head, { propLight: light }, crowd, 3)).toEqual(people);
    const many = Array.from({ length: 60 }, (_, i) => [0, ...at(100 + i, 14), 0, 1, 100 + i]);
    const seen = new Set(onlookers(t, { props: [], cards: many, lanes: [] } as unknown as StreetHead, { propLight: new Uint8Array(120) }, crowd, 3).map((p) => p.dyed.join()));
    expect(seen.size).toBe(2);
  });

  it('change the picture half way between two sides', () => {
    expect(turning(crowd).map((a) => Math.round((a * 180) / Math.PI))).toEqual([-16, 24]);
  });

  it('are drawn all at once, and found by where they stand', () => {
    const g = gather(people);
    expect(g.instanceCount).toBe(4);
    expect(g.getAttribute('foot').count).toBe(4);
    const { center, radius } = g.boundingSphere!;
    for (const { foot: [x, y, z] } of people) expect(Math.hypot(x - center.x, y + 1.1 - center.y, z - center.z)).toBeLessThan(radius);
    expect(radius).toBeLessThan(40);
  });
});
