import { clamp, damp, lerp, rng } from './math';
import { MAPS } from './maps';
import { sample, type Track } from './track';

export interface KindDef {
  /** Its mesh in `art/vehicles/traffic.bin`. */
  name: string;
  /** Half its width and half its length in metres. */
  wide: number;
  long: number;
  /** How far it sways inside of its lane. */
  sway: number;
  /** How often there is one on the outer lane, and on the others. */
  outer: number;
  inner: number;
  /** What it can be painted. */
  paints: readonly number[];
}

const BIKES = [0xb3202a, 0x1f2f57, 0xe9e6de, 0x23262b, 0x2f8f83, 0xd9a43a, 0x8a96a3];
const CARS = [0xe8e8e4, 0x9aa1a6, 0x25282c, 0x8c1d22, 0x2d4a78, 0xc9b48c];

/** Who is on their way home. */
export const STREAM: readonly KindDef[] = [
  { name: 'anh', wide: 0.38, long: 0.95, sway: 0.3, outer: 34, inner: 17, paints: BIKES },
  { name: 'chi', wide: 0.38, long: 0.95, sway: 0.3, outer: 34, inner: 17, paints: BIKES },
  { name: 'ba_gac', wide: 0.68, long: 1.55, sway: 0.15, outer: 20, inner: 6, paints: [0x2f6f8f, 0x8a3b2e, 0x3f6b3a] },
  { name: 'hatch', wide: 0.83, long: 1.9, sway: 0.1, outer: 6, inner: 20, paints: CARS },
  { name: 'taxi', wide: 0.9, long: 2.27, sway: 0.1, outer: 6, inner: 14, paints: [0xf0efe8, 0xf2c230] },
  { name: 'van', wide: 0.98, long: 2.82, sway: 0.08, outer: 0, inner: 8, paints: [0xe8e8e4, 0xb9bec2] },
  { name: 'truck', wide: 0.95, long: 2.68, sway: 0.08, outer: 0, inner: 9, paints: [0x3f79a8, 0xe6e2d6, 0x4f8a5a] },
  { name: 'bus', wide: 1.22, long: 4.55, sway: 0.05, outer: 0, inner: 9, paints: [0x2f8a4e, 0x2f6fb0, 0xd9862a] },
];

/** The first two of them ride in groups. */
const TWO = 2;

/** Metres between two places in a lane, how far one is off, and how many of them are taken. */
const [EVERY, OFF, TAKEN] = [52, 11, 0.62];
/** Metres before and behind the start where nobody is when it goes off. */
const [BEHIND, AHEAD] = [84, 90];
/** Metres per second on the lane next to the kerb, and on the one furthest from it. */
const [SLOW, FAST] = [10, 15.5];
/** Milliseconds in which everybody has come to a stop. */
const HALT = 250;
/** Beside somebody on foot: how much slower they drive and how many places are taken. */
const [CALMER, FEWER] = [0.6, 0.34];
/** Metres they leave in front of whoever stands on the road, to the side of them, and from their paint to a shoulder. */
const [WAIT, BESIDE, SHOULDER] = [5.2, 0.8, 0.25];

/** Somebody on the road, as the lanes see them. */
export interface Walking {
  x: number;
  z: number;
  s: number;
  d: number;
}

export interface Body {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Radians upwards. */
  slope: number;
  s: number;
  d: number;
  speed: number;
}

/**
 * The rush hour. Everybody has a lane, and all in it are as fast as each other, so where somebody is follows from the time alone: nothing
 * has to be remembered, and a film of the race finds them again in the same places.
 */
export class Traffic {
  readonly count: number;
  /** A place in `STREAM`, metres per second (negative when they come towards you), and a colour of each. */
  readonly kind: Uint8Array;
  readonly speed: Float32Array;
  readonly paint: Uint32Array;
  /** Race time at which something happened and everybody stops to look. */
  stop: number | null = null;
  /** Where they are at 0: along the road, and to the right of its middle as a share of its width, plus metres. */
  private readonly from: Float32Array;
  private readonly share: Float32Array;
  private readonly side: Float32Array;

  /** Lane of each. In a street one walks along a lane may stand still for a while: seconds it is late, and how much of its speed it has. */
  private readonly lane: Uint8Array;
  private readonly late: Float64Array;
  private readonly pace: Float32Array;
  private readonly held: Uint8Array;
  /** Those next to the player: x, z, sine and cosine of where they look, half width and length. */
  private readonly near = new Float32Array(16 * 6);
  private nearBy = 0;
  private readonly body: Body = { x: 0, y: 0, z: 0, yaw: 0, slope: 0, s: 0, d: 0, speed: 0 };

  /** `calm`: an ordinary day, for somebody who walks. */
  constructor(readonly map: number, readonly track: Track, calm = false) {
    const random = rng(map * 131 + 77);
    // Half of a road is for those who come the other way, unless it is one way somewhere.
    const both = (MAPS[map].lines ?? [[0, 'two']]).every(([, paint]) => paint === 'two' || paint === 'pass');
    let narrow = Infinity;
    for (const hw of track.hw) narrow = Math.min(narrow, hw);
    const half = Math.round((narrow - 1) / 3.4);
    const all: { lane: number; kind: number; from: number; share: number; side: number; speed: number; paint: number }[] = [];
    const places = Math.round(track.length / EVERY);
    const every = track.length / places;
    for (let lane = 0; lane < half * 2; lane++) {
      const share = (lane + 0.5) / half - 1;
      const back = both && share < 0;
      // 0 next to the kerb they keep to, 1 furthest from it.
      const away = both ? 1 - (Math.abs(share) - 0.5 / half) / Math.max(1 / half, 1 - 1 / half) : (1 - share) / 2;
      const speed = lerp(SLOW, FAST, clamp(away, 0, 1)) * (back ? -1 : 1) * (calm ? CALMER : 1);
      const outer = both ? Math.abs(share) > 1 - 1 / half : share > 1 - 1 / half;
      const total = STREAM.reduce((sum, k) => sum + (outer ? k.outer : k.inner), 0);
      for (let n = 0; n < places; n++) {
        const taken = random() < (calm ? FEWER : TAKEN);
        let pick = random() * total;
        const kind = STREAM.findIndex((k) => (pick -= outer ? k.outer : k.inner) < 0);
        const s = (n + 0.5) * every + (random() * 2 - 1) * OFF;
        const crowd = kind < TWO ? 1 + Math.floor(random() * 3) : 1;
        const left = random() < 0.5 ? -1 : 1;
        for (let k = 0; k < crowd; k++) {
          const from = s + (k - (crowd - 1) / 2) * 4.4;
          const one = kind < TWO && k > 0 ? Math.floor(random() * TWO) : kind;
          const { paints } = STREAM[one];
          const paint = paints[Math.floor(random() * paints.length)];
          // They come back at the other end of a road that has ends, too.
          let gap = from - track.start;
          gap -= Math.round(gap / track.length) * track.length;
          if (!taken || (!calm && gap > -BEHIND && gap < AHEAD)) continue;
          all.push({ lane, kind: one, from, share, side: kind < TWO ? left * (k % 2 ? -0.75 : 0.75) : 0, speed, paint });
        }
      }
    }
    this.count = all.length;
    this.lane = Uint8Array.from(all, (v) => v.lane);
    this.late = new Float64Array(half * 2);
    this.pace = new Float32Array(half * 2).fill(1);
    this.held = new Uint8Array(half * 2);
    this.kind = Uint8Array.from(all, (v) => v.kind);
    this.speed = Float32Array.from(all, (v) => v.speed);
    this.paint = Uint32Array.from(all, (v) => v.paint);
    this.from = Float32Array.from(all, (v) => v.from);
    this.share = Float32Array.from(all, (v) => v.share);
    this.side = Float32Array.from(all, (v) => v.side);
  }

  /** Seconds that they have been driving. */
  private clock(ms: number): number {
    const { stop } = this;
    return (stop === null || ms <= stop ? ms : stop + HALT * (1 - Math.exp((stop - ms) / HALT))) / 1000;
  }

  /** Metres along the road of number `j`; quicker than `at`. */
  along(j: number, ms: number): number {
    const { length } = this.track;
    const s = (this.from[j] + this.speed[j] * (this.clock(ms) - this.late[this.lane[j]])) % length;
    return s < 0 ? s + length : s;
  }

  at(j: number, ms: number, out: Body): Body {
    const { track: t, speed, share, side, kind } = this;
    const s = this.along(j, ms);
    const at = s / t.ds;
    const a = sample(t, Math.floor(at));
    const b = sample(t, a + 1);
    const u = Math.min(1, at - Math.floor(at));
    const tx = lerp(t.tx[a], t.tx[b], u);
    const tz = lerp(t.tz[a], t.tz[b], u);
    const time = (this.clock(ms) - this.late[this.lane[j]]) * 0.7 + j * 1.7;
    const { sway } = STREAM[kind[j]];
    const d = share[j] * (lerp(t.hw[a], t.hw[b], u) - 1) + side[j] + Math.sin(time) * sway;
    const ahead = Math.sign(speed[j]);
    out.x = lerp(t.x[a], t.x[b], u) - tz * d;
    out.y = lerp(t.y[a], t.y[b], u);
    out.z = lerp(t.z[a], t.z[b], u) + tx * d;
    // They look where they sway to: to the right is a smaller angle.
    out.yaw = Math.atan2(tx * ahead, tz * ahead) - (Math.cos(time) * sway * 0.7) / speed[j];
    out.slope = Math.atan2((t.y[b] - t.y[a]) * ahead, t.ds);
    out.s = s;
    out.d = d;
    out.speed = Math.abs(speed[j]) * this.pace[this.lane[j]];
    return out;
  }

  /** A lane stops for whoever is on foot in front of somebody in it. Once per frame, before anybody is looked for. */
  yield(dt: number, ms: number, me: Walking): void {
    const { track: { length }, held, late, pace, lane, speed, kind, near, body: b } = this;
    held.fill(0);
    this.nearBy = 0;
    for (let j = 0; j < this.count; j++) {
      let gap = me.s - this.along(j, ms);
      gap -= Math.round(gap / length) * length;
      gap *= Math.sign(speed[j]);
      const { wide, long } = STREAM[kind[j]];
      if (gap < -long - 3 || gap > long + 16) continue;
      this.at(j, ms, b);
      if (gap > 0 && gap < long + WAIT && Math.abs(me.d - b.d) < wide + BESIDE) held[lane[j]] = 1;
      if (this.nearBy * 6 < near.length && gap < long + 3) near.set([b.x, b.z, Math.sin(b.yaw), Math.cos(b.yaw), wide, long], this.nearBy++ * 6);
    }
    for (let n = 0; n < late.length; n++) {
      pace[n] += (held[n] ? -pace[n] : 1 - pace[n]) * damp(held[n] ? 6 : 1.1, dt);
      late[n] += dt * (1 - pace[n]);
    }
  }

  /** Whether one of them is there, as of the last `yield`. */
  blocks(x: number, z: number): boolean {
    const { near } = this;
    for (let n = 0; n < this.nearBy; n++) {
      const o = n * 6;
      const [dx, dz, sin, cos] = [x - near[o], z - near[o + 1], near[o + 2], near[o + 3]];
      if (Math.abs(dx * cos - dz * sin) < near[o + 4] + SHOULDER && Math.abs(dx * sin + dz * cos) < near[o + 5] + SHOULDER) return true;
    }
    return false;
  }
}
