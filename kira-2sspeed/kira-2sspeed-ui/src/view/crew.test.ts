import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, type Mesh, type ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { PeopleArt } from '../art/load';
import { mirror, Motion, toMatrix, type PeopleHead } from '../art/motion';
import { unpack } from '../art/unpack';
import type { Look } from '../shop/catalog';
import { air } from './air';
import { Crew, type Member } from './crew';

const pack = unpack<PeopleHead>(new Uint8Array(gunzipSync(readFileSync(new URL('../art/people/nu.bin', import.meta.url)))));
const picture = {} as ImageBitmap;
const dancer = (name: string): Member => ({ name, look: [0, 0, 0, 0, 0, 0, 1] as Look, act: 'dance' });

describe('the people of a room', () => {
  const crew = new Crew(air(), true, true);
  crew.learn('nu', { pack, colour: picture, relief: picture } as PeopleArt);
  crew.set(['Hào', 'Mận', 'Tèo', 'Na'].map(dancer));
  // Long enough for everybody to have come over from standing.
  crew.update(1, 1.3);
  const seen = crew.group.children;

  it('are never turned inside out: what is written on a suit stays readable', () => {
    crew.group.updateMatrixWorld(true);
    for (const one of seen) expect(one.matrixWorld.determinant()).toBeGreaterThan(0);
  });

  it('dance, and every other one of them the mirror image', () => {
    const motion = new Motion(pack);
    const pose = motion.pose();
    motion.sample('dance', 1.3, pose);
    const steps = (): number[][] => Array.from({ length: motion.joints }, (_, n) => {
      const m = new Matrix4();
      toMatrix(pose, n, m.elements);
      return m.elements.map((q) => Math.round(q * 1e4));
    });
    const plain = steps();
    mirror(pose);
    const image = steps();
    expect(image).not.toEqual(plain);
    // What the graphics card gets.
    const danced = seen.map((one) => (((one.children[0] as Mesh).material as ShaderMaterial).uniforms.uParts.value as Matrix4[]).map((m) => m.elements.map((q) => Math.round(q * 1e4))));
    expect(danced).toEqual([plain, image, plain, image]);
  });
});
