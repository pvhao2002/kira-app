import { clamp, damp, lerp, wrapAngle } from './math';
import { locate, metres, sample, type Spot, type Track } from './track';

export interface Input {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  /** A steering wheel on a touch screen: 1 all the way to the left, -1 to the right. Adds to the keys. */
  turn: number;
  drift: boolean;
  nitro: boolean;
  reset: boolean;
  /** The small boost, for a moment after a drift. */
  mini: boolean;
}

export const noInput = (): Input => ({
  gas: false, brake: false, left: false, right: false, turn: 0, drift: false, nitro: false, reset: false, mini: false,
});

export interface CarSpec {
  /** Top speed without a boost, m/s. */
  vMax: number;
  /** The rest are factors around 1. */
  accel: number;
  handling: number;
  /** How fast a drift fills the gauge. */
  drift: number;
  /** How long a bottle lasts. */
  nitro: number;
}

/** Things that happened since `events` was last cleared by whoever draws and plays sounds. */
export const EV = { MINI: 1, NITRO: 2, BOTTLE: 4, WALL: 8, START: 16, PAD: 32, LAND: 64, RESET: 128 } as const;

/** What a car of any kind (own, computer, remote) shows to the camera, the effects and the sound. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  dir: number;
  speed: number;
  steer: number;
  vy: number;
  airborne: boolean;
  drifting: boolean;
  driftSide: number;
  nitroT: number;
  boostT: number;
  /** Height of the road below. */
  road: number;
  /** Seconds left of being turned round by a blow. */
  spinT?: number;
}

/** How long that takes, and what is left of the speed after a second of it. */
export const SPIN_SECONDS = 1.1;
export const SPIN_DRAG = 0.95;
/** The angle of a vehicle that is turned round, to be added to the way it goes. */
export const spun = (left: number): number => Math.PI * 2 * (1 - left / SPIN_SECONDS) ** 0.7;

const G = 26;
const V_REF = 46;
const MAX_SLIP = 0.8;
/** How hard the tail steps out when a drift begins, rad/s, for the first 0.16 s. */
const KICK = 1.5;
const NITRO_SECONDS = 2.5;
const MINI_WINDOW = 0.5;
/** Slide needed before the mini boost counts: seconds × sin(slip). */
const MINI_WORK = 0.2;
const GAUGE_RATE = 0.85;
const DRIFT_MIN_SPEED = 13;
/** What is left of the grip, the brakes and the pull out of a slide in the rain. */
const WET_GRIP = 0.85;
const WET_BRAKE = 0.8;
const WET_SLIDE = 0.75;
/** Distance kept from the wall: half a car and a bit. */
const WALL_GAP = 1.15;
/** The same for the walls across the ends of an open road. */
const NOSE = 3;
const RESET_SECONDS = 0.6;

/**
 * Keeps a body on the road, or lets it fly where the road drops away faster than it falls. `climb` is the vertical
 * speed the road gives it. Returns true at the moment it touches down.
 */
export function fall(b: Pose, road: number, climb: number, dt: number): boolean {
  const vy = b.vy - G * dt;
  const y = b.y + vy * dt;
  b.road = road;
  if (y > road) {
    b.y = y;
    b.vy = vy;
    // A few centimetres of air over a bump still count as grip.
    b.airborne = y - road > 0.12;
    return false;
  }
  const landed = b.airborne;
  b.y = road;
  b.vy = climb;
  b.airborne = false;
  return landed;
}

/**
 * Arcade car. `yaw` is where the nose points, `dir` where the car travels; their difference is the slip. Gripping
 * tyres pull `dir` onto `yaw` at once, a drift lets it lag, which is what makes a corner tight and slow. Angles are
 * atan2(x, z), so turning left makes them grow.
 */
export class Car implements Pose {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  dir = 0;
  /** Along `dir`, m/s. Negative in reverse. */
  speed = 0;
  vy = 0;
  /** Smoothed wheel, -1 (right) to 1 (left). */
  steer = 0;
  /** Half its width with a hand to spare: how near the wall its middle may come. */
  girth = WALL_GAP;
  s = 0;
  d = 0;
  i = 0;
  /** Laps driven, or the share of an open road; negative on the grid. */
  progress = 0;
  drifting = false;
  /** 1 sliding left, -1 sliding right. */
  driftSide = 1;
  gauge = 0;
  bottles = 0;
  nitroT = 0;
  boostT = 0;
  miniWindow = 0;
  airborne = false;
  events = 0;
  /** Touch play: the mini boost fires by itself, thumbs are busy steering. */
  autoMini = false;
  /** Rain: less grip, longer to stop, longer slides. */
  wet = false;
  /** Without it sliding fills no bottles. */
  tank = true;
  spinT = 0;
  road = 0;

  private boostTop = 1;
  private boostPush = 0;
  private kickT = 0;
  private driftWork = 0;
  private airT = 0;
  private wallT = 0;
  private resetT = 0;
  private startReady = false;
  private started = false;
  private held = 0;
  private readonly spot: Spot = { i: 0, s: 0, d: 0, y: 0, slope: 0, over: 0 };

  constructor(
    private readonly track: Track,
    readonly spec: CarSpec,
  ) {}

  get slip(): number {
    return wrapAngle(this.yaw - this.dir);
  }

  /** Fastest turn (rad/s) the tyres hold at this speed without a drift. */
  gripTurn(speed: number): number {
    const v = Math.abs(speed);
    return (this.wet ? WET_GRIP : 1) * this.spec.handling * lerp(2.1, 0.92, clamp(v / V_REF, 0, 1)) * clamp(v / 6, 0, 1);
  }

  /** Puts the car on the road, facing forward and standing still. `s` counts from the start line, negative behind it. */
  place(s: number, d: number): void {
    const t = this.track;
    const at = metres(t, t.start + s);
    const nearest = Math.round(at / t.ds);
    this.i = sample(t, nearest);
    const along = at - nearest * t.ds;
    this.x = t.x[this.i] + t.tx[this.i] * along - t.tz[this.i] * d;
    this.z = t.z[this.i] + t.tz[this.i] * along + t.tx[this.i] * d;
    this.progress = s / t.span;
    this.settle();
  }

  private settle(): void {
    const t = this.track;
    locate(t, this.x, this.z, this.i, this.spot);
    this.i = this.spot.i;
    this.s = this.spot.s;
    this.d = this.spot.d;
    this.y = this.road = this.spot.y;
    this.yaw = this.dir = Math.atan2(t.tx[this.i], t.tz[this.i]);
    this.speed = this.vy = this.steer = 0;
    this.nitroT = this.boostT = this.miniWindow = this.kickT = this.airT = this.spinT = 0;
    this.drifting = this.airborne = false;
  }

  /** `raceMs` counts from GO; the car is held on the grid while it is negative. */
  step(dt: number, input: Input, raceMs: number): void {
    const now = (input.gas ? 1 : 0) | (input.drift ? 2 : 0) | (input.nitro ? 4 : 0) | (input.reset ? 8 : 0) | (input.mini ? 16 : 0);
    const pressed = now & ~this.held;
    this.held = now;
    const turn = clamp((input.left ? 1 : 0) - (input.right ? 1 : 0) + input.turn, -1, 1);
    this.steer += (turn - this.steer) * damp(turn === 0 || turn * this.steer < 0 ? 16 : this.drifting ? 13 : 9, dt);

    if (!this.started) {
      if (pressed & 1 && raceMs >= -150 && raceMs <= 300) this.startReady = true;
      if (raceMs < 0) return;
      if (this.startReady) {
        this.boost(1, 1.1, 20, EV.START);
        this.started = true;
      } else if (raceMs > 300) {
        this.started = true;
      }
    }

    if (pressed & 8 && this.resetT <= 0) {
      const { progress } = this;
      this.place(this.s - this.track.start, 0);
      this.progress = progress;
      this.resetT = RESET_SECONDS;
      this.events |= EV.RESET;
    }
    if (this.resetT > 0) {
      this.resetT -= dt;
      return;
    }

    if (this.spinT > 0) {
      this.spinT = Math.max(0, this.spinT - dt);
      this.speed -= this.speed * SPIN_DRAG * dt;
      this.move(dt);
      this.yaw = this.spinT > 0 ? this.dir + spun(this.spinT) : this.dir;
      return;
    }

    this.miniWindow = Math.max(0, this.miniWindow - dt);
    if (pressed & 16 && this.miniWindow > 0) this.mini();
    if (pressed & 4 && this.bottles > 0 && this.nitroT <= 0) {
      this.bottles--;
      this.nitroT = NITRO_SECONDS * this.spec.nitro;
      this.events |= EV.NITRO;
    }

    this.turn(dt, turn, input.drift, (pressed & 2) !== 0);
    this.accelerate(dt, input);
    this.move(dt);
    this.nitroT = Math.max(0, this.nitroT - dt);
    this.boostT = Math.max(0, this.boostT - dt);
    this.wallT = Math.max(0, this.wallT - dt);
  }

  /** Something has hit it: once round, with nobody at the wheel. */
  spin(): void {
    // Rolling backwards it would come out of it the wrong way round.
    if (this.speed < 0) {
      this.speed = 0;
      this.dir = this.yaw;
    }
    this.spinT = SPIN_SECONDS;
    this.nitroT = this.boostT = this.miniWindow = this.kickT = 0;
    this.drifting = false;
  }

  /** Pushed that way along the ground by something that is no vehicle. */
  shove(nx: number, nz: number): void {
    this.nitroT = this.boostT = 0;
    this.drifting = false;
    this.setVelocity(Math.sin(this.dir) * this.speed * 0.72 + nx * 9, Math.cos(this.dir) * this.speed * 0.72 + nz * 9);
  }

  /** As good as a bottle. */
  drink(): void {
    this.nitroT = NITRO_SECONDS * this.spec.nitro;
    this.events |= EV.NITRO;
  }

  private boost(seconds: number, top: number, push: number, event: number): void {
    this.boostT = seconds;
    this.boostTop = top;
    this.boostPush = push;
    this.events |= event;
  }

  private mini(): void {
    this.miniWindow = 0;
    this.boost(0.55, 1.2, 24, EV.MINI);
  }

  private turn(dt: number, turn: number, held: boolean, pressed: boolean): void {
    if (this.airborne) {
      this.yaw += this.steer * 0.35 * dt;
      return;
    }
    const wantsDrift = held && turn !== 0 && this.speed > DRIFT_MIN_SPEED;
    if (wantsDrift && (!this.drifting || (pressed && turn * this.driftSide < 0))) {
      this.drifting = true;
      this.driftSide = Math.sign(turn);
      this.driftWork = 0;
      this.kickT = 0.16;
      this.miniWindow = 0;
    }
    if (!this.drifting) {
      this.yaw += this.steer * this.gripTurn(this.speed) * dt * Math.sign(this.speed);
      this.dir += this.slip * damp(9, dt);
      return;
    }

    const side = this.driftSide;
    let rate = this.steer * this.gripTurn(this.speed);
    if (held) rate = (side * 0.9 + this.steer) * this.spec.handling;
    if (this.kickT > 0) {
      rate += side * KICK * this.spec.handling;
      this.kickT -= dt;
    }
    this.yaw += rate * dt;
    // The tail comes round, but the car never spins.
    const slip = clamp(this.slip * side, -0.3, MAX_SLIP) * side;
    this.yaw = this.dir + slip;
    const pull = this.wet ? WET_SLIDE : 1;
    this.dir += slip * damp((held ? 2 : 3) * pull, dt);
    // Tyres that grip again also pull the nose back to where the car goes: letting go ends the bend.
    if (!held) this.yaw -= slip * damp(4 * pull, dt);

    const slide = Math.abs(Math.sin(slip));
    this.driftWork += slide * dt;
    if (this.tank) this.gauge += slide * clamp(this.speed / V_REF, 0, 1.2) * GAUGE_RATE * this.spec.drift * dt;
    if (this.gauge >= 1) {
      if (this.bottles < 2) {
        this.bottles++;
        this.gauge -= 1;
        this.events |= EV.BOTTLE;
      } else {
        this.gauge = 1;
      }
    }
    // With the arrow held some slip always stays: what is left of it is ordinary steering.
    const rest = Math.max(0.12, 0.04 + (this.steer * side * this.gripTurn(this.speed)) / 7);
    if ((!held && this.slip * side < rest) || this.speed < 9) this.endDrift();
  }

  private endDrift(): void {
    this.drifting = false;
    this.kickT = 0;
    if (this.driftWork < MINI_WORK || this.speed < 9) return;
    if (this.autoMini) this.mini();
    else this.miniWindow = MINI_WINDOW;
  }

  private accelerate(dt: number, input: Input): void {
    if (this.airborne) return;
    const slip = Math.sin(this.slip);
    let top = this.spec.vMax;
    let push = input.gas ? 17 * this.spec.accel : 0;
    if (this.boostT > 0) {
      top *= this.boostTop;
      push += this.boostPush;
    }
    if (this.nitroT > 0) {
      top = Math.max(top, this.spec.vMax * 1.34);
      push += 28;
    }
    if (this.drifting) push *= 0.75 * Math.cos(this.slip);

    let v = this.speed;
    if (input.brake && !input.gas) {
      v -= (v > 0 ? 34 * (this.wet ? WET_BRAKE : 1) : 12) * dt;
      if (v < -12) v = -12;
    } else if (push > 0) {
      if (v < 0) v += 40 * dt;
      else if (v < top) v += push * (1 - (v / top) ** 2) * dt;
    } else {
      v -= Math.sign(v) * Math.min(Math.abs(v), (4 + 0.12 * Math.abs(v)) * dt);
    }
    if (v > top) v += (top - v) * damp(0.95, dt);
    if (v > 0) {
      v -= v * (this.drifting ? slip * slip * (input.drift ? 0.55 : 0.3) : Math.abs(this.steer) * 0.05) * dt;
      v -= G * 0.35 * this.spot.slope * dt;
    }
    this.speed = v;
  }

  private move(dt: number): void {
    const t = this.track;
    const { spot } = this;
    this.x += Math.sin(this.dir) * this.speed * dt;
    this.z += Math.cos(this.dir) * this.speed * dt;
    locate(t, this.x, this.z, this.i, spot);

    const limit = t.hw[spot.i] - this.girth;
    if (Math.abs(spot.d) > limit) {
      this.hitWall(dt, limit);
      locate(t, this.x, this.z, spot.i, spot);
    }
    if (t.open) this.holdEnds();
    this.i = spot.i;
    this.d = spot.d;
    let ds = spot.s - this.s;
    if (!t.open) {
      if (ds > t.length / 2) ds -= t.length;
      else if (ds < -t.length / 2) ds += t.length;
    }
    this.s = spot.s;
    this.progress += ds / t.span;

    const forward = Math.cos(this.dir - Math.atan2(t.tx[spot.i], t.tz[spot.i]));
    if (fall(this, spot.y, spot.slope * this.speed * forward, dt) && this.airT > 0.25) this.events |= EV.LAND;
    this.airT = this.airborne ? this.airT + dt : 0;

    if (this.airborne) return;
    for (const pad of t.pads) {
      const along = this.s - pad.s;
      if (Math.abs(along) < pad.hl && Math.abs(this.d - pad.d) < pad.hw + 0.8 && !(this.boostT > 0.8)) {
        this.boost(0.9, 1.25, 30, EV.PAD);
      }
    }
  }

  /** Across both ends of an open road stands a wall: a full stop, and no turning round. */
  private holdEnds(): void {
    const t = this.track;
    const { spot } = this;
    const at = spot.s + spot.over;
    const past = at < NOSE ? at - NOSE : Math.max(0, at - t.length + NOSE);
    if (past === 0) return;
    const tx = t.tx[spot.i] * Math.sign(past);
    const tz = t.tz[spot.i] * Math.sign(past);
    this.x -= tx * Math.abs(past);
    this.z -= tz * Math.abs(past);
    const vx = Math.sin(this.dir) * this.speed;
    const vz = Math.cos(this.dir) * this.speed;
    const out = vx * tx + vz * tz;
    if (out > 0) this.setVelocity(vx - tx * out, vz - tz * out);
    if (out > 2 && this.wallT <= 0) {
      this.events |= EV.WALL;
      this.wallT = 0.25;
    }
    locate(t, this.x, this.z, spot.i, spot);
  }

  private hitWall(dt: number, limit: number): void {
    const t = this.track;
    const { i, d } = this.spot;
    const side = Math.sign(d);
    // Outward normal and forward direction of the wall.
    const nx = -t.tz[i] * side;
    const nz = t.tx[i] * side;
    this.x -= nx * (Math.abs(d) - limit);
    this.z -= nz * (Math.abs(d) - limit);

    const vx = Math.sin(this.dir) * this.speed;
    const vz = Math.cos(this.dir) * this.speed;
    const out = vx * nx + vz * nz;
    if (out <= 0) return;
    const along = vx * t.tx[i] + vz * t.tz[i];
    const impact = out / Math.max(1, Math.abs(this.speed));
    const keep = along * (1 - 0.25 * impact) * (1 - 0.6 * dt);
    this.setVelocity(t.tx[i] * keep - nx * out * 0.2, t.tz[i] * keep - nz * out * 0.2);

    // The wall pushes the nose round, so holding ↑ gets you going again.
    const wall = Math.atan2(t.tx[i], t.tz[i]) + (along < 0 ? Math.PI : 0);
    this.yaw += wrapAngle(wall - this.yaw) * (impact > 0.3 ? 0.4 : damp(8, dt));
    if (impact > 0.3) {
      this.drifting = false;
      this.boostT = 0;
      if (impact > 0.6) this.nitroT = 0;
    }
    if (this.wallT <= 0 && out > 2) {
      this.events |= EV.WALL;
      this.wallT = 0.25;
    }
  }

  /** Another car leans on this one: (nx, nz) points away from it. */
  push(nx: number, nz: number, amount: number): void {
    this.x += nx * amount;
    this.z += nz * amount;
    const vx = Math.sin(this.dir) * this.speed;
    const vz = Math.cos(this.dir) * this.speed;
    this.setVelocity(vx + nx * amount * 4, vz + nz * amount * 4);
  }

  private setVelocity(vx: number, vz: number): void {
    const v = Math.hypot(vx, vz);
    if (v < 0.5) {
      this.speed = 0;
      this.dir = this.yaw;
      return;
    }
    const dir = Math.atan2(vx, vz);
    // Going backwards relative to the nose is reverse, not a 180° slide; while it is turned round the nose says nothing.
    if (this.spinT <= 0 && Math.abs(wrapAngle(dir - this.yaw)) > Math.PI / 2) {
      this.dir = wrapAngle(dir + Math.PI);
      this.speed = -v;
    } else {
      this.dir = dir;
      this.speed = v;
    }
  }
}
