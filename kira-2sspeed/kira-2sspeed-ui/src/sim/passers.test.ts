import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { KitHead, StreetHead } from '../art/load';
import { unpack } from '../art/unpack';
import { MAPS, trackOf } from './maps';
import { CAST, CLIPS, Passers, PEOPLE, PROMENADES, type Me } from './passers';
import { BARRIER, Solid } from './solid';

const read = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(`src/art/streets/${name}.bin`))));
const kit = read<KitHead>('kit');
const crowd = kit.head.crowd;
const dyes = PEOPLE.map(() => 3);
const built = new Map<string, { passers: Passers; solid: Solid; head: StreetHead }>();
const street = (id: string) => {
  let s = built.get(id);
  if (!s) {
    const { head, meshes } = read<StreetHead>(id);
    const solid = new Solid(head, meshes, kit.meshes, (k) => k === 'barrier' || k.startsWith('gate '));
    const map = MAPS.findIndex((m) => m.id === id);
    s = { passers: new Passers(trackOf(map), head, crowd, dyes, (x, z) => solid.blocks(x, z), { seed: 5, lively: PROMENADES.has(id) }), solid, head };
    built.set(id, s);
  }
  return s;
};
const nobody: Me = { x: 1e6, z: 1e6 };
const run = (p: Passers, me: Me, seconds: number, from = 0): void => {
  for (let n = 1; n <= seconds * 30; n++) p.step(from + n / 30, 1 / 30, me);
};

describe('people of a street', () => {
  it('knows everybody the pictures know, but for those who only come to a race', () => {
    for (const { name } of crowd.people) if (!['fan', 'flag girl', 'sign', 'marshal', 'volunteer', 'guard'].includes(name)) expect(CAST[name], name).toBeDefined();
    for (const list of Object.values(CAST)) for (const name of list!) expect(PEOPLE).toContain(name);
    expect(BARRIER).toBe(-1);
  });

  it('brings the same people every time', () => {
    const { passers: a, solid, head } = street('pho-co');
    const b = new Passers(trackOf(6), head, crowd, dyes, (x, z) => solid.blocks(x, z), { seed: 5, lively: PROMENADES.has('pho-co') });
    expect(b.count).toBe(a.count);
    expect([...b.kind.slice(0, 200)]).toEqual([...a.kind.slice(0, 200)]);
  });

  it('has people who walk without going through anything', () => {
    const { passers: p, solid } = street('pho-co');
    const first = p.count - p.walkers;
    expect(p.walkers).toBeGreaterThan(40);
    const me = { x: p.x[first], z: p.z[first] };
    let steps = 0;
    let inside = 0;
    for (let n = 1; n < 60 * 20; n++) {
      p.step(n / 20, 1 / 20, { x: me.x + 40, z: me.z });
      if (n % 7) continue;
      for (let k = 0; k < p.active; k++) {
        const i = p.list[k];
        if (i < first) continue;
        steps++;
        if (solid.blocks(p.x[i], p.z[i])) inside++;
      }
    }
    expect(steps).toBeGreaterThan(500);
    expect(inside / steps).toBeLessThan(0.015);
  });

  it('moves its feet as far as it goes, facing that way', () => {
    const { passers: p } = street('dong-khoi');
    let i = p.count - p.walkers;
    const near = { x: p.x[i] + 30, z: p.z[i] };
    run(p, near, 1);
    while (i < p.count && CLIPS[p.clip[i]] !== 'walk') i++;
    const me = { x: p.x[i] + 30, z: p.z[i] };
    run(p, me, 1, 1);
    const [x, z, way] = [p.x[i], p.z[i], p.way[i]];
    run(p, me, 1, 2);
    const [dx, dz] = [p.x[i] - x, p.z[i] - z];
    expect(p.way[i] - way).toBeGreaterThan(0.7);
    expect(Math.hypot(dx, dz)).toBeCloseTo(p.way[i] - way, 0);
    expect((Math.sin(p.yaw[i]) * dx + Math.cos(p.yaw[i]) * dz) / Math.hypot(dx, dz)).toBeGreaterThan(0.85);
  });

  it('stops before somebody who stands in the way, and then walks round them', () => {
    const { passers: p } = street('nguyen-hue');
    run(p, { x: p.x[p.count - 1] + 20, z: p.z[p.count - 1] }, 1);
    let i = p.count - p.walkers;
    while (CLIPS[p.clip[i]] !== 'walk' && i < p.count - 1) i++;
    run(p, { x: p.x[i] + 15, z: p.z[i] }, 0.5, 1);
    const me = { x: p.x[i] + Math.sin(p.yaw[i]) * 1.6, z: p.z[i] + Math.cos(p.yaw[i]) * 1.6 };
    let closest = 9;
    for (let n = 0; n < 30 * 12; n++) {
      p.step(2 + n / 30, 1 / 30, me);
      closest = Math.min(closest, Math.hypot(p.x[i] - me.x, p.z[i] - me.z));
    }
    expect(closest).toBeGreaterThan(0.4);
    expect(Math.hypot(p.x[i] - me.x, p.z[i] - me.z)).toBeGreaterThan(1.7);
  });

  it('can be talked to by whoever stands before them, and turns to them', () => {
    const { passers: p } = street('dong-khoi');
    const i = 3;
    const me = { x: p.x[i] + 1.2, z: p.z[i] };
    run(p, me, 0.2, 50);
    const who = p.before(me.x, me.z, Math.atan2(-1, 0));
    expect(who).toBeGreaterThanOrEqual(0);
    p.greet(who, 4);
    run(p, me, 1.5, 50.3);
    const to = Math.atan2(me.x - p.x[who], me.z - p.z[who]);
    expect(Math.cos(to - p.yaw[who])).toBeGreaterThan(0.95);
    expect(p.before(me.x, me.z, Math.atan2(1, 0))).not.toBe(who);
  });

  it('is in the way of whoever walks into them', () => {
    const { passers: p } = street('dong-khoi');
    run(p, { x: p.x[3], z: p.z[3] }, 0.1, 80);
    expect(p.blocks(p.x[3] + 0.2, p.z[3])).toBe(true);
    expect(p.blocks(p.x[3] + 40, p.z[3])).toBe(false);
  });

  it('fills the road itself where no vehicles go', () => {
    const { passers: p } = street('nguyen-hue');
    const t = trackOf(0);
    let on = 0;
    for (let i = p.count - p.walkers; i < p.count; i++) {
      const at = Math.round(p.s[i] / t.ds) % t.n;
      if (Math.abs((p.x[i] - t.x[at]) * -t.tz[at] + (p.z[i] - t.z[at]) * t.tx[at]) < t.hw[at] - 0.3) on++;
    }
    expect(on).toBeGreaterThan(50);
  });

  it('only wakes those who can be seen', () => {
    const { passers: p } = street('dong-khoi');
    p.step(1, 0.03, nobody);
    expect(p.active).toBe(0);
  });
});

describe.each(MAPS.map((m, i) => [m.id, i] as const))('%s', (id) => {
  it('has company almost everywhere', () => {
    const { passers: p } = street(id);
    expect(p.count).toBeGreaterThan(120);
    expect(p.walkers).toBeGreaterThan(id === 'ha-giang' || id === 'prenn' || id === 'chua-chan' ? 20 : 60);
    for (let i = 0; i < p.count; i++) expect(Number.isFinite(p.x[i] + p.y[i] + p.z[i] + p.yaw[i])).toBe(true);
  });
});
