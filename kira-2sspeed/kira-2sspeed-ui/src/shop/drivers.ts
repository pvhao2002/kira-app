import type { CarSpec } from '../sim/car';
import type { Turn } from '../sim/story';
import { CARS, KINDS, type Look } from './catalog';

/** What the driver has something to say about in a race. */
export type Cue = 'drift' | 'pad' | 'top' | Turn | 'last' | 'win' | 'done';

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
      lead: ['Dẫn đầu rồi, giữ chắc!', 'Trước mặt trống trơn!'], pass: ['Qua một xe!', 'Lách đẹp đó!'],
      lost: ['Bị vượt rồi, bám theo!', 'Từ từ, còn đường mà!'], last: ['Chặng cuối, dốc hết sức!'],
      win: ['Nhất rồi! Đua sướng thật!'], done: ['Trận sau gỡ lại nha!'],
    },
  },
  {
    name: 'Elena', role: 'Tốc độ, chuyên N2O', stats: { top: 92, grip: 64, boost: 92 },
    radio: {
      drift: ['Quét đuôi cái nào!', 'Khói bay kìa!', 'Cua này của mình!'],
      pad: ['Vút luôn!', 'Thích quá, nữa đi!'],
      top: ['Ai theo kịp không?', 'Gió ù cả tai!'],
      lead: ['Ngôi đầu là của mình!', 'Nhìn đuôi xe mình nè!'], pass: ['Xin phép qua nha!', 'Thêm một người hít khói!'],
      lost: ['Ủa, dám vượt mình hả?', 'Đợi đó, tới liền!'], last: ['Cuối rồi, xả hết N2O!'],
      win: ['Biết ngay là thắng mà!'], done: ['Hôm nay nhường đó nha!'],
    },
  },
  {
    name: 'Khoa', role: 'Dễ lái, đều mọi mặt', stats: { top: 82, grip: 82, boost: 84 },
    radio: {
      drift: ['Ối, trượt nè!', 'Nghiêng xíu cho vui!', 'Cua này dễ mà!'],
      pad: ['Bay luôn!', 'Nhanh dữ thần!'],
      top: ['Phóng hết cỡ rồi!', 'Tóc bay hết trơn!'],
      lead: ['Ơ, mình đứng nhất nè!', 'Nhất rồi, run quá!'], pass: ['Vượt được rồi nè!', 'Chào bạn, mình đi trước!'],
      lost: ['Á, bị qua mặt rồi!', 'Bạn kia chạy ghê quá!'], last: ['Sắp tới rồi, ráng lên!'],
      win: ['Mình thắng thiệt hả?!'], done: ['Vui mà, đua nữa đi!'],
    },
  },
  {
    name: 'Akari', role: 'Ôm cua, giữ đà', stats: { top: 86, grip: 78, boost: 84 },
    radio: {
      drift: ['Nghe gió mà cua.', 'Một đường là đủ.', 'Trượt như lá rơi.'],
      pad: ['Mượn đà.', 'Đi nhé.'],
      top: ['Lặng mà nhanh.', 'Phía trước trống rồi.'],
      lead: ['Không còn ai phía trước.', 'Đường này của ta.'], pass: ['Một bóng nữa lùi lại.', 'Qua.'],
      lost: ['Cứ để họ đi trước.', 'Kiên nhẫn. Cua tới.'], last: ['Đoạn cuối. Dồn hết.'],
      win: ['Gươm đã vào vỏ.'], done: ['Thua một trận, hiểu một đường.'],
    },
  },
  {
    name: 'Vy', role: 'Êm tay, giữ ga đều', stats: { top: 84, grip: 84, boost: 80 },
    radio: {
      drift: ['Lượn nhẹ thôi nha!', 'Êm ru luôn!', 'Cua này xinh ghê!'],
      pad: ['Lướt đi nào!', 'Nhẹ như bay!'],
      top: ['Gió mát quá chừng!', 'Chạy hết cỡ rồi đó!'],
      lead: ['Mình dẫn đầu rồi nè!', 'Đứng nhất, thở đều nha!'], pass: ['Cho mình qua xíu nha!', 'Vượt êm ghê!'],
      lost: ['Thôi, bình tĩnh theo sau!', 'Không sao, còn cua mà!'], last: ['Đoạn cuối rồi, cố xíu!'],
      win: ['Về nhất rồi, vui quá!'], done: ['Chạy vậy là đẹp rồi!'],
    },
  },
  {
    name: 'Mia', role: 'Bứt tốc theo nhịp', stats: { top: 88, grip: 71, boost: 89 },
    radio: {
      drift: ['Vào điệp khúc nè!', 'Trượt đúng nhịp!', 'Lên tông rồi nha!'],
      pad: ['Nhịp này nhanh lắm!', 'Quẩy lên!'],
      top: ['Nốt cao nhất rồi!', 'Cả phố nghe máy hát!'],
      lead: ['Lên sân khấu chính rồi!', 'Đèn chiếu vô mình nè!'], pass: ['Đổi nhịp, vượt!', 'Thêm một fan phía sau!'],
      lost: ['Lạc nhịp rồi, vô lại nào!', 'Khoan, chưa hết bài mà!'], last: ['Điệp khúc cuối, bung!'],
      win: ['Cảm ơn, cảm ơn cả phố!'], done: ['Bis thêm trận nữa nha!'],
    },
  },
  {
    name: 'Na', role: 'Thảnh thơi, cua mượt', stats: { top: 80, grip: 86, boost: 82 },
    radio: {
      drift: ['Như lướt sóng vậy!', 'Sóng tới nè!', 'Nghiêng theo gió thôi!'],
      pad: ['Sóng đẩy đi nè!', 'Đã quá!'],
      top: ['Biển gọi rồi!', 'Chạy một mạch ra biển!'],
      lead: ['Đầu ngọn sóng rồi nè!', 'Phía trước toàn gió!'], pass: ['Lướt qua nha bạn!', 'Sóng sau xô sóng trước!'],
      lost: ['Sóng đánh văng rồi!', 'Chờ con sóng kế nha!'], last: ['Tới bờ rồi, lướt nốt!'],
      win: ['Nhất rồi, đi tắm biển thôi!'], done: ['Trời đẹp, chạy tiếp ha!'],
    },
  },
  {
    name: 'Lily', role: 'Chạy thẳng là mê', stats: { top: 90, grip: 70, boost: 88 },
    radio: {
      drift: ['Ôm sát vô nào!', 'Đường cong đẹp đó!', 'Khéo chưa!'],
      pad: ['Nhanh nữa lên!', 'Có đà rồi đó!'],
      top: ['Đường thẳng là của mình!', 'Không ai chắn nổi!'],
      lead: ['Mình dẫn đoàn rồi đó!', 'Ai theo thì theo nhé!'], pass: ['Vượt phải nha!', 'Bái bai người đẹp!'],
      lost: ['Này, đường của mình mà!', 'Tới đường thẳng rồi biết!'], last: ['Thẳng tới đích luôn nào!'],
      win: ['Vô địch, không bàn cãi!'], done: ['Suýt nữa thôi à!'],
    },
  },
  {
    name: 'Thu', role: 'Bình tĩnh, bám đường', stats: { top: 81, grip: 89, boost: 78 },
    radio: {
      drift: ['Cứ từ từ mà cua.', 'Bám chắc lắm.', 'Đẹp, giữ vậy nha.'],
      pad: ['Tranh thủ chút.', 'Đi trước nha.'],
      top: ['Vậy là hết ga rồi.', 'Ngồi yên mà vẫn bay.'],
      lead: ['Đứng đầu rồi, đừng vội.', 'Giữ vậy là được.'], pass: ['Qua rồi, đi tiếp thôi.', 'Từng xe một.'],
      lost: ['Không sao, cứ bám.', 'Họ vội, mình thì không.'], last: ['Đoạn cuối, tập trung nha.'],
      win: ['Thấy chưa, cứ từ từ là tới.'], done: ['Ổn mà, lần sau sẽ khác.'],
    },
  },
  {
    name: 'Ruby', role: 'Nóng máy, ham dẫn đầu', stats: { top: 91, grip: 67, boost: 90 },
    radio: {
      drift: ['Nhường đường cho mình!', 'Cháy lốp rồi!', 'Nóng rồi nha!'],
      pad: ['Đốt luôn!', 'Ai cản nổi!'],
      top: ['Vạch đích đâu rồi?', 'Đỏ đồng hồ luôn!'],
      lead: ['Đúng chỗ của mình rồi!', 'Dẫn đầu là phải!'], pass: ['Tránh ra nào!', 'Một người nữa bị bỏ lại!'],
      lost: ['Cái gì? Trả chỗ đây!', 'Giờ mới nóng thật nè!'], last: ['Cuối rồi, đốt hết xăng!'],
      win: ['Nhất! Còn ai nữa không?'], done: ['Chưa xong đâu, đua lại!'],
    },
  },
  {
    name: 'Yuki', role: 'Nhanh gọn, dễ bứt', stats: { top: 86, grip: 75, boost: 87 },
    radio: {
      drift: ['Trượt như trên tuyết!', 'Gọn gàng ghê!', 'Lướt cái vèo!'],
      pad: ['Vèo!', 'Bật lên nào!'],
      top: ['Tóc bảy màu thành một màu!', 'Nhanh hơn tàu rồi!'],
      lead: ['Số một, gọn lẹ!', 'Phía trước sạch bóng!'], pass: ['Vụt qua luôn!', 'Chớp mắt cái là qua!'],
      lost: ['Ơ, trơn tay rồi!', 'Chờ chút, tăng tốc nè!'], last: ['Nước rút, bật hết đèn!'],
      win: ['Xong! Nhanh hơn dự tính!'], done: ['Lần sau nhanh hơn nữa!'],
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
