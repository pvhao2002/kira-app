import { describe, expect, it } from 'vitest';
import { apply, FILTERS, matrix } from './tint';

const px = (...rgb: number[]): Uint8ClampedArray => new Uint8ClampedArray([...rgb, 255]);
const through = (id: string, ...rgb: number[]): number[] => {
  const data = px(...rgb);
  apply(data, FILTERS.find((f) => f.id === id)!.steps);
  return [...data];
};

describe('filters of the camera', () => {
  it('are four, and the first leaves the picture alone', () => {
    expect(FILTERS).toHaveLength(4);
    expect(through(FILTERS[0].id, 12, 200, 90)).toEqual([12, 200, 90, 255]);
  });

  it('black and white has no colour', () => {
    const [r, g, b, a] = through('den-trang', 200, 60, 20);
    expect(r).toBe(g);
    expect(g).toBe(b);
    expect(a).toBe(255);
  });

  it('is worked out as the browser does it for the picture on the screen', () => {
    // Numbers from the specification of CSS filters.
    expect(matrix([['grayscale', 1]])[0]).toBeCloseTo(0.2126);
    expect(matrix([['sepia', 1]])[0]).toBeCloseTo(0.393);
    expect(matrix([['saturate', 1]])[0]).toBeCloseTo(1);
    expect(matrix([['brightness', 1.2]])[0]).toBeCloseTo(1.2);
    const contrast = matrix([['contrast', 2]]);
    expect(contrast[0]).toBeCloseTo(2);
    expect(contrast[3]).toBeCloseTo(-0.5);
    // One after the other: first brighter, then more contrast.
    const both = matrix([['brightness', 1.2], ['contrast', 2]]);
    expect(both[0]).toBeCloseTo(2.4);
    expect(both[3]).toBeCloseTo(-0.5);
  });
});
