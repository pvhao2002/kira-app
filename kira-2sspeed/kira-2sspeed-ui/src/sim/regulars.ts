import type { StreetHead } from '../art/load';
import { footing } from '../view/pavement';
import { MAPS } from './maps';
import { ALIVE, PROMENADES, reachOf, type Me } from './passers';
import { PLACES } from './places';
import { sample, type Track } from './track';

/** People who are always at the same place, in the order of `art/people/still.bin`. */
export const REGULARS = ['singer', 'bather', 'model'] as const;
export type Regular = (typeof REGULARS)[number];

/** Who is where: by which of `PLACES`, on which side of the road, and how many metres on. */
export const HAUNTS: Readonly<Record<string, readonly (readonly [Regular, number, 1 | -1, number])[]>> = {
  'nguyen-hue': [['singer', 0, 1, 26], ['model', 2, -1, 10]],
  'dong-khoi': [['singer', 1, 1, 16], ['model', 3, 1, 8]],
  'ben-thanh': [['singer', 0, -1, 24], ['model', 1, 1, 14]],
  'bui-vien': [['singer', 0, 1, 26], ['model', 1, 1, 12]],
  'bach-dang': [['bather', 1, 1, 14], ['model', 3, 1, 10]],
  'ho-guom': [['singer', 0, 1, 24], ['model', 3, -1, 12]],
  'pho-co': [['singer', 0, 1, 26], ['model', 2, 1, 14]],
  'trang-tien': [['model', 2, 1, 12]],
  'thanh-nien': [['bather', 2, 1, 14], ['model', 1, 1, 14]],
  'phan-dinh-phung': [['model', 2, 1, 14]],
  ute: [['bather', 1, 1, 14], ['model', 3, 1, 12]],
  'thu-duc': [['singer', 6, 1, 16]],
  'tan-son-nhat': [['model', 6, 1, 14]],
  'thai-van-lung': [['singer', 0, 1, 14], ['model', 1, 1, 12]],
  'tran-duy-hung': [['model', 0, 1, 16]],
  'ho-tay': [['bather', 6, 1, 14], ['model', 3, 1, 14]],
  'ha-giang': [['model', 1, 1, 14]],
  'chua-chan': [['model', 2, 1, 14]],
  uit: [['model', 2, 1, 14]],
  prenn: [['model', 0, 1, 14], ['bather', 3, 1, 14]],
  'lang-dai-hoc': [['singer', 0, 1, 14], ['bather', 3, 1, 14]],
  'ben-thanh-ba-son': [['singer', 3, 1, 40], ['model', 2, 1, 20], ['bather', 4, 1, 30]],
};

/** They stand where they are, so that the others walk round them. What the picture asks for is the same as with `Passers`. */
export class Regulars {
  readonly count: number;
  readonly kind: Uint8Array;
  readonly dye: Uint8Array;
  readonly tall: Float32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly s: Float32Array;
  readonly d: Float32Array;
  readonly yaw: Float32Array;
  readonly clip: Uint8Array;
  readonly was: Uint8Array;
  readonly since: Float32Array;
  readonly beat: Float32Array;
  readonly way: Float32Array;
  readonly list: Uint16Array;
  readonly far: Float32Array;
  active = 0;

  constructor(map: number, t: Track, head: StreetHead, solid: (x: number, z: number) => boolean) {
    const { id } = MAPS[map];
    const all: { kind: number; x: number; y: number; z: number; s: number; d: number; yaw: number }[] = [];
    for (const [who, place, side, on] of HAUNTS[id]) {
      const from = PLACES[map][place].s + on;
      // The nearest spot with room around it, a step at a time along the road, on their own side first.
      search: for (let k = 0; k < 160; k++) {
        const s = from + (k % 4 < 2 ? 1 : -1) * Math.floor(k / 4) * 0.75;
        if (s < 2 || s > t.length - 2) continue;
        const i = sample(t, Math.round(s / t.ds));
        const e = k % 2 ? -side : side;
        const spots = who === 'singer' && PROMENADES.has(id) ? [-0.5, -0.7] : [head.pave * 0.55, head.pave * 0.4, head.pave * 0.7];
        for (const off of spots) {
          const d = e * (off < 0 ? t.hw[i] * -off : t.hw[i] + off);
          const [x, z] = [t.x[i] - t.tz[i] * d, t.z[i] + t.tx[i] * d];
          let free = true;
          for (let a = 0; a < 8 && free; a++) for (const r of [0.4, 0.75]) if (solid(x + Math.cos((a * Math.PI) / 4) * r, z + Math.sin((a * Math.PI) / 4) * r)) free = false;
          if (!free) continue;
          const toward = Math.atan2(t.tz[i] * e, -t.tx[i] * e);
          all.push({ kind: REGULARS.indexOf(who), x, z, y: t.y[i] + (off < 0 ? 0 : footing(head, e, s)), s, d, yaw: toward + (who === 'singer' ? 0 : 0.5 * e) });
          break search;
        }
      }
    }
    const n = (this.count = all.length);
    const numbers = (of: (one: (typeof all)[number]) => number): Float32Array => Float32Array.from(all, of);
    this.kind = Uint8Array.from(all, (one) => one.kind);
    this.x = numbers((one) => one.x);
    this.y = numbers((one) => one.y);
    this.z = numbers((one) => one.z);
    this.s = numbers((one) => one.s);
    this.d = numbers((one) => one.d);
    this.yaw = numbers((one) => one.yaw);
    this.tall = new Float32Array(n).fill(1);
    this.since = new Float32Array(n).fill(-9);
    this.beat = numbers((one) => one.kind * 1.7);
    [this.dye, this.clip, this.was] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    this.way = new Float32Array(n);
    this.list = new Uint16Array(n);
    this.far = new Float32Array(n);
  }

  step(me: Me): void {
    this.active = 0;
    for (let i = 0; i < this.count; i++) {
      this.far[i] = Math.hypot(this.x[i] - me.x, this.z[i] - me.z);
      if (this.far[i] < ALIVE) this.list[this.active++] = i;
    }
  }

  blocks(x: number, z: number): boolean {
    for (let i = 0; i < this.count; i++) if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 < 0.2) return true;
    return false;
  }

  /** Whom somebody at (x, z) who looks along `yaw` would speak to, or -1. */
  before(x: number, z: number, yaw: number): number {
    for (let i = 0; i < this.count; i++) if (reachOf(this.x[i] - x, this.z[i] - z, yaw) < Infinity) return i;
    return -1;
  }
}
