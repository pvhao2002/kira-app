import type { CarSpec } from '../sim/car';

/** The order of kinds and of the items in every list is wire format: append, never reorder or remove. */
export const KINDS = ['car', 'paint', 'smoke', 'flame', 'glow', 'top'] as const;
export type Kind = (typeof KINDS)[number];
/** One index per kind, in the order of KINDS. */
export type Look = [car: number, paint: number, smoke: number, flame: number, glow: number, top: number];

export interface Item {
  name: string;
  price: number;
}

/** `color` is what the item adds to the car; null means "none" or "the car's own". Several colours cycle. */
export interface ColorItem extends Item {
  color: number | null;
  cycle?: true;
}

/** Shapes the model builder knows how to make. */
export type BodyId = 'hatch' | 'buggy' | 'coupe' | 'muscle' | 'wedge' | 'formula' | 'capsule' | 'dragon';

export interface CarItem extends Item {
  note: string;
  body: BodyId;
  /** Factory colour. */
  color: number;
  spec: CarSpec;
}

const spec = (vMax: number, accel: number, handling: number, drift: number, nitro: number): CarSpec => ({
  vMax, accel, handling, drift, nitro,
});

export const CARS: CarItem[] = [
  { name: 'Cào Cào', price: 0, note: 'Xe đầu đời, nhỏ mà lì', body: 'hatch', color: 0x3fae5a, spec: spec(46, 1, 1, 1, 1) },
  { name: 'Bọ Hung', price: 800, note: 'Bốc nhanh, thoát cua lẹ', body: 'buggy', color: 0xe0a021, spec: spec(46.2, 1.06, 1, 1, 1) },
  { name: 'Chuồn Chuồn', price: 1600, note: 'Nhẹ tay lái, dễ canh cua', body: 'coupe', color: 0x2f8fd6, spec: spec(46.6, 1, 1.06, 1.03, 1) },
  { name: 'Trâu Điên', price: 2800, note: 'Máy khỏe, xả N2O dài hơi', body: 'muscle', color: 0x7a2230, spec: spec(47.2, 1.05, 0.98, 1, 1.06) },
  { name: 'Cá Mập', price: 4500, note: 'Lao thẳng cực gắt', body: 'wedge', color: 0x5b6f86, spec: spec(47.4, 1.03, 1.03, 1.04, 1.04) },
  { name: 'Kiến Lửa', price: 7000, note: 'Bánh hở, bám đường như dán', body: 'formula', color: 0xe2432a, spec: spec(47.6, 1.1, 1.06, 1.04, 1.02) },
  { name: 'Đom Đóm', price: 10_000, note: 'Drift là đầy bình', body: 'capsule', color: 0x1fb9a6, spec: spec(47.9, 1.08, 1.04, 1.1, 1.08) },
  { name: 'Rồng Lửa', price: 15_000, note: 'Trùm cuối của gara', body: 'dragon', color: 0xc21f1f, spec: spec(48.3, 1.12, 1.05, 1.1, 1.12) },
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
  top: [
    { name: 'Không gắn', price: 0, color: null },
    { name: 'Nón lá', price: 700, color: 0xe8d5a0 },
    { name: 'Lồng đèn', price: 900, color: 0xe03a2a },
    { name: 'Tai mèo', price: 900, color: 0x2b2d33 },
    { name: 'Ổ bánh mì', price: 1200, color: 0xd99a4a },
    { name: 'Ván lướt', price: 1200, color: 0x2fb6c9 },
    { name: 'Vương miện', price: 2000, color: 0xf0c23a },
  ],
};

export const listOf = (kind: Kind): readonly Item[] => (kind === 'car' ? CARS : ITEMS[kind]);
