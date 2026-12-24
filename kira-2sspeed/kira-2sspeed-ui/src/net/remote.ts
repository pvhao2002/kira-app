import type { Pose } from '../sim/car';
import { clamp, damp, wrapAngle } from '../sim/math';
import { locate, type Spot, type Track } from '../sim/track';
import { FLAG, type CarState } from './frames';

/** Longest stretch of silence that is filled with a guess. */
const GUESS_MS = 300;
/** Beyond this the car is set down at its new place instead of sliding there. */
const JUMP = 12;

/**
 * Another player's car. States arrive 20 times a second and are already a tenth of a second old, so the car is drawn
 * where it must be by now: last position plus speed and curve times age. What a new state corrects fades in, so
 * nothing twitches. Drawing it in the past instead would be smoother still, but then who is ahead on the screen and in
 * the result would not agree.
 */
export class RemoteCar implements Pose {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  dir = 0;
  speed = 0;
  steer = 0;
  vy = 0;
  airborne = false;
  drifting = false;
  driftSide = 1;
  nitroT = 0;
  boostT = 0;
  road = 0;
  /** Laps, as of now. */
  progress = 0;

  private at = -1;
  private readonly p = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, progress: 0 };
  /** Changes per second, from the last two states. */
  private readonly rate = { ax: 0, az: 0, y: 0, yaw: 0 };
  /** What is still to be corrected of an earlier guess. */
  private readonly off = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0 };

  constructor(private readonly track: Track) {}

  /** Metres along the lap and to the right of the middle line. */
  get s(): number {
    return this.spot.s;
  }

  get d(): number {
    return this.spot.d;
  }

  /** Stands on the grid until the first state arrives. */
  place(x: number, y: number, z: number, yaw: number, progress: number): void {
    Object.assign(this, { x, y, z, yaw, dir: yaw, progress, road: y });
    Object.assign(this.p, { x, y, z, yaw, progress });
    this.findRoad();
  }

  /** The road may be anywhere after a jump, so look along the whole lap once. */
  private findRoad(): void {
    const t = this.track;
    const near = clamp(this.p.progress - Math.floor(this.p.progress), 0, 1);
    this.spot.i = Math.floor(near * t.n) % t.n;
  }

  receive(s: Readonly<CarState>, raceMs: number): void {
    if (s.raceMs <= this.at) return;
    const { p, rate, off } = this;
    const dt = (s.raceMs - this.at) / 1000;
    const known = this.at >= 0;
    // Where the old guess has the car right now; the difference to the new one is what has to fade.
    const old = known ? this.age(raceMs) : 0;
    const x = this.guessX(old) + off.x;
    const z = this.guessZ(old) + off.z;
    const y = p.y + rate.y * old + off.y;
    const yaw = p.yaw + rate.yaw * old + off.yaw;
    if (known && dt < 0.4) {
      rate.ax = (s.vx - p.vx) / dt;
      rate.az = (s.vz - p.vz) / dt;
      rate.y = (s.y - p.y) / dt;
      rate.yaw = wrapAngle(s.yaw - p.yaw) / dt;
    } else {
      rate.ax = rate.az = rate.y = rate.yaw = 0;
    }
    p.x = s.x;
    p.y = s.y;
    p.z = s.z;
    p.vx = s.vx;
    p.vz = s.vz;
    p.yaw = s.yaw;
    p.progress = s.progress;
    this.at = s.raceMs;
    this.steer = s.steer;
    this.drifting = (s.flags & FLAG.DRIFT) !== 0;
    this.driftSide = s.flags & FLAG.LEFT ? 1 : -1;
    this.airborne = (s.flags & FLAG.AIR) !== 0;
    this.nitroT = s.flags & FLAG.NITRO ? 1 : 0;
    this.boostT = s.flags & FLAG.BOOST ? 1 : 0;

    const age = this.age(raceMs);
    off.x = x - this.guessX(age);
    off.z = z - this.guessZ(age);
    off.y = y - (p.y + rate.y * age);
    off.yaw = wrapAngle(yaw - (p.yaw + rate.yaw * age));
    if (Math.hypot(off.x, off.z) > JUMP) {
      off.x = off.y = off.z = off.yaw = 0;
      this.findRoad();
    }
  }

  private age(raceMs: number): number {
    return clamp(raceMs - this.at, 0, GUESS_MS) / 1000;
  }

  private guessX(age: number): number {
    return this.p.x + this.p.vx * age + 0.5 * this.rate.ax * age * age;
  }

  private guessZ(age: number): number {
    return this.p.z + this.p.vz * age + 0.5 * this.rate.az * age * age;
  }

  step(dt: number, raceMs: number): void {
    if (this.at < 0) return;
    const { p, rate, off, spot, track } = this;
    const age = this.age(raceMs);
    const fade = 1 - damp(9, dt);
    off.x *= fade;
    off.y *= fade;
    off.z *= fade;
    off.yaw *= fade;
    this.x = this.guessX(age) + off.x;
    this.z = this.guessZ(age) + off.z;
    this.yaw = p.yaw + rate.yaw * age + off.yaw;
    const vx = p.vx + rate.ax * age;
    const vz = p.vz + rate.az * age;
    const silent = raceMs - this.at > GUESS_MS;
    const speed = silent ? 0 : Math.hypot(vx, vz);
    this.speed += (speed - this.speed) * (silent ? damp(4, dt) : 1);
    if (speed > 1) this.dir = Math.atan2(vx, vz);
    else this.dir = this.yaw;

    locate(track, this.x, this.z, spot.i, spot);
    this.road = spot.y;
    this.vy = this.airborne ? rate.y : spot.slope * this.speed;
    this.y = this.airborne ? Math.max(spot.y, p.y + rate.y * age + off.y) : spot.y;
    // The reported distance, brought up to where the car stands now.
    const ahead = spot.s / track.length - (p.progress - Math.floor(p.progress));
    this.progress = p.progress + ahead - Math.round(ahead);
  }
}
