import { describe, expect, it } from 'vitest';
import { Calm, EMOTES } from './emotes';

describe('faces', () => {
  it('are eight, one for each number key, with a word each', () => {
    expect(EMOTES).toHaveLength(8);
    expect(new Set(EMOTES.map((e) => e.text)).size).toBe(8);
    for (const e of EMOTES) expect(e.text.length).toBeLessThanOrEqual(12);
  });

  it('come once a second at most', () => {
    const calm = new Calm();
    expect(calm.may(5000)).toBe(true);
    expect(calm.may(5900)).toBe(false);
    expect(calm.may(6000)).toBe(true);
    expect(calm.may(6001)).toBe(false);
  });
});
