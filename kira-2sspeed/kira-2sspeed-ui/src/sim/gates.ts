import type { Foot } from './foot';
import { MAPS, trackOf } from './maps';
import { PLACES } from './places';
import { sample, type Track } from './track';

/** How one gets to the other street. */
export type By = 'walk' | 'coach' | 'plane';

/** From a place of one street to a place of another. */
export interface Gate {
  /** One of `PLACES` of the street it stands in. */
  place: number;
  to: { map: number; place: number };
  by: By;
}

/** Both ends by the id of the street and the name of the place; each leads to the other. Where one can really walk across, or where the coaches and planes leave. */
const WAYS: readonly (readonly [string, string, string, string, By?])[] = [
  // Saigon.
  ['nguyen-hue', 'Ủy ban Thành phố', 'dong-khoi', 'Nhà hát Thành phố'],
  ['nguyen-hue', 'Ngã tư Tôn Thất Thiệp', 'ben-thanh', 'Góc đường Pasteur'],
  ['nguyen-hue', 'Bờ sông Sài Gòn', 'bach-dang', 'Công viên bến Bạch Đằng'],
  ['nguyen-hue', 'Phố đi bộ Nguyễn Huệ', 'thu-duc', 'Phố đi bộ Nguyễn Huệ'],
  ['dong-khoi', 'Đầu đường Đồng Khởi', 'bach-dang', 'Cột cờ Thủ Ngữ'],
  ['dong-khoi', 'Công viên Chi Lăng', 'thai-van-lung', 'Góc Lê Thánh Tôn'],
  ['dong-khoi', 'Bưu điện Trung tâm', 'tan-son-nhat', 'Dinh Độc Lập'],
  ['ben-thanh', 'Chợ Bến Thành', 'ben-thanh-ba-son', 'Chợ Bến Thành'],
  ['ben-thanh', 'Đầu đường Hàm Nghi', 'bui-vien', 'Công viên 23 Tháng 9'],
  ['bach-dang', 'Bến tàu buýt sông', 'ben-thanh-ba-son', 'Bến Bạch Đằng'],
  // Thu Duc.
  ['thu-duc', 'Cổng UTE', 'ute', 'Cổng UTE'],
  ['ute', 'Nhà văn hóa Sinh viên', 'lang-dai-hoc', 'Nhà văn hóa Sinh viên'],
  ['ute', 'Hồ Đá', 'uit', 'Hồ Đá'],
  ['uit', 'KTX khu A', 'lang-dai-hoc', 'KTX khu A'],
  // Hanoi.
  ['ho-guom', 'Cầu Thê Húc', 'pho-co', 'Phố Hàng Đào'],
  ['ho-guom', 'Phố Hàng Khay', 'trang-tien', 'Phố Tràng Tiền'],
  ['pho-co', 'Chợ Đồng Xuân', 'phan-dinh-phung', 'Bốt Hàng Đậu'],
  ['phan-dinh-phung', 'Cửa Bắc Hoàng thành', 'thanh-nien', 'Đền Quán Thánh'],
  ['thanh-nien', 'Chùa Trấn Quốc', 'ho-tay', 'Chùa Trấn Quốc'],
  ['ho-tay', 'Đường Vệ Hồ', 'tran-duy-hung', 'Phố Nguyễn Chí Thanh'],
  // Far away.
  ['tran-duy-hung', 'Trung tâm Hội nghị', 'ha-giang', 'Cột mốc số 0', 'coach'],
  ['ute', 'Khu du lịch Suối Tiên', 'chua-chan', 'THPT Xuân Lộc', 'coach'],
  ['bui-vien', 'Đầu phố Bùi Viện', 'prenn', 'Thác Prenn', 'coach'],
  ['tan-son-nhat', 'Ga quốc nội', 'tran-duy-hung', 'Đường Trần Duy Hưng', 'plane'],
];

const end = (id: string, name: string): { map: number; place: number } => {
  const map = MAPS.findIndex((m) => m.id === id);
  const place = PLACES[map]?.findIndex((p) => p.name === name) ?? -1;
  if (place < 0) throw new Error(`No place ${name} in ${id}`);
  return { map, place };
};

const GATES: readonly (readonly Gate[])[] = (() => {
  const all: Gate[][] = MAPS.map(() => []);
  for (const [idA, nameA, idB, nameB, by = 'walk'] of WAYS) {
    const [a, b] = [end(idA, nameA), end(idB, nameB)];
    all[a.map].push({ place: a.place, to: b, by });
    all[b.map].push({ place: b.place, to: a, by });
  }
  return all.map((gates) => gates.sort((a, b) => a.place - b.place));
})();

export const gatesOf = (map: number): readonly Gate[] => GATES[map];

/** What its sign says. */
export const WORDS: Record<By, string> = { walk: 'Sang', coach: 'Xe khách đi', plane: 'Bay tới' };

/** So close to the middle one stands in it, for so many seconds, and has to go so far away before it opens again. */
export const NEAR_IT = 1.1;
export const STAY = 0.7;
export const AWAY = 2;

/** Opens for whoever stays in it: people who only run along the pavement go on. */
export class Door {
  private stood = 0;
  private shut = false;

  constructor(readonly x: number, readonly z: number) {}

  /** True once, when somebody at `x`, `z` has stood there long enough. */
  step(dt: number, x: number, z: number): boolean {
    const far = Math.hypot(x - this.x, z - this.z);
    if (far > AWAY) this.shut = false;
    if (far > NEAR_IT || this.shut) {
      this.stood = 0;
      return false;
    }
    this.stood += dt;
    this.shut = this.stood >= STAY;
    return this.shut;
  }
}

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** The way the road goes there. */
  yaw: number;
  s: number;
  d: number;
}

/** Metres one comes out before it. */
const OUT = 3;
/** Metres from its place, the best first. */
const TRIES = [12, 16, -12, 20, -16, 26, -22, 32, -28, 38];

/** On the pavement a few steps from its place, wherever there is room to walk on behind it. Moves `foot`. */
export function doorAt(foot: Foot, track: Track, pave: number, place: number, map: number): Spot {
  const { s } = PLACES[map][place];
  for (const off of TRIES) {
    const at = s + off;
    if (track.open && (at < 8 || at > track.length - 14)) continue;
    const d = track.hw[sample(track, Math.round(at / track.ds))] + pave * 0.42;
    if (foot.place(at, d) && Math.abs(foot.d - d) < 1.2) break;
  }
  return { x: foot.x, y: foot.floor, z: foot.z, yaw: foot.yaw, s: foot.s, d: foot.d };
}

/** Out of it into the street. */
export function stepOut(foot: Foot, door: Spot): void {
  foot.place(door.s, door.d);
  foot.skip(OUT);
}

// --- for whoever drives -----------------------------------------------------------------------------------------------------

/** An arch over the left lane: the stops are at the kerb on the right. */
export interface RoadGate extends Gate {
  s: number;
  d: number;
  /** Half as wide as the arch. */
  half: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  i: number;
}

/** Metres behind its place; on a road with two ends so far from the first place, and so far before the end. */
const [BEHIND, FIRST, LAST] = [34, 110, 170];
/** Between two of them that the ends have pushed together. */
const APART = 60;
/** Nobody drives so many metres in one step. */
const STRIDE = 8;

const ROAD_GATES = new Map<number, readonly RoadGate[]>();

/** In the order of `gatesOf`. */
export function roadGates(map: number): readonly RoadGate[] {
  let all = ROAD_GATES.get(map);
  if (all) return all;
  const t = trackOf(map);
  const list = PLACES[map];
  let before = -Infinity;
  all = [...gatesOf(map)].sort((a, b) => list[a.place].s - list[b.place].s).map((gate) => {
    let s = list[gate.place].s + BEHIND;
    if (t.open) s = Math.max(list[0].s + FIRST, before + APART, Math.min(s, t.length - LAST));
    before = s;
    const i = sample(t, Math.round(s / t.ds));
    const half = t.hw[i] / 2 - 0.3;
    const d = -t.hw[i] / 2;
    return { ...gate, s: s % t.length, d, half, i, x: t.x[i] - t.tz[i] * d, y: t.y[i], z: t.z[i] + t.tx[i] * d, yaw: Math.atan2(t.tx[i], t.tz[i]) };
  });
  ROAD_GATES.set(map, all);
  return all;
}

/** Whether somebody who was at `from` a step ago has driven through it. `wide`: it is the one they want, and spans the whole road. */
export function passes(t: Track, g: RoadGate, from: number, car: { s: number; d: number }, wide: boolean): boolean {
  const round = (m: number): number => (t.open ? m : m - Math.round(m / t.length) * t.length);
  const [was, is] = [round(from - g.s), round(car.s - g.s)];
  return was < 0 && is >= 0 && is - was < STRIDE && (wide || Math.abs(car.d - g.d) <= g.half + 0.3);
}
