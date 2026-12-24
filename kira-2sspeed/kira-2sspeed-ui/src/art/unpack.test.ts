import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CARS } from '../shop/catalog';
import { HALF_BEAT } from '../sound';
import { MAPS, trackOf } from '../sim/maps';
import type { StreetHead } from './load';
import { crossFade, Motion, toMatrix, type PeopleHead } from './motion';
import { unpack } from './unpack';

const dir = new URL('.', import.meta.url).pathname;
const open = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(dir + name))));
const files = (sub: string) => readdirSync(dir + sub).filter((f) => f.endsWith('.bin'));

describe('art files', () => {
  it.each([...files('streets').map((f) => `streets/${f}`), ...files('vehicles').map((f) => `vehicles/${f}`)])('%s is whole', (name) => {
    const { meshes } = open(name);
    expect(meshes.size).toBeGreaterThan(0);
    for (const m of meshes.values()) {
      let top = 0;
      for (const i of m.index) top = Math.max(top, i);
      expect(top, m.name).toBe(m.nv - 1);
      for (let c = 0; c < 3; c++) {
        expect(Number.isFinite(m.lo[c]) && Number.isFinite(m.hi[c]), m.name).toBe(true);
        expect(m.hi[c] - m.lo[c], m.name).toBeLessThan(4000);
      }
      if (!m.normal) continue;
      let odd = 0;
      for (let i = 0; i < m.nv; i++) {
        const l = Math.hypot(m.normal[i * 4], m.normal[i * 4 + 1], m.normal[i * 4 + 2]);
        if (Math.abs(l - 127) > 3) odd++;
      }
      expect(odd / m.nv, `${m.name}: normals of length one`).toBeLessThan(0.02);
    }
  });

  it('has every vehicle, near and far, with a man and a woman', () => {
    for (const car of CARS) {
      for (const level of ['hi', 'lo']) {
        const { meshes } = open(`vehicles/${car.model}.${level}.bin`);
        for (const part of ['body', 'nam', 'nu', 'shade']) expect(meshes.has(part), `${car.model} ${part}`).toBe(true);
        const body = meshes.get('body')!;
        // Wheels on the road, nose towards +z, as long as such a thing is.
        expect(Math.abs(body.lo[1]), car.model).toBeLessThan(0.03);
        const length = body.hi[2] - body.lo[2];
        expect(length).toBeGreaterThan(car.wheels === 2 ? 1.6 : 4.2);
        expect(length).toBeLessThan(car.wheels === 2 ? 2.2 : 6);
      }
    }
  });

  it('has a man and a woman who stand, cheer and dance on their feet', () => {
    for (const who of ['nam', 'nu']) {
      const pack = open<PeopleHead>(`people/${who}.bin`);
      const body = pack.meshes.get('body')!;
      expect(body.cols).toBe(8);
      const motion = new Motion(pack);
      expect(motion.joints).toBe(20);
      expect(pack.head.bpm, 'steps in time with the music').toBe(30 / HALF_BEAT);
      const pose = motion.pose();
      const e = Array.from({ length: motion.joints }, () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      /** Lowest and highest corner of the figure at a moment. */
      const reach = (act: 'idle' | 'cool' | 'ready' | 'dance', t: number): [number, number] => {
        motion.sample(act, t, pose);
        e.forEach((m, n) => toMatrix(pose, n, m));
        let [lo, hi] = [Infinity, -Infinity];
        for (let v = 0; v < body.nv; v++) {
          let y = 0;
          for (let k = 0; k < 3; k++) {
            const m = e[body.data![v * 8 + 2 + k]];
            const p = [0, 1, 2].map((c) => body.position[v * 3 + c]);
            y += (body.data![v * 8 + 5 + k] / 255) * (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]);
          }
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
        return [lo, hi];
      };
      for (let v = 0; v < body.nv; v++) expect(body.data![v * 8 + 5] + body.data![v * 8 + 6] + body.data![v * 8 + 7]).toBe(255);
      for (const act of ['idle', 'cool', 'ready', 'dance'] as const) {
        for (let k = 0; k < 8; k++) {
          const [lo, hi] = reach(act, (motion.length(act) * k) / 8 + 0.03);
          expect(Math.abs(lo), `${who} ${act} ${k}: feet on the ground`).toBeLessThan(0.045);
          expect(hi, `${who} ${act} ${k}`).toBeGreaterThan(1.5);
          expect(hi, `${who} ${act} ${k}`).toBeLessThan(2.35);
        }
      }
      // Half way between two movements a joint is still a turn, not a squeeze.
      const other = motion.pose();
      motion.sample('idle', 0.4, pose);
      motion.sample('dance', 3.1, other);
      crossFade(pose, other, 0.5);
      for (let j = 0; j < pose.length; j += 7) expect(Math.hypot(pose[j], pose[j + 1], pose[j + 2], pose[j + 3])).toBeCloseTo(1, 5);
    }
  });

  it('has people light enough for eight in one room, every corner with its place in their picture', () => {
    const size = (name: string): number => statSync(dir + name).size / 1024;
    for (const who of ['nam', 'nu']) {
      const body = open<PeopleHead>(`people/${who}.bin`).meshes.get('body')!;
      expect(body.index.length / 3, who).toBeLessThan(13_000);
      expect(size(`people/${who}.bin`) + size(`people/${who}.webp`) + size(`people/${who}.relief.webp`), who).toBeLessThan(330);
      const kinds = new Set<number>();
      for (let v = 0; v < body.nv; v++) {
        kinds.add(body.data![v * 8]);
        for (const q of body.uv!.subarray(v * 2, v * 2 + 2)) expect(q >= 0 && q <= 1, `${who} ${v}`).toBe(true);
      }
      // Skin, cloth, jacket, hair, eyes, leather, metal, trousers; lashes only on her.
      expect([...kinds].sort(), who).toEqual([0, 1, 2, 3, 4, 5, 6, 7, ...(who === 'nu' ? [8] : [])]);
    }
  });

  it('has lids that close over both eyes, and nothing else in a face that moves with them', () => {
    for (const who of ['nam', 'nu']) {
      const { head, meshes } = open<PeopleHead>(`people/${who}.bin`);
      const body = meshes.get('body')!;
      const lids = [0, 0];
      for (let v = 0; v < body.nv; v++) {
        const [kind, turn] = body.data!.subarray(v * 8);
        if ((kind !== 0 && kind !== 8) || turn === 0) continue;
        const [x, y, z] = body.position.subarray(v * 3);
        expect(Math.hypot(Math.abs(x) - head.eye[0], y - head.eye[1], z - head.eye[2]), `${who} ${v}`).toBeLessThan(0.04);
        lids[x > 0 ? 0 : 1]++;
      }
      expect(Math.min(...lids), who).toBeGreaterThan(10);
    }
  });

  it('has every street, laid out along its own road', () => {
    const kit = open('streets/kit.bin').meshes;
    for (const [n, map] of MAPS.entries()) {
      const { head, meshes, tables } = open<StreetHead>(`streets/${map.id}.bin`);
      expect(head.fronts.length, map.id).toBeGreaterThan(40);
      expect(tables.frontLight.length).toBe(head.fronts.length * 24);
      expect(tables.treeLight.length).toBe(head.trees.length * 2);
      expect(tables.propLight.length).toBe((head.props.length + head.cards.length) * 2);
      const track = trackOf(n);
      let lined = 0;
      for (const [kind, x, , z, , , , , s] of head.fronts) {
        expect(meshes.has(`front${kind}`)).toBe(true);
        let off = Infinity;
        for (let i = 0; i < track.n; i++) off = Math.min(off, Math.hypot(x - track.x[i], z - track.z[i]) - track.hw[i]);
        expect(off, `${map.id}: a house on the road at ${s} m`).toBeGreaterThan(2);
        if (off < head.pave + 3) lined++;
      }
      // The rest closes the square around a landmark.
      expect(lined / head.fronts.length, map.id).toBeGreaterThan(0.85);
      for (const kind of head.kinds) expect(kit.has(`prop:${kind}`), kind).toBe(true);
      for (const { name } of meshes.values()) if (/^(wires|cables)/.test(name)) expect(Number(name.split(':')[1]), name).toBeLessThan(track.length + 30);
    }
  });
});
