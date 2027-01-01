import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { counts, modeOf, MODES } from './modes';

describe('ways to play', () => {
  it('keep their places: they are sent and saved', () => {
    expect(MODES.map((m) => m.id)).toEqual(['race', 'knock', 'items', 'team', 'hunt', 'drift', 'rush', 'stroll']);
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
    expect(counts('rush')).toBe(false);
  });

  it('have a table of the week of their own where there is something to compare', () => {
    expect(MODES.filter((m) => m.board).map((m) => [m.id, m.board])).toEqual([['race', 'race'], ['drift', 'drift'], ['rush', 'rush']]);
  });

  it('are for a room only when there is somebody to race against', () => {
    for (const m of MODES) if (m.room) expect(m.rivals, m.id).toBe(true);
  });

  it('are the same in rooms for the service', () => {
    const java = readFileSync('../kira-2sspeed-service/src/main/java/com/kira/speed/race/Rooms.java', 'utf8');
    const known = /MODES = Set\.of\(([^)]*)\)/.exec(java)![1].match(/[a-z]+/g);
    expect(known).toEqual(MODES.filter((m) => m.room).map((m) => m.id));
  });
});
