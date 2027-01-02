import { describe, expect, it } from 'vitest';
import type { Run } from '../net/api';
import { bestRun, keepRun } from './runs';

const run = (some: Partial<Run> = {}): Run => ({ map: 0, laps: 2, ms: 60_000, name: 'Hào', look: [0, 0, 0, 0, 0, 0, 0], road: 130_000, path: 'AAAA', ...some });
function shelf(full = false) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      if (full) throw new DOMException('QuotaExceededError');
      data.set(key, value);
    },
  };
}

describe('the own best run of a street', () => {
  it('is kept until there is a faster one', () => {
    const store = shelf();
    expect(bestRun(store, 0, 2)).toBeNull();
    keepRun(store, run());
    keepRun(store, run({ ms: 61_000, name: 'chậm' }));
    expect(bestRun(store, 0, 2)).toEqual(run());
    keepRun(store, run({ ms: 59_000 }));
    expect(bestRun(store, 0, 2)?.ms).toBe(59_000);
  });

  it('is one of the same street and the same distance', () => {
    const store = shelf();
    keepRun(store, run());
    expect(bestRun(store, 1, 2)).toBeNull();
    expect(bestRun(store, 0, 3)).toBeNull();
    // A road that was rebuilt since: whatever was driven on the old one gives way.
    keepRun(store, run({ road: 140_000, ms: 90_000 }));
    expect(bestRun(store, 0, 2)?.ms).toBe(90_000);
  });

  it('does without a store, a full one, and one with rubbish in it', () => {
    expect(bestRun(null, 0, 2)).toBeNull();
    expect(() => keepRun(null, run())).not.toThrow();
    expect(() => keepRun(shelf(true), run())).not.toThrow();
    const store = shelf();
    keepRun(store, run());
    const [key] = store.data.keys();
    for (const bad of ['{', 'null', '[]', '{"map":0,"laps":2,"ms":"x"}', JSON.stringify({ ...run(), look: [0, 99] })]) {
      store.data.set(key, bad);
      expect(bestRun(store, 0, 2), bad).toBeNull();
    }
  });
});
