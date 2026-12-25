import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from '../sim/maps';
import { cutRoad } from './pieces';

const cuts = MAPS.map(({ id }, n) => ({ id, track: trackOf(n), ...cutRoad(trackOf(n)) }));

describe('the pieces a road is drawn in', () => {
  it('cover all of it, no matter where one looks something up', () => {
    for (const { id, track, count, host, pieceOf } of cuts) {
      expect(host, id).toHaveLength(count);
      for (let s = 0; s <= track.length; s += 7) expect(host[pieceOf(s)], `${id} ${s}`).toBe(pieceOf(s));
      expect(track.length / count, id).toBeGreaterThan(50);
      expect(track.length / count, id).toBeLessThan(90);
    }
  });

  it('are longer on long roads, where more of them are in sight', () => {
    const size = (id: string): number => cuts.filter((c) => c.id === id).map(({ track, count }) => track.length / count)[0];
    expect(size('ute')).toBeGreaterThan(size('nguyen-hue') * 1.2);
  });

  it('are shared by the two sides of an avenue, two and two, and by nothing that is far apart', () => {
    for (const { id, track, count, host } of cuts) {
      const middle = (i: number): number => Math.round(((i + 0.5) / count) * track.n) % track.n;
      for (let i = 0; i < count; i++) {
        expect(host.filter((h) => h === i).length, id).toBeLessThanOrEqual(2);
        if (host[i] === i) continue;
        expect(host[i], id).toBeLessThan(i);
        const [a, b] = [middle(i), middle(host[i])];
        expect(Math.hypot(track.x[a] - track.x[b], track.z[a] - track.z[b]), `${id} ${i}`).toBeLessThan(50);
      }
    }
    const avenue = cuts.find((c) => c.id === 'tran-duy-hung')!;
    expect(new Set(avenue.host).size).toBeLessThan(avenue.count * 0.65);
  });
});
