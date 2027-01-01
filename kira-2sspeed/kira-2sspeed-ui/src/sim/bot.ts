import { fall, SPIN_DRAG, SPIN_SECONDS, spun, type Pose } from './car';
import { clamp, damp, rng } from './math';
import { ZEAL } from './hunt';
import { metres, sample, type Track } from './track';
import { ahead as toGo } from './trip';

/** Shown in the menu, in this order, after the one that follows the player (`form.ts`). The field spreads around them. */
export const SKILLS = [
  { id: 'de', name: 'Dễ', skill: -0.4 },
  { id: 'vua', name: 'Vừa', skill: 0.4 },
  { id: 'kho', name: 'Khó', skill: 1 },
] as const;

const V_MAX = 46;
const BRAKE = 20;
/** How much one that is far in front lifts for the player, the easy ones more than the hard ones; how much one far behind finds. */
const AHEAD = 0.1;
const AHEAD_HARD = 0.05;
const BEHIND = 0.07;

/**
 * A computer driver. It does not press keys: it rides along the road at the speed the next bends allow and looks as if
 * it drifted. That keeps eight cars cheap and makes sure none of them ever gets stuck on a wall.
 */
export class Bot implements Pose {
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
  horn = 0;
  boostT = 0;
  road = 0;
  s = 0;
  d = 0;
  progress = 0;
  /** Set after the finish: rolls on at an easy pace. */
  cruise = false;
  spinT = 0;
  /** Set while it is out to catch somebody: metres to the right of the road where that one drives, NaN when nobody is near. */
  hunt: number | null = null;
  /** Everybody it is after is behind: it goes slowly. */
  patient = false;
  /** Race time before which it does not move. */
  held = 0;
  /** Seconds it still cannot see far. */
  dazed = 0;

  private slip = 0;
  private aim = 0;
  private stray = 0;
  private dv = 0;
  private gauge = 0;
  private crowd = 0;
  private settled = false;
  private hold = 1;
  /** Where it has been called to, how fast it may go there; null and 0 in a race. */
  private stop: { s: number; d: number } | null = null;
  private pace = 0;
  /** Its own lane, as a share of the half width. */
  private readonly line: number;
  private readonly reaction: number;
  /** Speed limit at every sample, braking distance included. */
  private readonly limit: Float32Array;
  private readonly random: () => number;

  constructor(
    private readonly track: Track,
    private readonly skill: number,
    seed: number,
    wet = false,
  ) {
    const random = rng(seed * 7919);
    this.random = random;
    this.line = (random() - 0.5) * 0.9;
    this.reaction = 80 + random() * 420 * (1.2 - skill);
    const { n, ds, k } = track;
    const turn = (1.08 + 0.42 * skill) * (wet ? 0.88 : 1);
    const brake = BRAKE * (wet ? 0.8 : 1);
    this.limit = Float32Array.from(k, (c) => Math.min(80, turn / Math.max(1e-6, Math.abs(c))));
    // Where the road ends everyone stands still, each at a place of their own.
    if (track.open) this.limit.fill(0, n - Math.round((8 + random() * 45) / ds));
    for (let i = (track.open ? n - 1 : 2 * n) - 1; i >= 0; i--) {
      const next = this.limit[(i + 1) % n];
      this.limit[i % n] = Math.min(this.limit[i % n], Math.sqrt(next * next + 2 * brake * ds));
    }
  }

  /** To a place beside the road at this speed, to stand there; with null just along the road. */
  call(stop: { s: number; d: number } | null, pace: number): void {
    this.stop = stop;
    this.pace = pace;
  }

  /** `s` counts from the start line, negative behind it. */
  place(s: number, d: number, speed = 0): void {
    const t = this.track;
    this.progress = s / t.span;
    this.s = metres(t, t.start + s);
    this.d = this.aim = d;
    this.speed = speed;
    this.y = -1e9; // the first step drops it onto the road
    this.pose(0);
  }

  /** Keeps a pack apart: neighbours choose different lines and the car behind lifts a little. */
  static spread(bots: readonly Bot[], dt: number, player?: { progress: number; d: number }): void {
    for (const b of bots) {
      b.crowd *= 1 - damp(3, dt);
      b.hold = 1;
    }
    for (let i = 0; i < bots.length; i++) {
      const a = bots[i];
      for (let j = i + 1; j < bots.length; j++) a.avoid(bots[j], dt, bots[j]);
      if (player) a.avoid(player, dt);
    }
  }

  private avoid(other: { progress: number; d: number }, dt: number, bot?: Bot): void {
    // Nobody makes room for the one they are after.
    if (this.hunt !== null || (bot && bot.hunt !== null)) return;
    const gap = (this.progress - other.progress) * this.track.span;
    const side = this.d - other.d;
    if (Math.abs(gap) > 9 || Math.abs(side) > 3.4) return;
    const away = (side === 0 ? 1 : Math.sign(side)) * 22 * dt;
    this.crowd += away;
    if (bot) bot.crowd -= away;
    if (Math.abs(side) > 2.4) return;
    if (gap < 0) this.hold = Math.min(this.hold, 0.86);
    else if (bot) bot.hold = Math.min(bot.hold, 0.86);
  }

  /** Someone leaned on it: slides sideways by `side` metres and loses a bit of speed. */
  nudge(side: number): void {
    this.dv += side * 6;
    this.speed *= 0.985;
  }

  /** Something has hit it. */
  spin(): void {
    this.spinT = SPIN_SECONDS;
    this.nitroT = 0;
  }

  /** Pushed that way along the ground. */
  shove(nx: number, nz: number): void {
    const i = sample(this.track, Math.floor(this.s / this.track.ds));
    this.nitroT = 0;
    this.speed *= 0.72;
    this.dv += (nz * this.track.tx[i] - nx * this.track.tz[i]) * 12;
  }

  /** As good as its own N2O. */
  drink(): void {
    this.nitroT = 2.2;
  }

  step(dt: number, raceMs: number, playerProgress: number): void {
    const t = this.track;
    if (raceMs < Math.max(this.reaction, this.held)) return;
    const i = sample(t, Math.floor(this.s / t.ds));

    // Stay in the player's race without being obvious about it.
    const gap = this.hunt === null ? (this.progress - playerProgress) * t.span : 0;
    const mercy = AHEAD - (AHEAD - AHEAD_HARD) * clamp(this.skill, 0, 1);
    const mood = gap > 0 ? 1 - mercy * clamp((gap - 30) / 120, 0, 1) : 1 + BEHIND * clamp((-gap - 30) / 120, 0, 1);
    let top = V_MAX * (0.89 + 0.1 * this.skill) * mood;
    let push = 17;
    if (this.hunt !== null) top *= this.patient ? 0.5 : ZEAL;
    if (this.nitroT > 0) {
      this.nitroT = Math.max(0, this.nitroT - dt);
      top *= 1.32;
      push = 45;
    }
    if (this.cruise) top = 24;
    if (this.pace) top = this.pace;
    if (this.dazed > 0) {
      this.dazed = Math.max(0, this.dazed - dt);
      top *= 0.72;
    }
    let want = Math.min(top, this.limit[i] * (0.4 + 0.6 * mood)) * this.hold;
    let left = Infinity;
    if (this.stop) {
      left = toGo(t, this.s, this.stop);
      want = Math.min(want, Math.sqrt(8 * Math.max(0, left)));
    }
    if (this.spinT > 0) {
      this.spinT = Math.max(0, this.spinT - dt);
      this.speed = Math.max(4, this.speed - this.speed * SPIN_DRAG * dt);
    } else if (this.speed < want) this.speed = Math.min(want, this.speed + push * Math.max(0.05, 1 - (this.speed / top) ** 2) * dt);
    else this.speed = Math.max(want, this.speed - BRAKE * dt);

    const bend = t.k[i];
    const rate = Math.abs(bend) * this.speed;
    this.drifting = rate > 0.95 && this.speed > 18;
    if (this.drifting) this.driftSide = Math.sign(bend);
    this.gauge += this.drifting ? rate * (0.12 + 0.12 * this.skill) * dt : 0;
    if (this.gauge >= 1 && this.nitroT <= 0 && !this.cruise && this.limit[sample(t, i + Math.round(90 / t.ds))] > 55) {
      this.gauge = 0;
      this.nitroT = 2.2;
    }

    // Line: a personal lane on the straights, the inside of the bends, whatever is free in a crowd.
    const ahead = t.k[sample(t, i + Math.round((this.speed * 0.5) / t.ds))];
    const inside = clamp(-ahead * 260, -1, 1) * t.hw[i] * 0.42;
    if (this.random() < dt * 0.4) {
      this.settled = true;
      this.stray = (this.random() - 0.5) * 4;
    }
    // Off the grid everyone keeps its own place, squeezed together where the road narrows.
    if (this.settled) this.aim = this.line * t.hw[i] + this.stray;
    const room = t.hw[i] - 2;
    let target = left < 45 ? clamp(this.stop!.d, -room, room) : clamp(clamp(this.aim, -room, room) * (1 - Math.min(1, Math.abs(ahead) * 40)) + inside + this.crowd, -room, room);
    if (this.hunt !== null && !Number.isNaN(this.hunt)) target = clamp(this.hunt, -room, room);
    this.dv += ((target - this.d) * 5 - this.dv * 4) * dt;
    // A car goes sideways only as far as it rolls forwards.
    const side = Math.min(7, this.speed * 0.3);
    this.dv = clamp(this.dv, -side, side);
    this.d = clamp(this.d + this.dv * dt, -room, room);

    // On the inside of a bend the same speed covers more of the lap.
    const ds = (this.speed * dt) / (1 + this.d * bend);
    this.s = metres(t, this.s + ds);
    this.progress += ds / t.span;
    this.pose(dt);
  }

  private pose(dt: number): void {
    const t = this.track;
    const at = this.s / t.ds;
    const i = sample(t, Math.floor(at));
    const j = sample(t, i + 1);
    const f = at - Math.floor(at);
    const tx = t.tx[i] + (t.tx[j] - t.tx[i]) * f;
    const tz = t.tz[i] + (t.tz[j] - t.tz[i]) * f;
    this.x = t.x[i] + (t.x[j] - t.x[i]) * f - tz * this.d;
    this.z = t.z[i] + (t.z[j] - t.z[i]) * f + tx * this.d;
    const slope = (t.y[j] - t.y[i]) / t.ds;
    fall(this, t.y[i] + (t.y[j] - t.y[i]) * f, slope * this.speed, dt);
    this.dir = Math.atan2(tx, tz) - Math.atan2(this.dv, Math.max(1, this.speed));
    const slip = this.drifting ? clamp(t.k[i] * this.speed * 0.42, -0.75, 0.75) : 0;
    this.slip += (slip - this.slip) * damp(7, dt);
    this.steer = clamp(this.drifting ? -this.slip : t.k[i] * 18, -1, 1);
    this.yaw = this.dir + this.slip + (this.spinT > 0 ? spun(this.spinT) : 0);
  }
}
