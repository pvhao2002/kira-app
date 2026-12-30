import type { Pose } from '../sim/car';
import { clamp, lerp, wrapAngle } from '../sim/math';
import { locate, type Spot, type Track } from '../sim/track';

/** How far back it remembers. */
export const SECONDS = 9;
const EVERY_MS = 50;
const FRAMES = (SECONDS * 1000) / EVERY_MS + 1;
/** x y z yaw dir speed steer vy road nitro boost spin flags sample */
const FIELDS = 14;
const FLAG = { AIR: 1, DRIFT: 2, LEFT: 4, GONE: 8 } as const;
/** Nobody gets this far between two notes: they were put somewhere else. */
const LEAP = 12;

/** A vehicle as it was, and where on the road. */
export interface Body extends Pose {
  spinT: number;
  i: number;
  s: number;
  d: number;
  gone: boolean;
}

export const blank = (): Body => ({
  x: 0, y: 0, z: 0, yaw: 0, dir: 0, speed: 0, steer: 0, vy: 0, airborne: false, drifting: false, driftSide: 0, nitroT: 0, boostT: 0, road: 0, spinT: 0, i: 0, s: 0, d: 0, gone: false,
});

/** Writes down where everybody is, over and over the same few seconds, and keeps a copy of those worth showing. */
export class Tape {
  /** Race time of the first and the last picture that was kept. */
  from = 0;
  to = 0;
  length = 0;
  private readonly size: number;
  private readonly ring: Float32Array;
  private readonly times = new Float64Array(FRAMES);
  private readonly copy: Float32Array;
  private readonly copied = new Float64Array(FRAMES);
  private head = 0;
  private count = 0;
  private last = -Infinity;
  private readonly spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };

  constructor(private readonly track: Track, readonly cars: number) {
    this.size = cars * FIELDS;
    this.ring = new Float32Array(FRAMES * this.size);
    this.copy = new Float32Array(FRAMES * this.size);
  }

  get kept(): boolean {
    return this.length > 0;
  }

  /** May be called with every picture; it takes what it needs. */
  note(ms: number, bodies: readonly Pose[], gone: (n: number) => boolean): void {
    if (ms - this.last < EVERY_MS - 2) return;
    this.last = ms;
    const { ring, head, size } = this;
    this.times[head] = ms;
    for (let n = 0; n < bodies.length; n++) {
      const b = bodies[n] as Pose & { i?: number };
      let at = head * size + n * FIELDS;
      ring[at++] = b.x;
      ring[at++] = b.y;
      ring[at++] = b.z;
      ring[at++] = b.yaw;
      ring[at++] = b.dir;
      ring[at++] = b.speed;
      ring[at++] = b.steer;
      ring[at++] = b.vy;
      ring[at++] = b.road;
      ring[at++] = b.nitroT;
      ring[at++] = b.boostT;
      ring[at++] = b.spinT ?? 0;
      ring[at++] = (b.airborne ? FLAG.AIR : 0) | (b.drifting ? FLAG.DRIFT : 0) | (b.driftSide < 0 ? FLAG.LEFT : 0) | (gone(n) ? FLAG.GONE : 0);
      ring[at] = b.i ?? -1;
    }
    this.head = (head + 1) % FRAMES;
    this.count = Math.min(FRAMES, this.count + 1);
  }

  /** What is on it now stays, whatever comes after. */
  keep(): void {
    const { ring, copy, times, copied, count, size } = this;
    const first = (this.head - count + FRAMES) % FRAMES;
    const tail = Math.min(count, FRAMES - first);
    copy.set(ring.subarray(first * size, (first + tail) * size));
    copy.set(ring.subarray(0, (count - tail) * size), tail * size);
    for (let i = 0; i < count; i++) copied[i] = times[(first + i) % FRAMES];
    this.length = count;
    this.from = copied[0];
    this.to = copied[count - 1];
  }

  /** Vehicle `n` at race time `ms` of what was kept. */
  read(n: number, ms: number, out: Body): void {
    const { copy, copied, length, size } = this;
    let lo = 0;
    let hi = length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (copied[mid] <= ms) lo = mid;
      else hi = mid;
    }
    const at = (k: number): number => clamp(k, 0, length - 1) * size + n * FIELDS;
    const [a, b] = [at(lo), at(hi)];
    let f = hi === lo ? 0 : clamp((ms - copied[lo]) / (copied[hi] - copied[lo]), 0, 1);
    const near = (p: number, q: number): boolean => Math.abs(copy[p] - copy[q]) + Math.abs(copy[p + 2] - copy[q + 2]) < LEAP;
    if (!near(a, b)) f = Math.round(f);
    // A curve through four notes: in slow motion one would see the corners.
    const [before, after] = [near(at(lo - 1), a) ? at(lo - 1) : a, near(b, at(hi + 1)) ? at(hi + 1) : b];
    const smooth = (k: number): number => {
      const [p0, p1, p2, p3] = [copy[before + k], copy[a + k], copy[b + k], copy[after + k]];
      const [m1, m2] = [before === a ? p2 - p1 : (p2 - p0) / 2, after === b ? p2 - p1 : (p3 - p1) / 2];
      return p1 + f * (m1 + f * (3 * (p2 - p1) - 2 * m1 - m2 + f * (m1 + m2 - 2 * (p2 - p1))));
    };
    const turn = (k: number): number => copy[a + k] + wrapAngle(copy[b + k] - copy[a + k]) * f;
    const between = (k: number): number => lerp(copy[a + k], copy[b + k], f);
    out.x = smooth(0);
    out.y = smooth(1);
    out.z = smooth(2);
    out.yaw = wrapAngle(turn(3));
    out.dir = wrapAngle(turn(4));
    out.speed = between(5);
    out.steer = between(6);
    out.vy = between(7);
    out.road = between(8);
    out.nitroT = between(9);
    out.boostT = between(10);
    out.spinT = copy[b + 11] > copy[a + 11] ? copy[a + 11] : between(11);
    const flags = copy[a + 12];
    out.airborne = (flags & FLAG.AIR) !== 0;
    out.drifting = (flags & FLAG.DRIFT) !== 0;
    out.driftSide = flags & FLAG.LEFT ? -1 : out.drifting ? 1 : 0;
    out.gone = (flags & FLAG.GONE) !== 0;
    this.find(copy[a + 13], out);
  }

  /** Where on the road that is. Cars of other people do not know it themselves. */
  private find(i: number, out: Body): void {
    const { track, spot } = this;
    if (i < 0) {
      i = out.i;
      let best = Infinity;
      for (let k = 0; k < track.n; k += 8) {
        const q = (track.x[k] - out.x) ** 2 + (track.z[k] - out.z) ** 2 + (track.y[k] - out.y) ** 2 * 9;
        if (q < best) [best, i] = [q, k];
      }
    }
    locate(track, out.x, out.z, i, spot);
    out.i = spot.i;
    out.s = spot.s;
    out.d = spot.d;
  }
}
