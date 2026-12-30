import { clamp, damp, lerp } from './math';
import { metres, sample, type Track } from './track';

/** What a box may hold. Sent by its place in the list: append only. */
export const ITEMS = [
  { id: 'mia', name: 'Nước mía', note: 'Tăng tốc ngay' },
  { id: 'chuoi', name: 'Vỏ chuối', note: 'Thả lại sau xe, ai cán phải là xoay vòng' },
  { id: 'dep', name: 'Dép lào', note: 'Bay đuổi theo xe ngay phía trước' },
  { id: 'non', name: 'Nón lá', note: 'Đỡ giùm một món' },
  { id: 'khoi', name: 'Khói bếp', note: 'Che mắt xe ngay phía trước' },
  { id: 'coi', name: 'Kèn hơi', note: 'Đẩy văng mọi xe quanh mình' },
] as const;
export const [MIA, CHUOI, DEP, NON, KHOI, COI] = [0, 1, 2, 3, 4, 5];

/** How often each one comes, for the first and for the last. */
const FIRST = [3, 5, 0, 5, 0, 2];
const LAST = [5, 1, 4, 1.5, 2.5, 2];

/** What is in the box for whoever is in this place of `field`. */
export function roll(rank: number, field: number, random: () => number): number {
  const back = field > 1 ? clamp((rank - 1) / (field - 1), 0, 1) : 0;
  const share = (i: number): number => lerp(FIRST[i], LAST[i], back);
  let left = random() * ITEMS.reduce((sum, _, i) => sum + share(i), 0);
  for (let i = 0; i < ITEMS.length; i++) if ((left -= share(i)) < 0) return i;
  return NON;
}

interface Fighter {
  readonly body: { readonly x: number; readonly y: number; readonly z: number; readonly progress: number };
  readonly gone: boolean;
}

/** `i`: whose it is, as an index. `shove` also says which way, as a direction on the ground. */
export type Happening = (what: 'hit' | 'saved' | 'drink' | 'smoke' | 'honk' | 'shove', i: number, nx: number, nz: number) => void;

export interface Peel {
  on: boolean;
  x: number;
  y: number;
  z: number;
  by: number;
  /** Race time at which it was dropped. */
  ms: number;
}

export interface Sandal {
  on: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  to: number;
  progress: number;
  d: number;
  /** Seconds it can still fly. */
  left: number;
}

const [PEELS, SANDALS] = [24, 8];
/** Metres behind the middle of the vehicle, and between that and a skin that throws it. */
const [BEHIND, SLIPPERY] = [3.6, 1.9];
/** For so long nobody slips on their own, ms. */
const OWN_MS = 1500;
const FLY = 78;
/** Seconds in the air towards somebody, and towards nobody. */
const [CHASE, STRAIGHT] = [7, 1.5];
const HAT_MS = 12_000;
/** After a blow nothing else happens for so long. */
const SAFE_MS = 3000;
const HORN = 15;

/** Everything thrown and dropped in one race. What a blow does to a vehicle is up to whoever listens. */
export class Skirmish {
  readonly peels: Peel[] = Array.from({ length: PEELS }, () => ({ on: false, x: 0, y: 0, z: 0, by: -1, ms: 0 }));
  readonly sandals: Sandal[] = Array.from({ length: SANDALS }, () => ({ on: false, x: 0, y: 0, z: 0, yaw: 0, to: -1, progress: 0, d: 0, left: 0 }));
  private readonly hat: Float64Array;
  private readonly safe: Float64Array;
  private nextPeel = 0;
  private nextSandal = 0;

  constructor(private readonly track: Track, private readonly field: readonly Fighter[], private readonly on: Happening) {
    this.hat = new Float64Array(field.length).fill(-Infinity);
    this.safe = new Float64Array(field.length).fill(-Infinity);
  }

  /** Somebody, at `s` along the lap and `d` to the right, uses an item, `to`: against whom, -1 for nobody. */
  use(i: number, item: number, to: number, s: number, d: number, ms: number): void {
    const { track: t, field, on } = this;
    const { body } = field[i];
    const target = to >= 0 && to !== i && field[to] && !field[to].gone ? to : -1;
    if (item === MIA) on('drink', i, 0, 0);
    else if (item === NON) this.hat[i] = ms + HAT_MS;
    else if (item === CHUOI) {
      const peel = this.peels[this.nextPeel];
      this.nextPeel = (this.nextPeel + 1) % PEELS;
      const k = sample(t, Math.round(metres(t, s - BEHIND) / t.ds));
      Object.assign(peel, { on: true, x: t.x[k] - t.tz[k] * d, y: t.y[k], z: t.z[k] + t.tx[k] * d, by: i, ms });
    } else if (item === DEP) {
      const sandal = this.sandals[this.nextSandal];
      this.nextSandal = (this.nextSandal + 1) % SANDALS;
      Object.assign(sandal, { on: true, to: target, progress: body.progress, d, left: target < 0 ? STRAIGHT : CHASE });
      this.fly(sandal, 0);
    } else if (item === KHOI) {
      if (target >= 0 && !this.shielded(target, ms)) on('smoke', target, 0, 0);
    } else if (item === COI) {
      on('honk', i, 0, 0);
      field.forEach((f, n) => {
        const [x, z] = [f.body.x - body.x, f.body.z - body.z];
        const far = Math.hypot(x, z);
        if (n === i || f.gone || far > HORN || Math.abs(f.body.y - body.y) > 3 || this.shielded(n, ms)) return;
        on('shove', n, x / Math.max(0.01, far), z / Math.max(0.01, far));
      });
    }
  }

  /** Whether somebody wears a hat. */
  covered(i: number, ms: number): boolean {
    return ms < this.hat[i];
  }

  /** The hat takes it, and goes with it. */
  private shielded(i: number, ms: number): boolean {
    if (!this.covered(i, ms)) return false;
    this.hat[i] = -Infinity;
    this.safe[i] = ms + 800;
    this.on('saved', i, 0, 0);
    return true;
  }

  private blow(i: number, ms: number): void {
    if (ms < this.safe[i] || this.shielded(i, ms)) return;
    this.safe[i] = ms + SAFE_MS;
    this.on('hit', i, 0, 0);
  }

  /** Once per picture. */
  step(dt: number, ms: number): void {
    const { peels, sandals, field, track } = this;
    for (const p of peels) {
      if (!p.on) continue;
      for (let i = 0; i < field.length; i++) {
        const { body, gone } = field[i];
        if (gone || (i === p.by && ms - p.ms < OWN_MS) || ms < this.safe[i]) continue;
        if ((body.x - p.x) ** 2 + (body.z - p.z) ** 2 > SLIPPERY ** 2 || Math.abs(body.y - p.y) > 1.2) continue;
        p.on = false;
        this.blow(i, ms);
        break;
      }
    }
    for (const s of sandals) {
      if (!s.on) continue;
      const target = s.to < 0 ? null : field[s.to];
      s.left -= dt;
      if (s.left <= 0 || target?.gone) {
        s.on = false;
        continue;
      }
      s.progress += (FLY * dt) / track.span;
      if (target && s.progress * track.span > target.body.progress * track.span - 1.2) {
        s.on = false;
        this.blow(s.to, ms);
        continue;
      }
      this.fly(s, dt);
    }
  }

  /** Where it is now, on its way over to the side its target is on. */
  private fly(s: Sandal, dt: number): void {
    const { track: t, field } = this;
    const k = sample(t, Math.round(metres(t, t.start + s.progress * t.span) / t.ds));
    if (s.to >= 0) {
      const { x, z, progress } = field[s.to].body;
      const n = sample(t, Math.round(metres(t, t.start + progress * t.span) / t.ds));
      const side = (x - t.x[n]) * -t.tz[n] + (z - t.z[n]) * t.tx[n];
      s.d += (side - s.d) * damp(2.5, dt);
    }
    const room = t.hw[k] - 0.8;
    s.d = clamp(s.d, -room, room);
    s.x = t.x[k] - t.tz[k] * s.d;
    s.z = t.z[k] + t.tx[k] * s.d;
    s.y = t.y[k] + 0.9;
    s.yaw = Math.atan2(t.tx[k], t.tz[k]);
  }
}
