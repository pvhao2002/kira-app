import { describe, expect, it } from 'vitest';
import type { Pose } from '../sim/car';
import { trackOf } from '../sim/maps';
import { blank, SECONDS, Tape, type Body } from './tape';

const track = trackOf(0);
const pose = (over: Partial<Pose> = {}): Pose & { gone?: boolean } => ({ x: track.x[0], y: 0, z: track.z[0], yaw: 0, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 0, nitroT: 0, boostT: 0, road: 0, ...over });

/** Along the road at one sample per 50 ms, from `from` to `to`. */
const drive = (tape: Tape, from: number, to: number): void => {
  for (let ms = from; ms <= to; ms += 50) {
    const i = Math.round(ms / 50);
    tape.note(ms, [pose({ x: track.x[i], y: track.y[i], z: track.z[i], speed: 20, drifting: ms >= 1000 }), pose({ x: track.x[i + 3], z: track.z[i + 3], yaw: ms % 100 ? 3.1 : -3.1 })], (n) => n === 1 && ms > 2000);
  }
};

describe('the tape', () => {
  it('gives back what everybody did at any moment', () => {
    const tape = new Tape(track, 2);
    drive(tape, 0, 3000);
    expect(tape.kept).toBe(false);
    tape.keep();
    expect(tape.kept).toBe(true);
    const b: Body = blank();
    tape.read(0, 525, b);
    expect(b.x).toBeCloseTo((track.x[10] + track.x[11]) / 2, 1);
    expect(b.z).toBeCloseTo((track.z[10] + track.z[11]) / 2, 1);
    expect(b.s).toBeCloseTo(10.5 * track.ds, 0);
    expect(b.speed).toBe(20);
    expect(b.drifting).toBe(false);
    tape.read(0, 1500, b);
    expect(b.drifting).toBe(true);
    // The short way round.
    tape.read(1, 525, b);
    expect(Math.abs(b.yaw)).toBeGreaterThan(3);
    expect(b.gone).toBe(false);
    tape.read(1, 2500, b);
    expect(b.gone).toBe(true);
  });

  it('remembers the last seconds only, in order', () => {
    const tape = new Tape(track, 2);
    drive(tape, 0, 30_000);
    tape.keep();
    expect(tape.to).toBe(30_000);
    expect(tape.from).toBeGreaterThanOrEqual(30_000 - SECONDS * 1000 - 100);
    expect(tape.from).toBeLessThanOrEqual(30_000 - SECONDS * 1000 + 100);
    const b = blank();
    tape.read(0, tape.from + 1000, b);
    const i = (tape.from + 1000) / 50;
    expect(b.x).toBeCloseTo(track.x[i], 3);
  });

  it('keeps what was kept while the race goes on, and stands still at its ends', () => {
    const tape = new Tape(track, 2);
    drive(tape, 0, 3000);
    tape.keep();
    drive(tape, 3050, 20_000);
    expect(tape.to).toBe(3000);
    const [a, b] = [blank(), blank()];
    tape.read(0, 9999, a);
    tape.read(0, 3000, b);
    expect(a.x).toBe(b.x);
    tape.read(0, -500, a);
    expect(a.x).toBeCloseTo(track.x[0], 5);
  });

  it('is asked twenty times a second at most', () => {
    const tape = new Tape(track, 1);
    for (let ms = 0; ms < 1000; ms += 8) tape.note(ms, [pose({ speed: ms })], () => false);
    tape.keep();
    expect(tape.length).toBeLessThanOrEqual(21);
    expect(tape.length).toBeGreaterThanOrEqual(17);
  });

  it('does not slide across the map when somebody is put back on the road', () => {
    const tape = new Tape(track, 1);
    tape.note(0, [pose({ x: 0 })], () => false);
    tape.note(50, [pose({ x: 80 })], () => false);
    tape.keep();
    const b = blank();
    tape.read(0, 25, b);
    expect(b.x === 0 || b.x === 80).toBe(true);
  });
});
