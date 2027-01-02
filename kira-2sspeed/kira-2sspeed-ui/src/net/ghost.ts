import type { Pose } from '../sim/car';
import { clamp, lerp, wrapAngle } from '../sim/math';
import { locate, metres, progressAt, type Spot, type Track } from '../sim/track';
import { FLAG, flagsOf } from './frames';

/** One place every tenth of a second; the layout is in docs/protocol.md. */
const EVERY_MS = 100;
const ORIGIN_BYTES = 12;
const PLACE_BYTES = 10;
/** Ten minutes. */
const MOST = 6000;
/** Fewer than this is no race. */
const LEAST = 20;
/** Metres from the edge of the road that no vehicle ever gets to. */
const ASTRAY = 30;

const cm = (m: number): number => Math.round(m * 100);

/** Writes down where the own vehicle was, for `Ghost` to drive it again. */
export class Recorder {
  /** The race went on for longer than can be kept. */
  full = false;
  private readonly data = new DataView(new ArrayBuffer(ORIGIN_BYTES + MOST * PLACE_BYTES));
  private count = 0;
  /** What the reader will have added up so far, so rounding never piles up. */
  private readonly sum = { x: 0, y: 0, z: 0 };
  private readonly before = { ms: -Infinity, x: 0, y: 0, z: 0, yaw: 0 };

  /** Call after every step of the vehicle. */
  note(p: Pose, raceMs: number): void {
    const { before: b } = this;
    // Exactly at the tenth of a second, which lies between two steps.
    for (let at = this.count * EVERY_MS; at <= raceMs && !this.full; at = this.count * EVERY_MS) {
      const f = b.ms === -Infinity ? 1 : clamp((at - b.ms) / (raceMs - b.ms), 0, 1);
      this.write(lerp(b.x, p.x, f), lerp(b.y, p.y, f), lerp(b.z, p.z, f), b.yaw + wrapAngle(p.yaw - b.yaw) * f, flagsOf(p), p.steer);
    }
    b.ms = raceMs;
    b.x = p.x;
    b.y = p.y;
    b.z = p.z;
    b.yaw = p.yaw;
  }

  private write(x: number, y: number, z: number, yaw: number, flags: number, steer: number): void {
    const { data, sum } = this;
    if (this.count === MOST) {
      this.full = true;
      return;
    }
    if (this.count === 0) {
      data.setInt32(0, (sum.x = cm(x)), true);
      data.setInt32(4, (sum.y = cm(y)), true);
      data.setInt32(8, (sum.z = cm(z)), true);
    }
    const at = ORIGIN_BYTES + this.count++ * PLACE_BYTES;
    const near = (v: number): number => clamp(v, -32_767, 32_767);
    const [dx, dy, dz] = [near(cm(x) - sum.x), near(cm(y) - sum.y), near(cm(z) - sum.z)];
    data.setInt16(at, dx, true);
    data.setInt16(at + 2, dy, true);
    data.setInt16(at + 4, dz, true);
    sum.x += dx;
    sum.y += dy;
    sum.z += dz;
    data.setInt16(at + 6, Math.round(wrapAngle(yaw) * 10_000), true);
    data.setUint8(at + 8, flags);
    data.setInt8(at + 9, Math.round(clamp(steer, -1, 1) * 100));
  }

  path(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.data.buffer, 0, ORIGIN_BYTES + this.count * PLACE_BYTES).slice();
  }
}

/** A vehicle that repeats a recorded run. Nothing touches it and it waits for nobody. */
export class Ghost implements Pose {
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
  progress = 0;
  /** Metres along the lap and to the right of the middle line. */
  s = 0;
  d = 0;
  /** The recording has ended. */
  over = false;

  /** Null when the path is broken, or belongs to another road. */
  static of(track: Track, path: Uint8Array): Ghost | null {
    const n = (path.length - ORIGIN_BYTES) / PLACE_BYTES;
    if (!Number.isInteger(n) || n < LEAST || n > MOST) return null;
    const data = new DataView(path.buffer, path.byteOffset, path.byteLength);
    const g = new Ghost(track, n);
    const at = [data.getInt32(0, true), data.getInt32(4, true), data.getInt32(8, true)];
    const spot: Spot = { i: Math.floor(track.start / track.ds), s: 0, d: 0, y: 0, slope: 0, over: 0 };
    let near = 0;
    for (let k = 0; k < n; k++) {
      const from = ORIGIN_BYTES + k * PLACE_BYTES;
      for (let c = 0; c < 3; c++) at[c] += data.getInt16(from + c * 2, true);
      const p = g.places;
      p.x[k] = at[0] / 100;
      p.y[k] = at[1] / 100;
      p.z[k] = at[2] / 100;
      p.yaw[k] = data.getInt16(from + 6, true) / 10_000;
      p.flags[k] = data.getUint8(from + 8);
      p.steer[k] = data.getInt8(from + 9) / 100;
      locate(track, p.x[k], p.z[k], spot.i, spot);
      if (Math.abs(spot.d) > track.hw[spot.i] + ASTRAY) return null;
      near = p.progress[k] = progressAt(track, spot.s, near);
      p.d[k] = spot.d;
      p.road[k] = spot.y;
      p.slope[k] = spot.slope;
    }
    g.measure();
    g.step(0);
    return g;
  }

  private readonly places: Record<'x' | 'y' | 'z' | 'yaw' | 'steer' | 'progress' | 'd' | 'road' | 'slope' | 'speed' | 'dir', Float32Array> & { flags: Uint8Array };

  private constructor(private readonly track: Track, private readonly count: number) {
    const list = (): Float32Array => new Float32Array(count);
    this.places = { x: list(), y: list(), z: list(), yaw: list(), steer: list(), progress: list(), d: list(), road: list(), slope: list(), speed: list(), dir: list(), flags: new Uint8Array(count) };
  }

  /** Speed and direction at every place, from the places before and after it. */
  private measure(): void {
    const { places: p, count: n } = this;
    for (let k = 0; k < n; k++) {
      const [a, b] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
      const dx = p.x[b] - p.x[a];
      const dz = p.z[b] - p.z[a];
      const v = (Math.hypot(dx, dz) * 1000) / ((b - a) * EVERY_MS);
      p.speed[k] = v;
      p.dir[k] = v > 1 ? Math.atan2(dx, dz) : p.yaw[k];
    }
  }

  /** Race time at which it was that far, `Infinity` if it never was. */
  when(progress: number): number {
    const { places: { progress: p }, count: n } = this;
    let [a, b] = [0, n - 1];
    if (progress > p[b]) return Infinity;
    while (a < b) {
      const m = (a + b) >> 1;
      if (p[m] < progress) a = m + 1;
      else b = m;
    }
    if (a === 0) return 0;
    const way = p[a] - p[a - 1];
    return (a - 1 + (way > 0 ? clamp((progress - p[a - 1]) / way, 0, 1) : 1)) * EVERY_MS;
  }

  step(raceMs: number): void {
    const { places: p, count: n, track } = this;
    const at = clamp(raceMs / EVERY_MS, 0, n - 1);
    const i = Math.min(Math.floor(at), n - 2);
    const f = at - i;
    const waiting = raceMs <= 0;
    this.over = raceMs > (n - 1) * EVERY_MS;
    this.x = lerp(p.x[i], p.x[i + 1], f);
    this.y = lerp(p.y[i], p.y[i + 1], f);
    this.z = lerp(p.z[i], p.z[i + 1], f);
    this.yaw = p.yaw[i] + wrapAngle(p.yaw[i + 1] - p.yaw[i]) * f;
    this.dir = waiting ? this.yaw : p.dir[i] + wrapAngle(p.dir[i + 1] - p.dir[i]) * f;
    this.speed = waiting ? 0 : lerp(p.speed[i], p.speed[i + 1], f);
    this.steer = lerp(p.steer[i], p.steer[i + 1], f);
    this.progress = lerp(p.progress[i], p.progress[i + 1], f);
    this.s = metres(track, track.start + this.progress * track.span);
    this.d = lerp(p.d[i], p.d[i + 1], f);
    this.road = lerp(p.road[i], p.road[i + 1], f);
    const flags = p.flags[i];
    this.drifting = (flags & FLAG.DRIFT) !== 0;
    this.driftSide = flags & FLAG.LEFT ? 1 : -1;
    this.airborne = (flags & FLAG.AIR) !== 0;
    this.nitroT = flags & FLAG.NITRO ? 1 : 0;
    this.boostT = flags & FLAG.BOOST ? 1 : 0;
    this.vy = this.airborne ? ((p.y[i + 1] - p.y[i]) * 1000) / EVERY_MS : p.slope[i] * this.speed;
  }
}
