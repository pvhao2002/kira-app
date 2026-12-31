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
  {
    name: 'Vy', role: 'Êm tay, giữ ga đều', stats: { top: 84, grip: 84, boost: 80 },
    radio: {
      drift: ['Lượn nhẹ thôi nha!', 'Êm ru luôn!', 'Cua này xinh ghê!'],
      pad: ['Lướt đi nào!', 'Nhẹ như bay!'],
      top: ['Gió mát quá chừng!', 'Chạy hết cỡ rồi đó!'],
    },
  },
  {
    name: 'Mia', role: 'Bứt tốc theo nhịp', stats: { top: 88, grip: 71, boost: 89 },
    radio: {
      drift: ['Vào điệp khúc nè!', 'Trượt đúng nhịp!', 'Lên tông rồi nha!'],
      pad: ['Nhịp này nhanh lắm!', 'Quẩy lên!'],
      top: ['Nốt cao nhất rồi!', 'Cả phố nghe máy hát!'],
    },
  },
  {
    name: 'Na', role: 'Thảnh thơi, cua mượt', stats: { top: 80, grip: 86, boost: 82 },
    radio: {
      drift: ['Như lướt sóng vậy!', 'Sóng tới nè!', 'Nghiêng theo gió thôi!'],
      pad: ['Sóng đẩy đi nè!', 'Đã quá!'],
      top: ['Biển gọi rồi!', 'Chạy một mạch ra biển!'],
    },
  },
  {
    name: 'Lily', role: 'Chạy thẳng là mê', stats: { top: 90, grip: 70, boost: 88 },
    radio: {
      drift: ['Ôm sát vô nào!', 'Đường cong đẹp đó!', 'Khéo chưa!'],
      pad: ['Nhanh nữa lên!', 'Có đà rồi đó!'],
      top: ['Đường thẳng là của mình!', 'Không ai chắn nổi!'],
    },
  },
  {
    name: 'Thu', role: 'Bình tĩnh, bám đường', stats: { top: 81, grip: 89, boost: 78 },
    radio: {
      drift: ['Cứ từ từ mà cua.', 'Bám chắc lắm.', 'Đẹp, giữ vậy nha.'],
      pad: ['Tranh thủ chút.', 'Đi trước nha.'],
      top: ['Vậy là hết ga rồi.', 'Ngồi yên mà vẫn bay.'],
    },
  },
  {
    name: 'Ruby', role: 'Nóng máy, ham dẫn đầu', stats: { top: 91, grip: 67, boost: 90 },
    radio: {
      drift: ['Nhường đường cho mình!', 'Cháy lốp rồi!', 'Nóng rồi nha!'],
      pad: ['Đốt luôn!', 'Ai cản nổi!'],
      top: ['Vạch đích đâu rồi?', 'Đỏ đồng hồ luôn!'],
    },
  },
  {
    name: 'Yuki', role: 'Nhanh gọn, dễ bứt', stats: { top: 86, grip: 75, boost: 87 },
    radio: {
      drift: ['Trượt như trên tuyết!', 'Gọn gàng ghê!', 'Lướt cái vèo!'],
      pad: ['Vèo!', 'Bật lên nào!'],
      top: ['Tóc bảy màu thành một màu!', 'Nhanh hơn tàu rồi!'],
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
