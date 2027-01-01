import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { KitHead, StreetHead } from '../art/load';
import { unpack } from '../art/unpack';
import { Foot } from './foot';
import { AWAY, Door, doorAt, gatesOf, NEAR_IT, passes, roadGates, STAY, stepOut } from './gates';
import { MAPS, trackOf } from './maps';
import { PLACES } from './places';
import { Solid } from './solid';

describe('gates between the streets', () => {
  it('lead back to where one came from', () => {
    MAPS.forEach((_, map) => {
      for (const { place, to } of gatesOf(map)) {
        expect(PLACES[map][place], `${map}`).toBeDefined();
        expect(PLACES[to.map][to.place], `${map} to ${to.map}`).toBeDefined();
        expect(gatesOf(to.map)).toContainEqual(expect.objectContaining({ place: to.place, to: { map, place } }));
      }
    });
  });

  it('are at most one at every place, and never two to the same street', () => {
    MAPS.forEach(({ id }, map) => {
      const all = gatesOf(map);
      expect(new Set(all.map((g) => g.place)).size, id).toBe(all.length);
      expect(new Set(all.map((g) => g.to.map)).size, id).toBe(all.length);
    });
  });

  it('join all streets into one world', () => {
    const seen = new Set([0]);
    for (const map of seen) for (const { to } of gatesOf(map)) seen.add(to.map);
    expect(seen.size).toBe(MAPS.length);
  });

  it('are walked through between neighbours; one goes by coach or plane to places far away', () => {
    const way = (from: number, to: number) => gatesOf(from).find((g) => g.to.map === to)?.by;
    expect(way(0, 4)).toBe('walk');
    expect(way(14, 16)).toBe('coach');
    expect(way(12, 14)).toBe('plane');
    expect(way(14, 12)).toBe('plane');
  });
});

describe('a door', () => {
  const door = new Door(0, 0);

  it('opens for somebody who stands in it, not for somebody who runs through', () => {
    expect(door.step(0.4, 0, 0)).toBe(false);
    expect(door.step(0.1, NEAR_IT + 0.1, 0)).toBe(false);
    for (let t = 0; t < STAY - 0.15; t += 0.1) expect(door.step(0.1, 0.3, 0)).toBe(false);
    expect(door.step(0.3, 0.3, 0)).toBe(true);
  });

  it('opens once, and again only after one has gone away from it', () => {
    expect(door.step(9, 0, 0)).toBe(false);
    door.step(0.1, AWAY + 0.1, 0);
    expect(door.step(9, 0, 0)).toBe(true);
  });
});

describe('every gate', () => {
  const dir = new URL('../art/streets/', import.meta.url).pathname;
  const open = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(`${dir}${name}.bin`))));
  const kit = open<KitHead>('kit').meshes;
  it.each(MAPS.map((m, i) => [m.id, i] as const))('%s: stands free on the pavement, in sight of its place and out of the way', (id, map) => {
    const { head, meshes } = open<StreetHead>(id);
    const track = trackOf(map);
    const solid = new Solid(head, meshes, kit, (kind) => kind === 'barrier' || kind.startsWith('gate '));
    const foot = new Foot(track, head, (x, z) => solid.blocks(x, z));
    for (const gate of gatesOf(map)) {
      const name = PLACES[map][gate.place].name;
      const at = doorAt(foot, track, head.pave, gate.place, map);
      const i = Math.round(at.s / track.ds) % track.n;
      expect(Math.abs(at.d) - track.hw[i], name).toBeGreaterThan(-0.5);
      foot.place(PLACES[map][gate.place].s, track.hw[i] + head.pave * 0.42);
      const far = Math.hypot(foot.x - at.x, foot.z - at.z);
      expect(far, name).toBeGreaterThan(AWAY);
      expect(far, name).toBeLessThan(45);
      // One steps out of it, and can walk back in.
      stepOut(foot, at);
      expect(Math.hypot(foot.x - at.x, foot.z - at.z), name).toBeGreaterThan(AWAY);
      for (let n = 0; n < 600 && Math.hypot(foot.x - at.x, foot.z - at.z) > 0.5; n++) {
        const [dx, dz] = [at.x - foot.x, at.z - foot.z];
        const far = Math.hypot(dx, dz);
        foot.step(1 / 60, { x: dx / far, z: dz / far, run: false, leap: false });
      }
      expect(Math.hypot(foot.x - at.x, foot.z - at.z), name).toBeLessThan(NEAR_IT);
    }
  });
});

describe('the gates on the road', () => {
  it('stand over the left lane, apart from each other and from the stops at the kerb', () => {
    MAPS.forEach(({ id }, map) => {
      const t = trackOf(map);
      const all = roadGates(map);
      expect(all.length, id).toBe(gatesOf(map).length);
      for (const g of all) {
        expect(g.d, id).toBeLessThan(-1);
        expect(t.hw[g.i] + g.d - g.half, id).toBeGreaterThan(0);
        expect(g.d + g.half, id).toBeLessThan(0.5);
        for (const o of all) if (o !== g) expect(Math.abs(o.s - g.s), `${id} ${g.s}`).toBeGreaterThan(40);
        // On a road with two ends one drives up to it, and has some way to go behind it.
        if (t.open) expect(g.s > PLACES[map][0].s + 80 && g.s < t.length - 140, `${id} ${g.s}`).toBe(true);
      }
    });
  });

  it('take whoever drives through them, not whoever passes on the right or backwards', () => {
    const t = trackOf(0);
    const [g] = roadGates(0);
    expect(passes(t, g, g.s - 0.4, { s: g.s + 0.2, d: g.d }, false)).toBe(true);
    expect(passes(t, g, g.s - 0.4, { s: g.s + 0.2, d: 2 }, false)).toBe(false);
    expect(passes(t, g, g.s - 0.4, { s: g.s + 0.2, d: 2 }, true)).toBe(true);
    expect(passes(t, g, g.s + 0.2, { s: g.s - 0.4, d: g.d }, true)).toBe(false);
    expect(passes(t, g, g.s - 9, { s: g.s - 8, d: g.d }, true)).toBe(false);
    // Set down somewhere else: nobody has driven there.
    expect(passes(t, g, g.s - 60, { s: g.s + 60, d: g.d }, true)).toBe(false);
  });
});
