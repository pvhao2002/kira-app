import { type BufferGeometry, type Material, Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { buildTrack } from '../sim/track';
import { buildWorld } from './world';

type P = [number, number, number];

/** Corners, edge middles and centre of every triangle: enough to catch anything that pokes into the road. */
function* probes(mesh: Mesh): Generator<P> {
  mesh.updateWorldMatrix(true, false);
  const p = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const count = index ? index.count : p.count;
  const e = mesh.matrixWorld.elements;
  const at = (k: number): P => {
    const i = index ? index.getX(k) : k;
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
  };
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (let k = 0; k + 2 < count; k += 3) {
    const [a, b, c] = [at(k), at(k + 1), at(k + 2)];
    yield a;
    yield b;
    yield c;
    yield mid(a, b);
    yield mid(b, c);
    yield mid(c, a);
    yield mid(mid(a, b), c);
  }
}

describe.each(MAPS.map((m) => [m.id, m] as const))('the scenery of %s', (_, def) => {
  const track = buildTrack(def);
  const world = buildWorld(def, track, 2);
  const meshes: Mesh[] = [];
  world.group.traverse((o: Object3D) => {
    if (o instanceof Mesh && o.name !== 'sky' && o.name !== 'road' && o.name !== 'water') meshes.push(o);
  });
  /** Calls back for every point above or below the drivable part of the road, with its height over it. */
  const overRoad = (mesh: Mesh, fn: (over: number, i: number) => void): void => {
    const cell = 12;
    const cells = new Map<string, number[]>();
    for (let i = 0; i < track.n; i++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = `${Math.floor(track.x[i] / cell) + dx},${Math.floor(track.z[i] / cell) + dz}`;
          cells.set(key, [...(cells.get(key) ?? []), i]);
        }
      }
    }
    for (const [x, y, z] of probes(mesh)) {
      for (const i of cells.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
        const [dx, dz] = [x - track.x[i], z - track.z[i]];
        const along = dx * track.tx[i] + dz * track.tz[i];
        const side = -dx * track.tz[i] + dz * track.tx[i];
        if (Math.abs(along) <= track.ds && Math.abs(side) < track.hw - 0.3) fn(y - track.y[i], i);
      }
    }
  };

  it('leaves the road free up to 6 m', () => {
    const bad = new Set<number>();
    for (const mesh of meshes) {
      overRoad(mesh, (over, i) => {
        if (over > 0.35 && over < 6) bad.add(Math.round((i / track.n) * 1000) / 1000);
      });
    }
    expect([...bad]).toEqual([]);
  });

  it('keeps the land below the road', () => {
    const bad = new Set<number>();
    for (const mesh of meshes.filter((m) => m.name === 'land')) {
      overRoad(mesh, (over, i) => {
        if (over > -0.05) bad.add(Math.round((i / track.n) * 1000) / 1000);
      });
    }
    expect([...bad]).toEqual([]);
  });

  it('stays within the triangle budget', () => {
    const total = meshes.reduce((sum, m) => sum + (m.geometry.getIndex()?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
    expect(total).toBeLessThan(350_000);
  });

  it('frees everything it made', () => {
    const open = new Set<unknown>();
    world.group.traverse((o) => {
      const { geometry, material } = o as Partial<Mesh>;
      for (const thing of [geometry, ...[material ?? []].flat()] as (BufferGeometry | Material | undefined)[]) {
        if (!thing || open.has(thing)) continue;
        open.add(thing);
        (thing as BufferGeometry).addEventListener('dispose', () => open.delete(thing));
      }
    });
    expect(open.size).toBeGreaterThan(20);
    world.dispose();
    expect(open.size).toBe(0);
  });
});
