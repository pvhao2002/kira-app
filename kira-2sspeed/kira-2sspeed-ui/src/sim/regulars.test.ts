import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { KitHead, StreetHead } from '../art/load';
import { unpack } from '../art/unpack';
import { MAPS, trackOf } from './maps';
import { HAUNTS, Regulars, REGULARS } from './regulars';
import { Solid } from './solid';

const read = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(`src/art/streets/${name}.bin`))));
const kit = read<KitHead>('kit');

describe('people who are always at the same place', () => {
  it('has somebody in every street, everybody in more than one and nobody twice in one', () => {
    for (const { id } of MAPS) {
      const who = HAUNTS[id].map(([name]) => name);
      expect(who.length, id).toBeGreaterThan(0);
      expect(new Set(who).size, id).toBe(who.length);
    }
    for (const name of REGULARS) expect(Object.values(HAUNTS).filter((all) => all.some(([who]) => who === name)).length, name).toBeGreaterThan(1);
  });

  it.each(MAPS.map(({ id }, map) => ({ id, map })))('finds everybody room beside the road: $id', ({ id, map }) => {
    const { head, meshes } = read<StreetHead>(id);
    const solid = new Solid(head, meshes, kit.meshes, (k) => k === 'barrier' || k.startsWith('gate '));
    const all = new Regulars(map, trackOf(map), head, (x, z) => solid.blocks(x, z));
    expect(all.count, id).toBe(HAUNTS[id].length);
    for (let i = 0; i < all.count; i++) {
      for (const [dx, dz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) expect(solid.blocks(all.x[i] + dx, all.z[i] + dz), id).toBe(false);
      expect(all.blocks(all.x[i], all.z[i])).toBe(true);
      expect(all.blocks(all.x[i] + 1.2, all.z[i])).toBe(false);
    }
  });

  it('is there for whoever comes close and looks at them', () => {
    const { head, meshes } = read<StreetHead>('bui-vien');
    const solid = new Solid(head, meshes, kit.meshes, () => false);
    const all = new Regulars(3, trackOf(3), head, (x, z) => solid.blocks(x, z));
    const [x, z] = [all.x[0], all.z[0] - 1.5];
    all.step({ x, z });
    expect(all.active).toBeGreaterThan(0);
    expect(all.before(x, z, 0)).toBe(0);
    expect(all.before(x, z, Math.PI)).toBe(-1);
    all.step({ x: 1e6, z });
    expect(all.active).toBe(0);
  });
});
