import type { Pose } from './car';
import { STREAM, type Body, type Traffic } from './traffic';

/** Metres between two vehicles that count as narrow, and how many metres per second faster one has to be. */
const [NARROW, BRISK] = [1, 8];
/** Points for every metre per second between the two. */
const POINTS = 3;
/** The most a chain multiplies by, and the seconds until it is forgotten. */
export const CHAIN = 5;
export const KEEP = 3;
/** For getting to the finish. */
export const BONUS = 500;
/** Nobody further away than this has to be looked at. */
const NEAR = 16;
/** Paint may be scratched without anybody falling. */
const FORGIVEN = 0.12;

type Me = Pick<Pose, 'x' | 'y' | 'z' | 'yaw' | 'dir' | 'speed'> & { s: number; axle: number; radius: number };

/** Points for squeezing past other people. The service works out how many there can be at most: `store/Run.java`. */
export class Rush {
  total = 0;
  times = 1;
  /** Seconds until the chain is forgotten. */
  left = 0;
  /** The last one: how many metres there were, and what it was worth. */
  gap = 0;
  gained = 0;
  /** How many there were. */
  count = 0;
  /** Whom it was, or whom the crash was with. */
  who = -1;
  private links = 0;
  /** While beside somebody: the narrowest it was, and how fast. */
  private readonly closest: Float32Array;
  private readonly pace: Float32Array;
  private readonly body: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };

  constructor(private readonly traffic: Pick<Traffic, 'count' | 'kind' | 'track' | 'along' | 'at'>) {
    this.closest = new Float32Array(traffic.count).fill(Infinity);
    this.pace = new Float32Array(traffic.count);
  }

  step(dt: number, ms: number, me: Me): 'crash' | 'near' | null {
    const { traffic, closest, pace, body: b } = this;
    const { track: { open, length } } = traffic;
    if (this.left > 0 && (this.left -= dt) <= 0) this.wall();
    let what: 'near' | null = null;
    for (let j = 0; j < traffic.count; j++) {
      let ds = traffic.along(j, ms) - me.s;
      if (!open) ds -= Math.round(ds / length) * length;
      const { wide, long } = STREAM[traffic.kind[j]];
      if (Math.abs(ds) > NEAR) {
        closest[j] = Infinity;
        continue;
      }
      traffic.at(j, ms, b);
      if (Math.abs(b.y - me.y) > 1.8) continue;
      const [sin, cos] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      let far = Infinity;
      let beside = false;
      // The own vehicle is two circles, the other one a box.
      for (let k = -1; k <= 1; k += 2) {
        const dx = me.x + Math.sin(me.yaw) * me.axle * k - b.x;
        const dz = me.z + Math.cos(me.yaw) * me.axle * k - b.z;
        const along = Math.abs(dx * sin + dz * cos) - long;
        const across = Math.abs(dx * cos - dz * sin) - wide;
        if (Math.hypot(Math.max(0, along), Math.max(0, across)) + Math.min(0, Math.max(along, across)) < me.radius - FORGIVEN) {
          this.who = j;
          return 'crash';
        }
        if (along > me.radius) continue;
        beside = true;
        far = Math.min(far, across - me.radius);
      }
      if (beside) {
        if (far >= closest[j]) continue;
        closest[j] = far;
        pace[j] = Math.hypot(Math.sin(me.dir) * me.speed - sin * b.speed, Math.cos(me.dir) * me.speed - cos * b.speed);
      } else {
        const narrow = closest[j];
        closest[j] = Infinity;
        if (narrow > NARROW || pace[j] < BRISK) continue;
        this.gap = Math.max(0, narrow);
        this.who = j;
        this.times = Math.min(CHAIN, ++this.links);
        this.left = KEEP;
        this.gained = Math.round(POINTS * pace[j] * this.times);
        this.total += this.gained;
        this.count++;
        what = 'near';
      }
    }
    return what;
  }

  /** Whether it touches somebody, once nothing counts any more. */
  beside(ms: number, me: Me): boolean {
    const { total, count, left, times, links } = this;
    const what = this.step(0, ms, me);
    Object.assign(this, { total, count, left, times, links });
    return what === 'crash';
  }

  /** The chain is gone, the points are not. */
  wall(): void {
    this.links = this.left = 0;
    this.times = 1;
  }

  /** At the finish. */
  home(): void {
    this.total += BONUS;
  }
}
