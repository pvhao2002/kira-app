import { clamp, lerp, smoothstep } from '../sim/math';
import { metres, sample, type Track } from '../sim/track';
import type { Body } from './tape';

/** Where the camera is, what it looks at, and how wide, in degrees from top to bottom. */
export interface View {
  x: number;
  y: number;
  z: number;
  ax: number;
  ay: number;
  az: number;
  fov: number;
}

type Shot = 'beside' | 'kerb' | 'slow' | 'chase' | 'last';

/** Seconds of the clip. The music has a beat every half of one. */
const [BEFORE, SLOW, AFTER, CARD] = [4, 2, 2, 2];
const SLOWED = 0.35;
/** Metres from the edge of the road at least, where nothing stands. */
const EDGE = 0.5;

/** The clip as a film director would write it down: when which second of the race is shown, and from where. */
export class Script {
  readonly seconds: number;
  /** How fast the race goes while it is slowed down. */
  readonly slowed = SLOWED;
  /** When the card with the name begins. */
  readonly card: number;
  /** When the picture changes. */
  readonly cuts: number[];
  private readonly before: number;
  private readonly start: number;
  private readonly shots: { at: number; kind: Shot }[];
  /** For the camera at the kerb: where it stands. */
  private stand = 0;
  private standing = false;

  /** `from`, `to`: what there is of the race, ms; `peak`: what it is about. */
  constructor(from: number, private readonly to: number, peak: number) {
    const slow = SLOW * SLOWED * 500;
    this.before = clamp(Math.floor((peak - slow - from) / 500) / 2, 1, BEFORE);
    this.start = Math.max(from, peak - slow - this.before * 1000);
    const { before } = this;
    this.shots = [{ at: 0, kind: 'beside' }, { at: before, kind: 'slow' }, { at: before + SLOW, kind: 'chase' }, { at: before + SLOW + AFTER, kind: 'last' }];
    if (before >= 2) this.shots.splice(1, 0, { at: Math.floor(before) / 2, kind: 'kerb' });
    this.cuts = this.shots.map((s) => s.at);
    this.card = before + SLOW + AFTER;
    this.seconds = this.card + CARD;
  }

  /** Race time shown at `t` seconds of the clip. */
  race(t: number): number {
    const { before, start, to } = this;
    const slow = clamp(t - before, 0, SLOW);
    const plain = clamp(t, 0, before) + Math.max(0, t - before - SLOW);
    return Math.min(to, start + (plain + slow * SLOWED) * 1000);
  }

  /** When it slows down. */
  get slowAt(): number {
    return this.before;
  }

  isSlow(t: number): boolean {
    return t >= this.before && t < this.before + SLOW;
  }

  look(track: Track, b: Body, t: number, out: View): void {
    const { shots } = this;
    let k = shots.length - 1;
    while (k > 0 && t < shots[k].at) k--;
    const { at, kind } = shots[k];
    const long = (shots[k + 1]?.at ?? this.seconds) - at;
    const u = clamp((t - at) / long, 0, 1);
    if (kind !== 'kerb') this.standing = false;
    // Towards the side of the road that has more room.
    const side = b.d > 0 ? -1 : 1;
    let [ahead, d, high, up, fov] = [0, 0, 0, 0.75, 52];
    switch (kind) {
      case 'beside':
        [ahead, d, high, fov] = [lerp(-5.2, 2.6, smoothstep(0, 1, u)), b.d + side * 3.3, lerp(1.6, 1, u), 60];
        break;
      case 'kerb':
        if (!this.standing) {
          this.standing = true;
          this.stand = b.s + Math.max(8, b.speed * long * 0.6);
        }
        [d, high, fov] = [side * 99, 1.1, 40];
        break;
      case 'slow':
        [ahead, d, high, fov] = [Math.cos(lerp(0.35, 1.5, u)) * 5.4, b.d + side * Math.sin(lerp(0.35, 1.5, u)) * 4.4, lerp(0.55, 1.25, u), 46];
        break;
      case 'chase':
        [ahead, d, high, up, fov] = [-6.4, b.d * 0.75, 2.1, 1.0, 60];
        break;
      case 'last':
        [ahead, d, high, up, fov] = [lerp(4.6, 6.2, u), b.d + side * lerp(2.2, 1.2, u), 0.8, 0.2, 50];
        break;
    }
    this.put(track, kind === 'kerb' ? this.stand : b.s + ahead, d, high, out);
    out.ax = b.x;
    out.ay = b.y + up;
    out.az = b.z;
    out.fov = fov;
    if (kind === 'kerb') out.fov = clamp((2 * Math.atan(4.4 / Math.max(5, Math.hypot(b.x - out.x, b.z - out.z))) * 180) / Math.PI, 20, 62);
  }

  /** On the road `s` metres along it, `d` to the right of its middle, but never off it. */
  private put(track: Track, s: number, d: number, high: number, out: View): void {
    const at = metres(track, s) / track.ds;
    const i = sample(track, Math.floor(at));
    const j = sample(track, i + 1);
    const f = clamp(at - Math.floor(at), 0, 1);
    const wide = Math.min(track.hw[i], track.hw[j]) - EDGE;
    const side = clamp(d, -wide, wide);
    const [tx, tz] = [lerp(track.tx[i], track.tx[j], f), lerp(track.tz[i], track.tz[j], f)];
    out.x = lerp(track.x[i], track.x[j], f) - tz * side;
    out.y = lerp(track.y[i], track.y[j], f) + high;
    out.z = lerp(track.z[i], track.z[j], f) + tx * side;
  }
}
