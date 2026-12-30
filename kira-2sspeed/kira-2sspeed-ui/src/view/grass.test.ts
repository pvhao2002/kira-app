import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { REACH, Turf, turfOf } from './grass';

/** Two triangles, 40 m square, 2 m high at its far end; kind as in the shader of the ground. */
function field(kind: number, asphalt = 0): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-20, 0, -20, 20, 0, -20, -20, 2, 20, 20, 2, 20]), 3));
  g.setAttribute('road', new BufferAttribute(new Float32Array([0, 5, 6, kind, 0, 45, 6, kind, 40, 5, 6, kind, 40, 45, 6, kind]), 4));
  g.setAttribute('way', new BufferAttribute(new Float32Array([1, 0, asphalt, 0, 1, 0, asphalt, 0, 1, 0, asphalt, 0, 1, 0, asphalt, 0]), 4));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  return g;
}

describe('grass round the player', () => {
  it('stands on the land, within reach, and knows where along the road that is', () => {
    const turf = new Turf(turfOf([field(3.9)], []), 0.5);
    turf.fill(3, 4);
    expect(turf.count).toBeGreaterThan(1500);
    for (let i = 0; i < turf.count; i++) {
      const [x, y, z] = turf.root.subarray(i * 4);
      expect(Math.hypot(x - 3, z - 4)).toBeLessThan(REACH + 8);
      expect(y).toBeCloseTo((z + 20) / 20, 4);
      expect(turf.soil[i * 3]).toBeCloseTo(z + 20, 3);
      expect(turf.soil[i * 3 + 1]).toBeCloseTo(x + 25, 3);
    }
  });

  it('is the same grass whenever one comes back', () => {
    const turf = new Turf(turfOf([field(3.9)], []), 0.5);
    turf.fill(3, 4);
    const first = turf.root.slice(0, turf.count * 4);
    turf.fill(300, 4);
    expect(turf.count).toBe(0);
    turf.fill(3, 4);
    expect(turf.root.slice(0, turf.count * 4)).toEqual(first);
  });

  it('does not grow on stone, soil or asphalt', () => {
    for (const g of [field(0), field(2), field(3), field(3.9, 1)]) {
      const turf = new Turf(turfOf([g], []), 0.5);
      turf.fill(0, 0);
      expect(turf.count).toBe(0);
    }
  });
});
