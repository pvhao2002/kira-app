import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAPS } from '../sim/maps';
import { CLIPS, PEOPLE } from '../sim/passers';
import { boneRows, clipTable, frameOf } from '../view/passers';
import { filesFor, WHO, type NearHead, type PassersHead, type StreetHead, type WalkHead } from './load';
import { Motion, type PeopleHead } from './motion';
import { unpack } from './unpack';

const dir = new URL('.', import.meta.url).pathname;
const open = <H>(name: string) => unpack<H>(new Uint8Array(gunzipSync(readFileSync(dir + name))));

describe('people on the pavement', () => {
  const pack = open<PassersHead>('people/street.bin');

  it('are the ones the street asks for, each near and far', () => {
    expect(pack.head.people.map((p) => p.name)).toEqual([...PEOPLE]);
    pack.head.people.forEach(({ clips }, i) => {
      expect(clips.map(([name]) => name)).toEqual([...CLIPS]);
      const [near, far] = [pack.meshes.get(`${i}:near`)!, pack.meshes.get(`${i}:far`)!];
      expect(near.index.length / 3).toBeLessThan(6500);
      expect(far.index.length / 3).toBeLessThan(1300);
      for (const m of [near, far]) {
        for (let v = 0; v < m.nv; v++) {
          const [a, b, c] = m.data!.subarray(v * 7 + 4, v * 7 + 7);
          expect(a + b + c).toBe(255);
        }
      }
    });
  });

  it('keep all their bones in one picture', () => {
    const table = clipTable(pack.head);
    const rows = boneRows(pack);
    const frames = pack.head.people.reduce((n, p) => n + p.clips.reduce((k, c) => k + c[1], 0), 0);
    expect(rows.length).toBe(frames * pack.head.joints * 12);
    expect(rows.every(Number.isFinite)).toBe(true);
    const last = table.at(-1)!;
    expect(last.at(-1)!.first + last.at(-1)!.frames).toBe(frames);
    // A turn is a turn: its rows are one long.
    for (let j = 0; j < rows.length; j += 12 * 997) expect(Math.hypot(rows[j], rows[j + 1], rows[j + 2])).toBeCloseTo(1, 2);
  });

  it('move their feet by the metre and everything else by the clock', () => {
    const walk = { first: 100, frames: 20, fps: 20, metres: 1 };
    expect(frameOf(walk, 5, 0.5, [0, 0, 0])).toEqual([110, 111, 0]);
    expect(frameOf(walk, 9, 0.99, [0, 0, 0])[1]).toBe(100);
    const stand = { first: 0, frames: 40, fps: 8, metres: 0 };
    expect(frameOf(stand, 1, 77, [0, 0, 0])).toEqual([8, 9, 0]);
  });
});

describe('furniture from close by', () => {
  it('stands where the coarser one stood, as large, and not too heavy', () => {
    const [kit, close] = [open<object>('streets/kit.bin'), open<object>('streets/kit.near.bin')];
    expect(close.meshes.size).toBeGreaterThan(20);
    for (const [name, m] of close.meshes) {
      const was = kit.meshes.get(name)!;
      expect(was, name).toBeDefined();
      expect(m.index.length / 3, name).toBeLessThan(2500);
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(m.hi[k] - was.hi[k]), `${name} ${k}`).toBeLessThan(0.35);
        expect(Math.abs(m.lo[k] - was.lo[k]), `${name} ${k}`).toBeLessThan(0.35);
      }
    }
  });
});

describe('drivers on foot', () => {
  it.each(WHO)('%s walks, runs, leaps, waves', (who) => {
    const motion = new Motion(open<PeopleHead>(`people/${who}.bin`));
    motion.extend(open<WalkHead>(`people/${who}.walk.bin`));
    const pose = motion.pose();
    for (const act of ['walk', 'run', 'leap', 'wave'] as const) {
      motion.sample(act, 0.3, pose);
      expect(pose.every(Number.isFinite), act).toBe(true);
    }
    expect(motion.stride('walk')).toBeGreaterThan(0.8);
    expect(motion.stride('run')).toBeGreaterThan(motion.stride('walk') * 1.5);
    // Once round is where it began.
    const again = motion.pose();
    motion.sample('walk', 0, pose);
    motion.sample('walk', motion.length('walk'), again);
    again.forEach((v, i) => expect(v).toBeCloseTo(pose[i], 4));
  });
});

describe('ground floors from close by', () => {
  const near = readdirSync(`${dir}streets`).filter((f) => f.endsWith('.near.bin') && !f.startsWith('kit'));

  it.each(near)('%s belongs to its street', (file) => {
    const { boxes } = open<NearHead>(`streets/${file}`).head;
    const { fronts } = open<StreetHead>(`streets/${file.replace('.near', '')}`).head;
    expect(boxes.length).toBeGreaterThan(Math.max(...fronts.map((f) => f[0])));
    for (const b of boxes) {
      expect(b).toHaveLength(10);
      // A stall that is lower than a ground floor is there up to its top.
      expect(b[8]).toBeGreaterThanOrEqual(Math.min(3.5, b[9]));
      // The part that is there lies inside of the picture.
      expect(b[4]).toBeGreaterThanOrEqual(0);
      expect(b[5]).toBeGreaterThanOrEqual(-0.001);
      expect(b[4] + b[6]).toBeLessThanOrEqual(1.001);
    }
  });

  it('are there for every street', () => {
    for (const { id } of MAPS) expect(existsSync(`${dir}streets/${id}.near.webp`), id).toBe(true);
  });

  it('are nothing a race would fetch', () => {
    for (const { id } of MAPS) expect(filesFor(id, 2).filter((n) => n.includes('.near.') || n.startsWith('people/'))).toEqual([]);
  });
});
