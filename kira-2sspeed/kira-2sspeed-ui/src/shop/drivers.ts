import type { CarSpec } from '../sim/car';
import { CARS, KINDS, type Look } from './catalog';

/** What the driver has something to say about in a race. */
export type Cue = 'drift' | 'pad' | 'top';

export interface Driver {
  name: string;
  role: string;
  /** 0 to 100, as on the bars. `EVEN` leaves the vehicle as it was built. */
  stats: Record<'top' | 'grip' | 'boost', number>;
  /** Over the radio, taken in turn. */
  radio: Record<Cue, readonly string[]>;
}

const EVEN = 75;

/** In the order of `ITEMS.who`: a player's driver is the person they chose to be. */
export const DRIVERS: readonly Driver[] = [
  {
    name: 'Alex', role: 'Cân bằng, chuyên drift', stats: { top: 80, grip: 92, boost: 76 },
    radio: {
      drift: ['Giữ ga, ôm cua!', 'Đuôi văng đẹp!', 'Trượt ngọt thật!'],
      pad: ['Có đà, bứt luôn!', 'Ăn trọn đệm!'],
      top: ['Kịch kim rồi!', 'Hết ga, hết số!'],
    },
  },
  {
    name: 'Elena', role: 'Tốc độ, chuyên N2O', stats: { top: 92, grip: 64, boost: 92 },
    radio: {
      drift: ['Quét đuôi cái nào!', 'Khói bay kìa!', 'Cua này của mình!'],
      pad: ['Vút luôn!', 'Thích quá, nữa đi!'],
      top: ['Ai theo kịp không?', 'Gió ù cả tai!'],
    },
  },
  {
    name: 'Khoa', role: 'Dễ lái, đều mọi mặt', stats: { top: 82, grip: 82, boost: 84 },
    radio: {
      drift: ['Ối, trượt nè!', 'Nghiêng xíu cho vui!', 'Cua này dễ mà!'],
      pad: ['Bay luôn!', 'Nhanh dữ thần!'],
      top: ['Phóng hết cỡ rồi!', 'Tóc bay hết trơn!'],
    },
  },
  {
    name: 'Akari', role: 'Ôm cua, giữ đà', stats: { top: 86, grip: 78, boost: 84 },
    radio: {
      drift: ['Nghe gió mà cua.', 'Một đường là đủ.', 'Trượt như lá rơi.'],
      pad: ['Mượn đà.', 'Đi nhé.'],
      top: ['Lặng mà nhanh.', 'Phía trước trống rồi.'],
    },
  },
];

export const STATS: readonly { key: keyof Driver['stats']; label: string }[] = [
  { key: 'top', label: 'Tốc độ tối đa' },
  { key: 'grip', label: 'Bám drift' },
  { key: 'boost', label: 'N2O' },
];

const WHO = KINDS.indexOf('who');

export const driverOf = (look: Look): Driver => DRIVERS[look[WHO]] ?? DRIVERS[0];

/**
 * The vehicle as this driver gets it to run. The factors are weighed so that all take the same time over all streets together, within
 * one percent, whether or not the player drifts (`drivers.test.ts`): good driving still decides.
 */
export function specOf(look: Look): CarSpec {
  const { spec } = CARS[look[0]] ?? CARS[0];
  const { top, grip, boost } = driverOf(look).stats;
  return {
    vMax: spec.vMax * (1 + (top - EVEN) * 0.0009),
    accel: spec.accel,
    handling: spec.handling * (1 + (grip - EVEN) * 0.0012),
    drift: spec.drift * (1 + (grip - EVEN) * 0.007),
    nitro: spec.nitro * (1 + (boost - EVEN) * 0.006),
  };
}
