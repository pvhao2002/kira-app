import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from '../sim/maps';
import { locate, sample } from '../sim/track';
import { blank } from './tape';
import { Script, type View } from './shots';

const spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };

describe('the script of a clip', () => {
  it('is about ten seconds, with the best moment slowed down', () => {
    const s = new Script(10_000, 19_000, 14_500);
    expect(s.seconds).toBe(10);
    expect(s.race(0)).toBeGreaterThanOrEqual(10_000);
    const speed = (t: number): number => (s.race(t + 0.05) - s.race(t - 0.05)) / 100;
    expect(speed(1)).toBeCloseTo(1);
    const at = [...Array(100).keys()].map((k) => k / 10).find((t) => s.race(t) >= 14_500)!;
    expect(speed(at)).toBeLessThan(0.5);
    for (let t = 0.1; t < s.seconds; t += 0.1) expect(s.race(t)).toBeGreaterThanOrEqual(s.race(t - 0.1));
    expect(s.race(99)).toBeLessThanOrEqual(19_000);
  });

  it('is shorter when the moment came early, and cuts on the beat of the music', () => {
    const s = new Script(0, 6000, 1600);
    expect(s.seconds).toBeGreaterThanOrEqual(6);
    expect(s.seconds).toBeLessThan(10);
    expect(s.race(0)).toBeGreaterThanOrEqual(0);
    for (const c of s.cuts) expect((c * 2) % 1).toBeCloseTo(0);
    expect(new Script(0, 900, 0).seconds).toBeGreaterThanOrEqual(5);
  });

  it('never puts the camera off the road, on any street', () => {
    MAPS.forEach((_, map) => {
      const track = trackOf(map);
      const body = blank();
      const s = new Script(0, 9000, 4500);
      const v: View = { x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, fov: 0 };
      for (let from = 0; from < track.length - 300; from += track.length / 7) {
        for (let t = 0; t <= s.seconds; t += 0.1) {
          const at = from + (s.race(t) / 1000) * 30;
          const i = sample(track, Math.floor(at / track.ds));
          const d = Math.sin(at / 40) * (track.hw[i] - 1);
          Object.assign(body, { s: at, d, i, x: track.x[i] - track.tz[i] * d, y: track.y[i], z: track.z[i] + track.tx[i] * d, yaw: Math.atan2(track.tx[i], track.tz[i]) });
          s.look(track, body, t, v);
          locate(track, v.x, v.z, i, spot);
          expect(Math.abs(spot.d), `${MAPS[map].id} at ${t}`).toBeLessThanOrEqual(track.hw[spot.i] + 0.3);
          expect(v.y - spot.y, `${MAPS[map].id} at ${t}`).toBeGreaterThan(0.25);
          expect(Number.isFinite(v.x + v.y + v.z + v.ax + v.ay + v.az)).toBe(true);
        }
      }
    });
  });
});
