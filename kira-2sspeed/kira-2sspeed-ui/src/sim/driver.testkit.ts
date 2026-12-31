import { type Car, type Input, noInput } from './car';
import { clamp, wrapAngle } from './math';
import { sample, type Track } from './track';

/**
 * A stand-in for a person in tests: it only has on/off keys, looks up ten times a second and its hands follow 120 ms
 * later. If it can lap a map, the map and the handling are drivable.
 */
export class Driver {
  private readonly pending: { at: number; input: Input }[] = [];
  private keys = noInput();
  private next = 0;
  private clock = 0;
  private owed = 0;

  constructor(
    private readonly track: Track,
    private readonly drifts: boolean,
  ) {}

  /** Keys held `dt` seconds later. */
  drive(dt: number, car: Car): Input {
    this.clock += dt;
    if (this.clock >= this.next) {
      this.next = this.clock + 0.1;
      this.pending.push({ at: this.clock + 0.12, input: this.decide(car) });
    }
    while (this.pending.length && this.pending[0].at <= this.clock) this.keys = this.pending.shift()!.input;
    return this.keys;
  }

  private at(s: number): number {
    return sample(this.track, Math.round(s / this.track.ds));
  }

  /** Turns "how much wheel" into key taps: held longer the more is wanted. */
  private tap(input: Input, wheel: number): void {
    this.owed = clamp(this.owed + clamp(wheel, -1, 1), -1.2, 1.2);
    if (this.owed > 0.5) {
      input.left = true;
      this.owed -= 1;
    } else if (this.owed < -0.5) {
      input.right = true;
      this.owed += 1;
    }
  }

  private decide(car: Car): Input {
    const t = this.track;
    const input = noInput();
    const v = Math.max(car.speed, 5);
    // People react to where the car will be when their hands move, not where it is.
    const s = car.s + v * 0.15;
    const reach = 9 + v * (car.drifting ? 0.45 : 0.55);
    const look = this.at(s + reach);
    const bend = t.k[look];
    const inside = -Math.sign(bend) * t.hw[look] * 0.25 * clamp(Math.abs(bend) * 45, 0, 1);
    const tx = t.x[look] - t.tz[look] * inside - (car.x + Math.sin(car.dir) * v * 0.15);
    const tz = t.z[look] + t.tx[look] * inside - (car.z + Math.cos(car.dir) * v * 0.15);
    // The arc from here through that point, as a turn rate at this speed.
    const rate = (2 * v * Math.sin(wrapAngle(Math.atan2(tx, tz) - car.dir))) / Math.hypot(tx, tz);

    // Sharpest bend coming up, eased by the width of the road.
    let sharp = 0;
    for (let m = 0; m < 10 + v * 0.9; m += 4) {
      const i = this.at(s + m);
      const k = Math.abs(t.k[i]);
      sharp = Math.max(sharp, k / (1 + k * t.hw[i] * 0.6));
    }
    const grip = car.gripTurn(v);
    const most = this.drifts ? 1.5 : grip * 0.92;
    input.gas = true;
    if (v * sharp > most) {
      input.gas = false;
      input.brake = true;
    }

    if (car.drifting) {
      // Sliding turns the car by about 2.2 × slip per second: hold the slip that the bend asks for.
      const side = car.driftSide;
      const slip = car.slip * side;
      const need = clamp((rate * side) / 2.2, -0.2, 0.9);
      input.drift = need - slip > 0.12;
      this.tap(input, ((need - slip) * 2.6 + need) * side);
      // Out of the bend it pulls the nose straight with the small boost.
      input.mini = !input.drift && need < 0.15 && !this.keys.mini;
      return input;
    }
    if (this.drifts && Math.abs(rate) > grip * 1.02 && v > 16) {
      input.left = rate > 0;
      input.right = rate < 0;
      input.drift = true;
      this.owed = 0;
      return input;
    }
    this.tap(input, rate / grip);
    input.mini = car.miniWindow > 0 && !this.keys.mini;
    input.nitro = car.bottles > 0 && sharp < 1 / 90 && !this.keys.nitro;
    return input;
  }
}
