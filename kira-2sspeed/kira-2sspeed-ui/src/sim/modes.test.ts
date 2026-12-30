import { describe, expect, it } from 'vitest';
import { counts, modeOf, MODES } from './modes';

describe('ways to play', () => {
  it('keep their places: they are sent and saved', () => {
    expect(MODES.map((m) => m.id)).toEqual(['race', 'knock', 'items', 'drift', 'stroll']);
  });

  it('fall back to a plain race', () => {
    expect(modeOf('knock').id).toBe('knock');
    expect(modeOf('gì đó').id).toBe('race');
    expect(modeOf(undefined).id).toBe('race');
  });

  it('count for records, medals and the table of the week only as a plain race', () => {
    expect(counts('race')).toBe(true);
    expect(counts('knock')).toBe(false);
    expect(counts('drift')).toBe(false);
    expect(counts('stroll')).toBe(false);
    expect(counts('items')).toBe(false);
  });

  it('are for a room only when there is somebody to race against', () => {
    for (const m of MODES) if (m.room) expect(m.rivals, m.id).toBe(true);
  });
});
