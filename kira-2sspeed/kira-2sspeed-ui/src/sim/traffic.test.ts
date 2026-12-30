import { describe, expect, it } from 'vitest';
import { MAPS, trackOf } from './maps';
import { type Body, STREAM, Traffic } from './traffic';

const all = MAPS.map((_, i) => new Traffic(i, trackOf(i)));
const body = (): Body => ({ x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 });

describe('Traffic', () => {
  it('is the same every time, at any moment', () => {
    const [a, b] = [new Traffic(3, trackOf(3)), new Traffic(3, trackOf(3))];
    expect([...a.kind]).toEqual([...b.kind]);
    const [p, q] = [body(), body()];
    b.at(5, 90_000, q);
    a.at(5, 12_345, p);
    b.at(5, 12_345, q);
    expect(p).toEqual(q);
  });

  it('is a crowd on every street, of nearly every kind', () => {
    for (const t of all) {
      const every = t.track.length / t.count;
      expect(every).toBeGreaterThan(5);
      expect(every).toBeLessThan(26);
      expect(new Set(t.kind).size).toBeGreaterThanOrEqual(STREAM.length - 1);
    }
  });

  it('stays on the road', () => {
    const b = body();
    for (const t of all) {
      for (let j = 0; j < t.count; j++) {
        for (const ms of [0, 20_000, 71_000]) {
          t.at(j, ms, b);
          const i = Math.floor(b.s / t.track.ds) % t.track.n;
          expect(Math.abs(b.d) + STREAM[t.kind[j]].wide).toBeLessThan(t.track.hw[i] + 0.01);
        }
      }
    }
  });

  it('keeps to the right where there are two ways, and goes one way where there is one', () => {
    const ways = (t: Traffic): Set<number> => new Set([...t.speed].map(Math.sign));
    const [hoGuom, thaiVanLung, prenn] = [5, 13, 19].map((i) => all[i]);
    expect(ways(thaiVanLung)).toEqual(new Set([1]));
    for (const t of [hoGuom, prenn]) {
      expect(ways(t)).toEqual(new Set([1, -1]));
      const b = body();
      for (let j = 0; j < t.count; j++) {
        t.at(j, 5000, b);
        expect(Math.sign(b.d)).toBe(Math.sign(t.speed[j]));
        expect(Math.sign(b.speed)).toBe(1);
      }
    }
  });

  it('never drives into itself', () => {
    const t = all[7];
    const [a, b] = [body(), body()];
    for (const ms of [0, 30_000, 77_000]) {
      for (let j = 0; j < t.count; j++) {
        t.at(j, ms, a);
        for (let k = 0; k < j; k++) {
          t.at(k, ms, b);
          let ds = Math.abs(a.s - b.s);
          ds = Math.min(ds, t.track.length - ds);
          const [p, q] = [STREAM[t.kind[j]], STREAM[t.kind[k]]];
          if (ds < p.long + q.long) expect(Math.abs(a.d - b.d)).toBeGreaterThan(p.wide + q.wide);
        }
      }
    }
  });

  it('leaves room at the start', () => {
    const b = body();
    for (const t of all) {
      for (let j = 0; j < t.count; j++) {
        for (let ms = -4200; ms <= 1500; ms += 300) {
          t.at(j, ms, b);
          let ds = b.s - (t.track.start - 5);
          if (!t.track.open) ds -= Math.round(ds / t.track.length) * t.track.length;
          expect(Math.abs(ds)).toBeGreaterThan(12);
        }
      }
    }
  });

  it('nearly always leaves a way through for a car', () => {
    for (const t of all) {
      let shut = 0;
      let looks = 0;
      const b = body();
      for (let ms = 3000; ms < 60_000; ms += 1900) {
        const near: [number, number][][] = Array.from({ length: Math.floor(t.track.length / 40) }, () => []);
        for (let j = 0; j < t.count; j++) {
          t.at(j, ms, b);
          const { long, wide } = STREAM[t.kind[j]];
          near.forEach((c, n) => Math.abs(b.s - n * 40) < long + 3 && c.push([b.d - wide, b.d + wide]));
        }
        near.forEach((c, n) => {
          const hw = t.track.hw[Math.min(t.track.n - 1, Math.floor((n * 40) / t.track.ds))];
          let from = -hw;
          let widest = 0;
          for (const [l, r] of c.sort((p, q) => p[0] - q[0])) {
            widest = Math.max(widest, l - from);
            from = Math.max(from, r);
          }
          looks++;
          if (Math.max(widest, hw - from) < 2.4) shut++;
        });
      }
      expect(shut / looks, MAPS[t.map].id).toBeLessThan(0.002);
    }
  });

  it('comes to a stop when there is something to look at', () => {
    const t = new Traffic(0, trackOf(0));
    const [a, b, c] = [body(), body(), body()];
    t.at(2, 10_000, a);
    t.stop = 10_000;
    t.at(2, 10_000, b);
    expect(b).toEqual(a);
    t.at(2, 14_000, b);
    t.at(2, 30_000, c);
    expect(Math.abs(c.s - b.s)).toBeLessThan(0.1);
  });
});
