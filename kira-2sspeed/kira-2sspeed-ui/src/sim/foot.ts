import type { StreetHead } from '../art/load';
import { floorAt, inLane } from '../view/pavement';
import { clamp, damp, wrapAngle } from './math';
import { locate, metres, sample, type Spot, type Track } from './track';

/** Metres per second. */
export const WALK = 1.45;
export const RUN = 4.3;
/** Upwards at the start of a leap, and how it is pulled down again: 0.45 m high. */
const [LEAP, GRAVITY] = [3.1, 10.7];
/** Metres one stays away from the walls of the houses, and may go into a side street. */
const GAP = 0.3;
const LANE = 13;
/** Metres one steps aside for something in the way, and has to walk before them at the beginning. */
const ASIDE = 1.7;
const VIEW = 6;
/** A step no longer than this never jumps over something thin. */
const STEP = 0.08;

/** Where to: a direction in the world, 1 long at most. */
export interface Want {
  x: number;
  z: number;
  run: boolean;
  leap: boolean;
}

/** Somebody on foot, moved by the player. */
export class Foot {
  x = 0;
  /** Soles, and the ground under them. */
  y = 0;
  floor = 0;
  z = 0;
  yaw = 0;
  /** Metres per second over the ground. */
  speed = 0;
  /** Metres walked in all: the feet move by it. */
  way = 0;
  s = 0;
  d = 0;
  /** The sample of the road. */
  i = 0;
  /** Upwards; 0 on the ground. */
  private rise = 0;
  private vx = 0;
  private vz = 0;
  private readonly spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };

  /** `blocks`: whether something is in the way there. */
  constructor(private readonly track: Track, private readonly head: Pick<StreetHead, 'lanes' | 'pave'>, private readonly blocks: (x: number, z: number) => boolean) {}

  get flying(): boolean {
    return this.y > this.floor + 0.02 || this.rise > 0;
  }

  /** Puts them `s` metres along the road, as near to `d` metres right of its middle as there is room. True if the way before them is free. */
  place(s: number, d: number, ahead = true): boolean {
    const { track: t } = this;
    this.i = sample(t, Math.round(metres(t, s) / t.ds));
    const { i } = this;
    const [ax, az] = ahead ? [t.tx[i], t.tz[i]] : [-t.tx[i], -t.tz[i]];
    /** Outwards from where they were meant to be, to the first spot with so many metres to walk before it. */
    const find = (clear: number, tries: number): boolean => {
      for (let far = 0; far < tries; far++) {
        for (const side of far ? [1, -1] : [1]) {
          for (const on of [0, 1, -1, 2, -2]) {
            const e = d + side * far * 0.25;
            const [x, z] = [t.x[i] - t.tz[i] * e + t.tx[i] * on, t.z[i] + t.tx[i] * e + t.tz[i] * on];
            let free = true;
            for (let m = 0; free && m <= clear; m += 0.4) free = this.free(x + ax * m, z + az * m);
            if (!free) continue;
            this.x = x;
            this.z = z;
            return true;
          }
        }
      }
      return false;
    };
    // Not behind a tree or a parked car, where the first step would be the last.
    const open = find(VIEW, 13);
    if (!open) find(0, 60);
    this.yaw = Math.atan2(t.tx[i], t.tz[i]) + (ahead ? 0 : Math.PI);
    this.vx = this.vz = this.speed = this.rise = 0;
    this.stand();
    this.y = this.floor;
    return open;
  }

  /** So many metres straight on at once, where the way is free. */
  skip(m: number): void {
    this.x += Math.sin(this.yaw) * m;
    this.z += Math.cos(this.yaw) * m;
    this.stand();
    this.y = this.floor;
  }

  private stand(): void {
    const { track, spot } = this;
    locate(track, this.x, this.z, this.i, spot);
    this.i = spot.i;
    this.s = spot.s;
    this.d = spot.d;
    this.floor = spot.y + floorAt(track, this.head, this.x, this.z, spot.s);
  }

  /** Whether somebody may be there. */
  private free(x: number, z: number): boolean {
    const { track: t, head, spot } = this;
    locate(t, x, z, this.i, spot);
    if (t.open && (spot.s < 2 || spot.s > t.length - 2)) return false;
    const past = Math.abs(spot.d) - t.hw[spot.i] - head.pave;
    if (past > -GAP) {
      const side = Math.sign(spot.d);
      if (past > LANE || !inLane(head, side, spot.s - 0.5) || !inLane(head, side, spot.s + 0.5)) return false;
    }
    return !this.blocks(x, z);
  }

  /** Height of the ground there, for a camera; null inside of houses. Things do not count. */
  over = (x: number, z: number): number | null => {
    const { track: t, head, spot } = this;
    locate(t, x, z, this.i, spot);
    const past = Math.abs(spot.d) - t.hw[spot.i] - head.pave;
    if (past > -GAP * 0.6 && (past > LANE || !inLane(head, Math.sign(spot.d), spot.s))) return null;
    return spot.y + floorAt(t, head, x, z, spot.s);
  };

  private go(dx: number, dz: number): void {
    const { x, z } = this;
    // Whoever got caught in something may always walk out of it.
    if (this.free(x + dx, z + dz) || !this.free(x, z)) {
      this.x += dx;
      this.z += dz;
      return;
    }
    // Along whatever is there: the direction closest to the one wanted.
    const [far, yaw] = [Math.hypot(dx, dz), Math.atan2(dx, dz)];
    for (const off of [0.35, 0.7, 1.05, 1.35]) {
      for (const side of [1, -1]) {
        const a = yaw + side * off;
        const l = far * Math.cos(off);
        const [ax, az] = [Math.sin(a) * l, Math.cos(a) * l];
        if (!this.free(x + ax, z + az)) continue;
        this.x += ax;
        this.z += az;
        return;
      }
    }
    // Straight into a trunk or a parked car: round it by the shorter way. A wall is too long for that.
    const [fx, fz] = [dx / far, dz / far];
    const open = [true, true];
    for (let w = STEP; w < ASIDE; w += STEP) {
      for (const n of [0, 1]) {
        const side = n ? -1 : 1;
        const [ax, az] = [fz * side, -fx * side];
        open[n] &&= this.free(x + ax * w, z + az * w);
        if (!open[n] || !this.free(x + ax * w + fx * 0.4, z + az * w + fz * 0.4)) continue;
        this.x += ax * far;
        this.z += az * far;
        return;
      }
    }
  }

  step(dt: number, want: Want): void {
    const much = Math.min(1, Math.hypot(want.x, want.z));
    const fast = want.run ? RUN : WALK;
    // In the air one keeps going.
    const ease = this.flying ? 0 : damp(much ? 9 : 14, dt);
    this.vx += (want.x * fast - this.vx) * ease;
    this.vz += (want.z * fast - this.vz) * ease;
    const [fromX, fromZ] = [this.x, this.z];
    const far = Math.hypot(this.vx, this.vz) * dt;
    const parts = Math.ceil(far / STEP);
    for (let n = 0; n < parts; n++) this.go((this.vx * dt) / parts, (this.vz * dt) / parts);
    const gone = Math.hypot(this.x - fromX, this.z - fromZ);
    this.speed = dt > 0 ? gone / dt : 0;
    this.way += gone;
    if (much > 0.05) this.yaw = wrapAngle(this.yaw + wrapAngle(Math.atan2(want.x, want.z) - this.yaw) * damp(11, dt));

    const before = this.y - this.floor;
    this.stand();
    if (want.leap && !this.flying) this.rise = LEAP;
    if (this.rise || before > 0.02) {
      this.rise -= GRAVITY * dt;
      this.y += this.rise * dt;
      if (this.y <= this.floor && this.rise <= 0) {
        this.y = this.floor;
        this.rise = 0;
      }
    } else {
      // Up and down a kerb in a tenth of a second.
      this.y += clamp(this.floor - this.y, -2.6 * dt - Math.abs(this.floor - this.y) * 0.2, 2.6 * dt + Math.abs(this.floor - this.y) * 0.2);
    }
  }
}
