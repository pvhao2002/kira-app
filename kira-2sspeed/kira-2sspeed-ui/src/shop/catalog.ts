import type { CarSpec } from '../sim/car';

/** The order of kinds and of the items in every list is wire format: append, never reorder or remove. */
export const KINDS = ['car', 'paint', 'smoke', 'flame', 'glow', 'wear', 'who'] as const;
export type Kind = (typeof KINDS)[number];
/** One index per kind, in the order of KINDS. */
export type Look = [car: number, paint: number, smoke: number, flame: number, glow: number, wear: number, who: number];

export interface Item {
  name: string;
  price: number;
}

/** `color` is what the item adds to the car; null means "none", "the car's own" or "the driver's own". Several colours cycle. */
export interface ColorItem extends Item {
  color: number | null;
  cycle?: true;
  helmet?: number;
  /** Shines a little. */
  leather?: true;
}

/** Models in `src/art/vehicles`, made by `art/build_vehicles.py`. Own designs: no real maker's shape, name or badge. */
export type ModelId = 'sen' | 'loc' | 'ha-long' | 'thang-long' | 'cuu-long' | 'bao';

export interface CarItem extends Item {
  note: string;
  model: ModelId;
  wheels: 2 | 4;
  /** Factory colour. */
  color: number;
  spec: CarSpec;
}

const spec = (vMax: number, accel: number, handling: number, drift: number, nitro: number): CarSpec => ({
  vMax, accel, handling, drift, nitro,
});

export const CARS: CarItem[] = [
  { name: 'Sen 110', price: 0, note: 'Tay ga phổ thông, nhỏ gọn, dễ lái', model: 'sen', wheels: 2, color: 0xb3202c, spec: spec(46, 1, 1, 1, 1) },
  { name: 'Lốc 155', price: 1200, note: 'Tay ga thể thao, bốc ở tốc độ thấp', model: 'loc', wheels: 2, color: 0x1f4fa8, spec: spec(46.5, 1.08, 1.03, 1.02, 1) },
  { name: 'Hạ Long 160', price: 3000, note: 'Tay ga cao cấp, bánh lớn, vào cua đầm', model: 'ha-long', wheels: 2, color: 0xe6e8e6, spec: spec(46.9, 1.03, 1.08, 1.05, 1.03) },
  { name: 'Thăng Long', price: 6000, note: 'Sedan hạng sang, êm và chắc lái', model: 'thang-long', wheels: 4, color: 0x14181f, spec: spec(47.4, 1.06, 1.05, 1.03, 1.06) },
  { name: 'Cửu Long', price: 10_000, note: 'Limousine siêu sang, N2O dài hơi', model: 'cuu-long', wheels: 4, color: 0x3a1420, spec: spec(47.8, 1.05, 1.02, 1.05, 1.15) },
  { name: 'Bão 12', price: 15_000, note: 'Siêu xe, nhanh nhất gara', model: 'bao', wheels: 4, color: 0xd8481a, spec: spec(48.3, 1.12, 1.07, 1.1, 1.1) },
];

export const ITEMS: Record<Exclude<Kind, 'car'>, ColorItem[]> = {
  paint: [
    { name: 'Màu gốc', price: 0, color: null },
    { name: 'Đỏ ớt', price: 300, color: 0xd8261c },
    { name: 'Vàng nghệ', price: 300, color: 0xf2b10c },
    { name: 'Xanh lá chuối', price: 300, color: 0x6fbf2a },
    { name: 'Xanh biển', price: 300, color: 0x1673c9 },
    { name: 'Hồng sen', price: 400, color: 0xf0689a },
    { name: 'Tím cà', price: 400, color: 0x6a35a8 },
    { name: 'Cam gạch', price: 400, color: 0xe5682a },
    { name: 'Trắng sứ', price: 600, color: 0xf3f1ea },
    { name: 'Đen nhám', price: 800, color: 0x1d1f24 },
    { name: 'Bạc gương', price: 1200, color: 0xb9c2cc },
    { name: 'Vàng kim', price: 2500, color: 0xd9a52b },
  ],
  smoke: [
    { name: 'Khói trắng', price: 0, color: 0xe9edf2 },
    { name: 'Khói hồng', price: 400, color: 0xff7fb0 },
    { name: 'Khói xanh', price: 400, color: 0x5cc8ff },
    { name: 'Khói vàng', price: 400, color: 0xffd045 },
    { name: 'Khói tím', price: 400, color: 0xb07bff },
    { name: 'Khói cầu vồng', price: 1500, color: 0xff7fb0, cycle: true },
  ],
  flame: [
    { name: 'Lửa xanh lam', price: 0, color: 0x3fb4ff },
    { name: 'Lửa đỏ cam', price: 500, color: 0xff6a1f },
    { name: 'Lửa lục', price: 500, color: 0x4dff88 },
    { name: 'Lửa tím', price: 500, color: 0xa35bff },
    { name: 'Lửa hồng', price: 500, color: 0xff5fae },
    { name: 'Lửa vàng kim', price: 1500, color: 0xffc83a },
  ],
  glow: [
    { name: 'Không đèn', price: 0, color: null },
    { name: 'Đèn gầm trắng', price: 600, color: 0xdfeaff },
    { name: 'Đèn gầm xanh', price: 600, color: 0x2ea8ff },
    { name: 'Đèn gầm hồng', price: 600, color: 0xff4f9a },
    { name: 'Đèn gầm lục', price: 600, color: 0x3dff7a },
    { name: 'Đèn gầm tím', price: 600, color: 0x9a55ff },
    { name: 'Đèn gầm cam', price: 600, color: 0xff8a2a },
    { name: 'Đèn gầm đổi màu', price: 2000, color: 0x2ea8ff, cycle: true },
  ],
  // The rider's jacket, on her the coloured parts of the suit; the helmet goes with it.
  wear: [
    { name: 'Màu của tay đua', price: 0, color: null },
    { name: 'Áo khoác jean', price: 400, color: 0x35557f, helmet: 0x20262e },
    { name: 'Áo đỏ', price: 500, color: 0xb4212a, helmet: 0xb4212a },
    { name: 'Áo xanh ngọc', price: 500, color: 0x128a86, helmet: 0xf1f2ef },
    { name: 'Áo hồng', price: 500, color: 0xd9718f, helmet: 0xf4d3dc },
    { name: 'Áo phản quang', price: 700, color: 0xc8d420, helmet: 0xf08a1c },
    { name: 'Áo trắng', price: 900, color: 0xe8e6e0, helmet: 0x15181d },
    { name: 'Áo da đen', price: 1600, color: 0x1a1b1e, helmet: 0x1a1b1e, leather: true },
  ],
  // In the order of `WHO` in `art/load.ts`; what they are good at is in `drivers.ts`.
  who: [
    { name: 'Alex', price: 0, color: null },
    { name: 'Elena', price: 0, color: null },
    { name: 'Khoa', price: 0, color: null },
    { name: 'Akari', price: 0, color: null },
    { name: 'Vy', price: 0, color: null },
    { name: 'Mia', price: 0, color: null },
    { name: 'Na', price: 0, color: null },
    { name: 'Lily', price: 0, color: null },
    { name: 'Thu', price: 0, color: null },
    { name: 'Ruby', price: 0, color: null },
    { name: 'Yuki', price: 0, color: null },
  ],
};

export const listOf = (kind: Kind): readonly Item[] => (kind === 'car' ? CARS : ITEMS[kind]);
