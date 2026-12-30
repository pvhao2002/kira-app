import type { Crowd, StreetHead } from '../art/load';
import { floorAt, footing, kindAt } from '../view/pavement';
import { clamp, damp, lerp, rng, wrapAngle } from './math';
import { sample, type Track } from './track';

/** The people one meets on foot, in the order of `art/people/street.bin`. */
export const PEOPLE = ['phone', 'ao dai', 'office man', 'dress', 'uncle', 'vendor', 'rider', 'sun jacket', 'boy', 'girl', 'tourist', 'grandfather', 'denim skirt', 'student', 'student girl', 'office woman'] as const;
export type Person = (typeof PEOPLE)[number];
/** What everybody can do. `low`: on a stool, `bench`: on a bench. */
export const CLIPS = ['walk', 'stand', 'talk', 'phone', 'wave', 'low', 'bench'] as const;
export type Clip = (typeof CLIPS)[number];
const clipOf = (name: Clip): number => CLIPS.indexOf(name);
const [WALK, STAND, TALK, PHONE, WAVE, LOW] = (['walk', 'stand', 'talk', 'phone', 'wave', 'low'] as const).map(clipOf);

/** Who stands where a race has somebody else. Whoever is not in it comes to races only. */
export const CAST: Partial<Record<string, readonly Person[]>> = {
  ...Object.fromEntries(PEOPLE.map((name) => [name, [name]])),
  sitting: ['office man', 'student', 'phone', 'tourist', 'rider'], 'sitting lady': ['student girl', 'phone', 'sun jacket', 'student girl'],
  cook: ['vendor'], books: ['student'], graduate: ['student girl'], guitar: ['student'],
};
/** Streets that belong to people on foot. */
export const PROMENADES: ReadonlySet<string> = new Set(['nguyen-hue', 'bui-vien', 'ho-guom']);

/** Metres from the player within which they are alive. */
export const ALIVE = 125;
/** Metres between two spots of a way somebody walks. */
const GRID = 1;
/** Metres of pavement for one who walks: beside houses, beside parks and lakes, in the hills; and of a promenade. */
const [BUSY, QUIET, WILD, PROMENADE] = [13, 38, 170, 6];
const HILLS = new Set(['doc', 'vuc', 'chan_nui', 'cao_su', 'ruong', 'ruong_vuc', 'thong', 'thong_vuc', 'da', 'vach', 'hoa', 'hem', 'dong', 'nui', 'doi', 'bai', 'vuon', 'quarry', 'forest', 'ngam', 'middle', 'flyover', 'island', 'gap']);

export interface Me {
  x: number;
  z: number;
}

/** A line somebody can walk along: metres right of the middle and height at every metre of the road; not a number where nothing gets through. */
interface Way {
  d: Float32Array;
  y: Float32Array;
}

/** What one walks: to and fro between two places of a way, with a rest at either end. */
interface Stroll {
  way: Way;
  from: number;
  long: number;
  speed: number;
  rest: number;
  /** Seconds ahead of the clock. */
  off: number;
  /** What they do while they rest. */
  idle: number;
}

/** How far somebody who looks along `yaw` has to reach for one so many metres away; `Infinity` when it is too far to talk. */
export function reachOf(dx: number, dz: number, yaw: number): number {
  const away = Math.hypot(dx, dz);
  const ahead = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / Math.max(away, 0.01);
  const rank = away * (1.6 - 0.6 * ahead);
  return ahead < 0.35 || rank >= 2.6 ? Infinity : rank;
}

/** What the picture of a crowd needs to know. */
export type Shown = Readonly<Pick<Passers, 'active' | 'list' | 'far' | 'kind' | 'dye' | 'tall' | 'x' | 'y' | 'z' | 's' | 'd' | 'yaw' | 'clip' | 'was' | 'since' | 'beat' | 'way'>>;

/** Everybody on the pavement. Standing people never move; where walking ones are follows from the time, less what they waited for the player. */
export class Passers {
  readonly count: number;
  /** The last so many walk. */
  readonly walkers: number;
  readonly kind: Uint8Array;
  readonly dye: Uint8Array;
  /** Compared with the figure in the file. */
  readonly tall: Float32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly s: Float32Array;
  /** Metres right of the middle of the road. */
  readonly d: Float32Array;
  readonly yaw: Float32Array;
  /** What they do, what they did before and since when. */
  readonly clip: Uint8Array;
  readonly was: Uint8Array;
  readonly since: Float32Array;
  /** Their own beat, seconds. */
  readonly beat: Float32Array;
  /** Metres walked. */
  readonly way: Float32Array;
  /** Those within `ALIVE`, `active` of them, and how far away. */
  readonly list: Uint16Array;
  readonly far: Float32Array;
  active = 0;

  private now = 0;
  /** As they stood at first. */
  private readonly rest: Uint8Array;
  private readonly home: Float32Array;
  /** Until when they talk to the player. */
  private readonly until: Float32Array;
  private readonly friendly: Uint8Array;
  private readonly late: Float32Array;
  private readonly held: Float32Array;
  /** Metres to the side of their way, and where they want to be. */
  private readonly aside: Float32Array;
  private readonly goal: Float32Array;
  private readonly awake: Uint8Array;
  private readonly strolls: Stroll[] = [];
  /** Within arm's reach of the player. */
  private readonly close = new Uint16Array(64);
  private closeBy = 0;
  private readonly spot = { x: 0, y: 0, z: 0, yaw: 0, walks: false };

  /** `dyes`: how many colours each of `PEOPLE` has. `blocks`: where nobody can be. `share`: how many of them come. */
  constructor(private readonly track: Track, private readonly head: StreetHead, crowd: Pick<Crowd, 'people'>, dyes: readonly number[], private readonly solid: (x: number, z: number) => boolean, { seed = 1, lively = false, share = 1 } = {}) {
    const random = rng(seed * 101 + 13);
    const { length } = track;
    const some = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
    interface One { kind: number; x: number; y: number; z: number; yaw: number; s: number; clip: number; friendly: boolean }
    const all: One[] = [];
    const add = (name: Person, one: Omit<One, 'kind' | 'friendly'>): void => void all.push({ ...one, kind: PEOPLE.indexOf(name), friendly: random() < 0.14 });

    // Those who are there for a race stand as if they waited for it. Without one they turn to each other, to the shops, down the street.
    let alone: One | null = null;
    for (const [who, x, y, z, turn, , s] of head.cards) {
      if (who < 0) continue;
      const cast = CAST[crowd.people[who].name];
      if (!cast || random() > share) continue;
      const { name } = crowd.people[who];
      const sits = name.startsWith('sitting');
      const works = name === 'vendor' || name === 'cook';
      const up = y + floorAt(track, head, x, z, s);
      const i = sample(track, Math.round(s / track.ds));
      if (sits || works) {
        add(some(cast), { x, y: up, z, yaw: turn, s, clip: sits ? LOW : STAND });
        continue;
      }
      const person = some(cast);
      if (alone && Math.abs(s - alone.s) < 14 && random() < 0.55) {
        // Two who know each other.
        const side = random() < 0.5 ? 1 : -1;
        const [nx, nz] = [alone.x + track.tx[i] * side * 0.95, alone.z + track.tz[i] * side * 0.95];
        if (!solid(nx, nz)) {
          alone.yaw = Math.atan2(nx - alone.x, nz - alone.z) + (random() - 0.5) * 0.5;
          alone.clip = TALK;
          add(person, { x: nx, y: alone.y, z: nz, yaw: alone.yaw + Math.PI + (random() - 0.5) * 0.5, s: alone.s, clip: TALK });
          alone = null;
          continue;
        }
      }
      const mood = random();
      const yaw = turn + (mood < 0.35 ? (random() - 0.5) * 0.5 : mood < 0.8 ? (random() < 0.5 ? -1 : 1) * (0.7 + random() * 0.9) : Math.PI + (random() - 0.5));
      add(person, { x, y: up, z, yaw, s, clip: person === 'phone' || random() < 0.22 ? PHONE : STAND });
      alone = random() < 0.7 ? all[all.length - 1] : null;
    }
    const standing = all.length;

    // Ways lead round them as well.
    const taken = new Map<number, number[]>();
    const square = (x: number, z: number): number => Math.floor(x / 2) * 100_003 + Math.floor(z / 2);
    all.forEach((one, i) => {
      for (const dx of [-0.6, 0.6]) {
        for (const dz of [-0.6, 0.6]) {
          const key = square(one.x + dx, one.z + dz);
          const there = taken.get(key);
          if (!there) taken.set(key, [i]);
          else if (!there.includes(i)) there.push(i);
        }
      }
    });
    const full = (x: number, z: number): boolean => solid(x, z) || (taken.get(square(x, z))?.some((i) => (all[i].x - x) ** 2 + (all[i].z - z) ** 2 < 0.3) ?? false);

    const sides = [-1, 1].flatMap((side) => [0.36, 0.68].map((share_) => ({ side, share: share_ })));
    const people = PEOPLE.filter((name) => name !== 'vendor' && name !== 'rider');
    const send = (way: Way, every: (s: number) => number): void => {
      let next = random() * 12;
      for (let s = 3; s < length - 3; s += GRID) {
        next -= GRID / every(s);
        if (next > 0) continue;
        next += 0.5 + random();
        if (random() > share) continue;
        // As far as one gets from there.
        let [a, b] = [Math.floor(s / GRID), Math.floor(s / GRID)];
        if (Number.isNaN(way.d[a])) continue;
        const want = 30 + random() * 80;
        while (a > 3 && b - a < want / 2 && !Number.isNaN(way.d[a - 1])) a--;
        while (b < way.d.length - 4 && b - a < want && !Number.isNaN(way.d[b + 1])) b++;
        if (b - a < 12) continue;
        const name = some(people);
        const speed = (name === 'grandfather' ? 0.75 : name === 'boy' || name === 'girl' ? 1.15 : 1.2) * (0.88 + random() * 0.26);
        this.strolls.push({ way, from: a * GRID, long: (b - a) * GRID, speed, rest: 3 + random() * 14, off: random() * 400, idle: random() < 0.4 ? PHONE : STAND });
        add(name, { x: 0, y: 0, z: 0, yaw: 0, s, clip: WALK });
      }
    };
    const crowded = (side: number) => (s: number): number => {
      const kind = kindAt(head, side, clamp((s - track.start) / track.span, 0, 0.9999));
      return 2 * (kind === 'houses' ? BUSY : HILLS.has(kind) || head.behind[kind]?.verge ? WILD : QUIET);
    };
    for (const { side, share: at } of sides) {
      send(this.lay((i) => side * (track.hw[i] + lerp(0.75, head.pave - 0.55, at)), (i) => track.hw[i] + 0.6, (i) => track.hw[i] + head.pave - 0.4, side, full), crowded(side));
    }
    if (lively) for (const at of [-0.72, -0.4, -0.12, 0.2, 0.5, 0.8]) send(this.lay((i) => at * (track.hw[i] - 0.7), (i) => -track.hw[i] + 0.4, (i) => track.hw[i] - 0.4, 0, full), () => PROMENADE * 6);

    this.count = all.length;
    this.walkers = all.length - standing;
    const { count } = this;
    const numbers = (of: (one: One, i: number) => number): Float32Array => Float32Array.from(all, of);
    this.kind = Uint8Array.from(all, (one) => one.kind);
    this.dye = Uint8Array.from(all, (one) => (dyes[one.kind] ? Math.floor(random() * dyes[one.kind]) : 0));
    this.tall = numbers(() => 0.95 + random() * 0.09);
    this.x = numbers((one) => one.x);
    this.y = numbers((one) => one.y);
    this.z = numbers((one) => one.z);
    this.s = numbers((one) => one.s);
    this.d = numbers((one) => {
      const i = sample(track, Math.round(one.s / track.ds));
      return (one.z - track.z[i]) * track.tx[i] - (one.x - track.x[i]) * track.tz[i];
    });
    this.yaw = numbers((one) => one.yaw);
    this.home = this.yaw.slice();
    this.clip = Uint8Array.from(all, (one) => one.clip);
    this.rest = this.clip.slice();
    this.was = this.clip.slice();
    this.beat = numbers(() => random() * 60);
    this.friendly = Uint8Array.from(all, (one) => Number(one.friendly));
    this.since = new Float32Array(count).fill(-9);
    this.until = new Float32Array(count).fill(-9);
    this.way = numbers(() => random() * 2);
    this.far = new Float32Array(count);
    this.late = new Float32Array(count);
    this.held = new Float32Array(count);
    this.aside = new Float32Array(count);
    this.goal = new Float32Array(count);
    this.awake = new Uint8Array(count);
    this.list = new Uint16Array(count);
    for (let i = standing; i < count; i++) this.put(i, 0, 0);
  }

  /** Finds a way along the road, `lo` to `hi` metres from its middle, as near to `want` as things let one. `side`: 0 for the road itself. */
  private lay(want: (i: number) => number, lo: (i: number) => number, hi: (i: number) => number, side: number, full: (x: number, z: number) => boolean): Way {
    const { track: t, head } = this;
    const n = Math.floor(t.length / GRID) + 1;
    const d = new Float32Array(n).fill(NaN);
    const y = new Float32Array(n);
    let last = NaN;
    for (let k = 0; k < n; k++) {
      const s = k * GRID;
      const i = sample(t, Math.round(s / t.ds));
      const [a, b] = side < 0 ? [-hi(i), -lo(i)] : [lo(i), hi(i)];
      const [tx, tz] = [t.tx[i], t.tz[i]];
      const off = s - i * t.ds;
      const free = (e: number): boolean => {
        const [x, z] = [t.x[i] - tz * e + tx * off, t.z[i] + tx * e + tz * off];
        return !full(x, z) && !full(x + tx * 0.5, z + tz * 0.5) && !full(x - tx * 0.5, z - tz * 0.5);
      };
      // Nobody walks zigzag: close to where they were, and back to their side in time.
      const aim = clamp(Number.isNaN(last) ? want(i) : last + clamp(want(i) - last, -0.22, 0.22), a, b);
      for (let q = 0; q <= 12; q++) {
        const [one, two] = [aim + q * 0.12, aim - q * 0.12];
        const nearer = Math.abs(want(i) - one) < Math.abs(want(i) - two) ? [one, two] : [two, one];
        const found = nearer.find((e) => e >= a && e <= b && free(e));
        if (found === undefined) continue;
        d[k] = found;
        break;
      }
      last = d[k];
      y[k] = side ? footing(head, side, s) : 0;
    }
    return { d, y };
  }

  /** Where walker `i` is when they have been under way for so long. */
  private where(i: number, time: number): void {
    const { track: t, spot } = this;
    const { way, from, long, speed, rest, off } = this.strolls[i - this.count + this.walkers];
    const leg = long / speed + rest;
    const at = (time + off) % (2 * leg);
    const back = at >= leg;
    const gone = Math.min(long, (back ? at - leg : at) * speed);
    spot.walks = gone < long;
    const s = back ? from + long - gone : from + gone;
    this.s[i] = s;
    const g = s / GRID;
    const k = Math.min(Math.floor(g), way.d.length - 2);
    const u = g - k;
    // Smoothly round what is in the way.
    const [d0, d1] = [way.d[k], Number.isNaN(way.d[k + 1]) ? way.d[k] : way.d[k + 1]];
    const d = lerp(d0, d1, u) + this.aside[i];
    this.d[i] = d;
    const f = s / t.ds;
    const a = sample(t, Math.floor(f));
    const b = sample(t, a + 1);
    const q = Math.min(1, f - Math.floor(f));
    const [tx, tz] = [lerp(t.tx[a], t.tx[b], q), lerp(t.tz[a], t.tz[b], q)];
    spot.x = lerp(t.x[a], t.x[b], q) - tz * d;
    spot.z = lerp(t.z[a], t.z[b], q) + tx * d;
    spot.y = lerp(t.y[a], t.y[b], q) + lerp(way.y[k], way.y[k + 1], u);
    const lean = Math.atan2(d1 - d0, GRID);
    spot.yaw = Math.atan2(tx, tz) - lean + (back ? Math.PI : 0);
    if (!spot.walks) spot.yaw += back ? 1.2 : -1.2;
  }

  private put(i: number, dt: number, time: number): void {
    const { spot } = this;
    this.where(i, time - this.late[i]);
    this.x[i] = spot.x;
    this.y[i] = spot.y;
    this.z[i] = spot.z;
    this.yaw[i] = dt > 0 ? this.yaw[i] + wrapAngle(spot.yaw - this.yaw[i]) * damp(6, dt) : spot.yaw;
  }

  private act(i: number, clip: number): void {
    if (this.clip[i] === clip) return;
    this.was[i] = this.clip[i];
    this.clip[i] = clip;
    this.since[i] = this.now;
  }

  /** `time` in seconds, `me`: where the player is. */
  step(time: number, dt: number, me: Me): void {
    const { count, walkers, x, z, list, far, awake } = this;
    const first = count - walkers;
    this.now = time;
    let n = 0;
    this.closeBy = 0;
    for (let i = 0; i < count; i++) {
      // Whoever walks may be a whole stroll away from where they were last seen.
      if (i >= first && !awake[i]) {
        const { way, from, long } = this.strolls[i - first];
        const { track: t } = this;
        const at = sample(t, Math.round((from + long / 2) / t.ds));
        const d = way.d[Math.floor((from + long / 2) / GRID)];
        if ((t.x[at] - t.tz[at] * d - me.x) ** 2 + (t.z[at] + t.tx[at] * d - me.z) ** 2 > (ALIVE + long) ** 2) continue;
        this.put(i, 0, time);
      }
      const away = (x[i] - me.x) ** 2 + (z[i] - me.z) ** 2;
      if (away > ALIVE * ALIVE) {
        awake[i] = 0;
        continue;
      }
      awake[i] = 1;
      far[i] = Math.sqrt(away);
      list[n++] = i;
      if (i < first) this.stand(i, dt, me);
      else this.walk(i, dt, me);
      if (far[i] < 4 && this.closeBy < this.close.length) this.close[this.closeBy++] = i;
    }
    this.active = n;
  }

  private stand(i: number, dt: number, me: Me): void {
    const { far, until, rest, now, yaw, home, friendly } = this;
    const talks = until[i] > now;
    // The friendly ones see who is coming.
    if (!talks && friendly[i] === 1 && rest[i] === STAND && far[i] < 7) {
      friendly[i] = 2;
      this.held[i] = now + 2.6;
    }
    const waves = !talks && this.held[i] > now;
    const sits = rest[i] === LOW;
    this.act(i, sits ? LOW : talks ? TALK : waves ? WAVE : rest[i]);
    if (sits || far[i] > 30) return;
    const to = talks || waves ? Math.atan2(me.x - this.x[i], me.z - this.z[i]) : home[i];
    const turn = wrapAngle(to - yaw[i]);
    if (Math.abs(turn) > 0.001) yaw[i] += turn * damp(5, dt);
  }

  private walk(i: number, dt: number, me: Me): void {
    const { x, z, yaw, far, until, late, held, aside, goal, now, spot } = this;
    const { idle, way } = this.strolls[i - this.count + this.walkers];
    if (until[i] > now) {
      late[i] += dt;
      yaw[i] += wrapAngle(Math.atan2(me.x - x[i], me.z - z[i]) - yaw[i]) * damp(5, dt);
      return this.act(i, TALK);
    }
    const [dx, dz] = [me.x - x[i], me.z - z[i]];
    const ahead = dx * Math.sin(yaw[i]) + dz * Math.cos(yaw[i]);
    const across = Math.abs(dx * Math.cos(yaw[i]) - dz * Math.sin(yaw[i]));
    // Somebody is in the way.
    if (far[i] < 2.4 && ahead > 0 && across < 0.62 && this.clip[i] !== idle) {
      if (!goal[i]) goal[i] = this.dodge(i, me, way);
      if (ahead < 0.95) {
        late[i] += dt;
        held[i] += dt;
        if (held[i] > 1) goal[i] = this.dodge(i, me, way);
        // On the spot, but to the side.
        const before = aside[i];
        aside[i] += clamp(goal[i] - aside[i], -0.7 * dt, 0.7 * dt);
        this.put(i, dt, now);
        this.way[i] += Math.abs(aside[i] - before);
        return this.act(i, aside[i] === before ? STAND : WALK);
      }
    } else if (far[i] > 3.5) {
      goal[i] = 0;
      held[i] = 0;
    }
    aside[i] += clamp(goal[i] - aside[i], -0.6 * dt, 0.6 * dt);
    const [fromX, fromZ] = [x[i], z[i]];
    this.put(i, dt, now);
    if (dt > 0) this.way[i] += Math.min(3 * dt, Math.hypot(x[i] - fromX, z[i] - fromZ));
    this.act(i, spot.walks ? WALK : idle);
  }

  /** How far to the side somebody gets past the player: where there is more room. */
  private dodge(i: number, me: Me, way: Way): number {
    const { track: t, x, z, s, aside } = this;
    const at = sample(t, Math.round(s[i] / t.ds));
    const [rx, rz] = [-t.tz[at], t.tx[at]];
    const mine = (x[i] - t.x[at]) * rx + (z[i] - t.z[at]) * rz;
    const theirs = (me.x - t.x[at]) * rx + (me.z - t.z[at]) * rz;
    const line = way.d[Math.min(way.d.length - 1, Math.floor(s[i] / GRID))];
    const hw = t.hw[at];
    const free = (d: number): boolean => {
      if (Math.abs(line) > hw && (Math.abs(d) < hw + 0.5 || Math.abs(d) > hw + this.head.pave - 0.3 || Math.sign(d) !== Math.sign(line))) return false;
      const [px, pz] = [x[i] + rx * (d - mine), z[i] + rz * (d - mine)];
      const [fx, fz] = [Math.sin(this.yaw[i]), Math.cos(this.yaw[i])];
      return !this.solid(px, pz) && !this.solid(px + fx, pz + fz) && !this.solid(px + fx * 2, pz + fz * 2);
    };
    const side = mine >= theirs ? 1 : -1;
    for (const way_ of [side, -side]) if (free(theirs + way_ * 0.85)) return theirs + way_ * 0.85 - (mine - aside[i]);
    return aside[i];
  }

  /** Whether one of them stands there. */
  blocks(x: number, z: number): boolean {
    for (let k = 0; k < this.closeBy; k++) {
      const i = this.close[k];
      if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 < 0.16) return true;
    }
    return false;
  }

  /** Whom somebody at (x, z) who looks along `yaw` would speak to, or -1. */
  before(x: number, z: number, yaw: number): number {
    let best = -1;
    let least = Infinity;
    for (let k = 0; k < this.closeBy; k++) {
      const i = this.close[k];
      const rank = reachOf(this.x[i] - x, this.z[i] - z, yaw);
      if (rank < least) [least, best] = [rank, i];
    }
    return best;
  }

  /** They turn to the player and talk for so many seconds. */
  greet(i: number, seconds: number): void {
    this.until[i] = this.now + seconds;
  }
}
