import { describe, expect, it } from 'vitest';
import { tipFor } from './tips';

describe('what there is to read while the street is fetched', () => {
  const all = (by: 'keys' | 'arrows' | 'wheel' | 'pad'): string[] => Array.from({ length: 40 }, (_, n) => tipFor(by, n));

  it('is another one every time, until all of them have been there', () => {
    const list = all('keys');
    const kinds = new Set(list).size;
    expect(kinds).toBeGreaterThan(5);
    expect(new Set(list.slice(0, kinds)).size).toBe(kinds);
  });

  it('fits in two lines, and names no key to who has none', () => {
    for (const tip of [...all('keys'), ...all('arrows'), ...all('pad')]) expect(tip.length, tip).toBeLessThanOrEqual(76);
    for (const by of ['arrows', 'wheel'] as const) for (const tip of all(by)) expect(tip).not.toMatch(/Shift|Ctrl|nhấn [A-Z]\b|↑/i);
    for (const tip of all('pad')) expect(tip).not.toMatch(/Shift|Ctrl|↑/);
  });
});
