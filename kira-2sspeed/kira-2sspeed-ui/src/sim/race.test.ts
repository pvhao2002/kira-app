import { describe, expect, it } from 'vitest';
import { Bot, SKILLS } from './bot';
import { Car, noInput } from './car';
import { Driver } from './driver.testkit';
import { MAPS } from './maps';
import { wrapAngle } from './math';
import { gridSpot, Race, type Racer } from './race';
import { buildTrack } from './track';

const DT = 1 / 120;
const racer = (slot: number, progress: number, finishMs: number | null = null): Racer => ({ slot, progress, finishMs });

describe('grid', () => {
  const row = Array.from({ length: 8 }, (_, i) => gridSpot(i));

  it('is one straight row behind the line, everyone level', () => {
    expect(new Set(row.map((p) => p.s)).size).toBe(1);
    expect(row[0].s).toBeLessThan(-3);
    const sides = row.map((p) => p.d).sort((a, b) => a - b);
    for (let i = 1; i < 8; i++) expect(sides[i] - sides[i - 1]).toBeCloseTo(2.7);
  });

  it('fits on every road, clear of the walls', () => {
    for (const map of MAPS) {
      const t = buildTrack(map);
      const hw = t.hw[(t.n + Math.round(row[0].s / t.ds)) % t.n];
      for (const p of row) expect(Math.abs(p.d), map.id).toBeLessThan(hw - 1.4);
    }
  });
});

describe('order', () => {
  it('puts finishers first by time, then the rest by distance', () => {
    const cars = [racer(0, 1.4), racer(1, 2.02, 61_000), racer(2, 1.9), racer(3, 2.3, 60_500), racer(4, -0.01)];
    const race = new Race(2, cars);
    race.update(62_000);
    expect(race.order.map((r) => r.slot)).toEqual([3, 1, 2, 0, 4]);
  });

  it('records a finish once, at the moment the distance is done', () => {
    const car = racer(0, 1.999);
    const race = new Race(2, [car]);
    race.update(50_000);
    expect(car.finishMs).toBeNull();
    car.progress = 2.0001;
    race.update(50_100);
    expect(car.finishMs).toBe(50_100);
    car.progress = 2.5;
    race.update(55_000);
    expect(car.finishMs).toBe(50_100);
    expect(race.over).toBe(true);
  });

  it('gives no lap for crossing the line backwards and forwards', () => {
    const track = buildTrack(MAPS[0]);
    const car = new Car(track, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
    car.place(2, 0);
    const key = { ...noInput(), brake: true };
    for (let i = 0; i < 240; i++) car.step(DT, key, 5000);
    expect(car.progress).toBeLessThan(0);
    for (let i = 0; i < 480; i++) car.step(DT, { ...key, brake: false, gas: true }, 5000);
    expect(car.progress).toBeGreaterThan(0);
    expect(car.progress).toBeLessThan(0.1);
  });
});

describe.each(MAPS.map((m) => [m.id, m] as const))('bots on %s', (_id, map) => {
  const track = buildTrack(map);
  const finish = (skill: number, seed: number): number => {
    const bot = new Bot(track, skill, seed);
    bot.place(-20, 3);
    let ms = 0;
    for (; ms < 240_000 && bot.progress < 2; ms += DT * 1000) {
      bot.step(DT, ms, bot.progress);
      if (Math.abs(bot.d) > track.hw[Math.floor(bot.s / track.ds) % track.n] - 1) throw new Error(`bot left the road at ${bot.s}`);
      if (!Number.isFinite(bot.x + bot.y + bot.z + bot.yaw)) throw new Error('bot is nowhere');
    }
    return ms;
  };

  it('finish, and better ones are faster', () => {
    const times = SKILLS.map((s) => (finish(s.skill, 1) + finish(s.skill, 2) + finish(s.skill, 3)) / 3);
    const car = new Car(track, { vMax: 46, accel: 1, handling: 1, drift: 1, nitro: 1 });
    car.place(-20, 0);
    const driver = new Driver(track, map.level >= 3);
    let ms = 0;
    for (; ms < 240_000 && car.progress < 2; ms += DT * 1000) car.step(DT, driver.drive(DT, car), ms);
    expect(times[0]).toBeGreaterThan(times[1] * 1.02);
    expect(times[1]).toBeGreaterThan(times[2] * 1.02);
    // The same person in the free car: always beats the easy ones, and is in the fight with the hard ones.
    expect(ms).toBeLessThan(times[0]);
    expect(Math.abs(ms / times[2] - 1)).toBeLessThan(0.12);
  });

  it('a pack does not drive inside each other, not even off the grid', () => {
    const bots = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const b = new Bot(track, 0.8, i + 1);
      const g = gridSpot(i);
      b.place(g.s, g.d);
      return b;
    });
    let overlaps = 0;
    let samples = 0;
    for (let ms = 0; ms < 40_000; ms += DT * 1000) {
      Bot.spread(bots, DT);
      for (const b of bots) b.step(DT, ms, 0);
      if (ms % 100 > DT * 1000) continue;
      for (const [i, a] of bots.entries()) {
        for (const b of bots.slice(i + 1)) {
          samples++;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 1.8) overlaps++;
        }
      }
    }
    expect(overlaps / samples).toBeLessThan(0.01);
  });
});

describe('computer drivers on a road with two ends', () => {
  const track = buildTrack({ ...MAPS[0], id: 'thu', open: true, widths: [[0, 26]], pads: [], path: '400 L60@80 500 R60@80 600' });

  it('finish it once and stand still before its end', () => {
    const bots = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const b = new Bot(track, 0.8, i + 1);
      const g = gridSpot(i);
      b.place(g.s, g.d);
      expect(b.progress).toBeCloseTo(g.s / track.span, 6);
      return b;
    });
    for (let ms = 0; ms < 70_000; ms += DT * 1000) {
      Bot.spread(bots, DT);
      for (const b of bots) {
        b.step(DT, ms, 0.5);
        if (b.progress >= 1) b.cruise = true;
        if (Math.abs(b.d) > track.hw[Math.floor(b.s / track.ds)] - 1) throw new Error(`bot left the road at ${b.s}`);
      }
    }
    for (const b of bots) {
      expect(b.progress).toBeGreaterThan(1);
      expect(b.s).toBeLessThan(track.length - 3);
      expect(b.speed).toBeLessThan(0.1);
      expect(b.progress).toBeCloseTo((b.s - track.start) / track.span, 3);
    }
  });
});

describe('computer drivers on the grid', () => {
  it('pull away nose first: nobody slides sideways from a standstill', () => {
    const track = buildTrack(MAPS[0]);
    const bots = Array.from({ length: 7 }, (_, i) => new Bot(track, 0.65, i + 1));
    bots.forEach((b, i) => {
      const { s, d } = gridSpot(i);
      b.place(s, d);
    });
    let widest = 0;
    for (let ms = 0; ms < 2500; ms += 1000 / 60) {
      Bot.spread(bots, 1 / 60);
      for (const b of bots) {
        b.step(1 / 60, ms, 0);
        const i = Math.floor(b.s / track.ds) % track.n;
        widest = Math.max(widest, Math.abs(wrapAngle(b.yaw - Math.atan2(track.tx[i], track.tz[i]))));
      }
    }
    expect(widest).toBeLessThan(0.36);
  });
});
