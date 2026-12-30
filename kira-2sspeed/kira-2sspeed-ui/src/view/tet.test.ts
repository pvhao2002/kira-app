import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { StreetHead } from '../art/load';
import { unpack } from '../art/unpack';
import { MAPS, trackOf } from '../sim/maps';
import { festive } from './tet';

describe.each(MAPS.map((m, i) => [m.id, i] as const))('Tết on %s', (id, map) => {
  const { head } = unpack<StreetHead>(new Uint8Array(gunzipSync(readFileSync(new URL(`../art/streets/${id}.bin`, import.meta.url)))));
  const t = trackOf(map);
  const all = festive(t, head, MAPS[map]);

  it('stands beside the road, clear of every lane and of what is there already', () => {
    const pots = all.filter((o) => o.pot);
    expect(pots.length).toBeGreaterThan(8);
    for (const o of pots) {
      let room = Infinity;
      for (let i = 0; i < t.n; i++) if (Math.abs(t.y[i] - o.y) < 4) room = Math.min(room, Math.hypot(t.x[i] - o.x, t.z[i] - o.z) - t.hw[i]);
      expect(room, `${o.s.toFixed(0)} m`).toBeGreaterThan(0.3);
      expect(Math.min(...head.props.map((p) => Math.hypot(p[1] - o.x, p[3] - o.z)))).toBeGreaterThan(1);
    }
  });

  it('has lanterns over the road, high enough to pass under', () => {
    const strings = all.filter((o) => !o.pot);
    expect(strings.length).toBeGreaterThan(2);
    for (const { near } of strings) {
      let low = Infinity;
      for (let v = 0; v < near.nv; v++) if (Math.abs(near.position[v * 3]) < near.hi[0] - 0.6) low = Math.min(low, near.position[v * 3 + 1]);
      expect(low).toBeGreaterThan(4);
    }
  });

  it('is light enough to be drawn', () => {
    const near = all.reduce((n, o) => n + o.near.index.length / 3, 0);
    const far = all.reduce((n, o) => n + o.far.index.length / 3, 0);
    // Metres of road seen at once, about.
    expect((far / t.length) * 600).toBeLessThan(12_000);
    expect((near / t.length) * 160).toBeLessThan(12_000);
  });
});
