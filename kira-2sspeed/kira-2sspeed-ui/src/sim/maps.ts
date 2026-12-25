import { buildTrack, type MapDef, type Track } from './track';

/**
 * Ten famous streets, closed for a race. Each lap is laid out for driving and follows the blocks around its street only
 * loosely. Order is wire format (rooms send the index): append, never reorder. The scenery is built from the same data
 * by `kira-2sspeed/art`: after changing a road here, rebuild that map.
 */
export const MAPS: MapDef[] = [
  {
    id: 'nguyen-hue', city: 'sg', name: 'Nguyễn Huệ', level: 1, laps: 2,
    note: 'Đại lộ rộng từ Ủy ban Thành phố ra bờ sông, chiều muộn',
    path: '230 L90@40 110 L90@40 90 R45@60 20 L45@60 * L90@40 * L90@40 170',
    widths: [[0, 26], [0.2, 24], [0.75, 23], [0.9, 26]],
    heights: [[0, 0]],
    pads: [[0.1, 0], [0.45, -4], [0.7, 4]],
  },
  {
    id: 'dong-khoi', city: 'sg', name: 'Đồng Khởi', level: 2, laps: 2,
    note: 'Từ nhà thờ Đức Bà xuống Nhà hát Thành phố, nắng sáng',
    path: '150 R30@90 40 L30@90 80 L90@36 * L90@36 120 L30@80 R30@80 * L90@36 40 R50@42 L100@46 R50@42 40 L90@36 120',
    widths: [[0, 23], [0.12, 22], [0.3, 20], [0.9, 23]],
    heights: [[0, 3], [0.3, 0], [0.55, 0], [0.8, 3]],
    pads: [[0.08, 0], [0.5, 3], [0.94, -3]],
  },
  {
    id: 'ben-thanh', city: 'sg', name: 'Lê Lợi', level: 3, laps: 2,
    note: 'Vòng xoay trước chợ Bến Thành giữa trưa nắng',
    path: '190 R40@50 L130@46 * L90@36 90 R45@55 L45@55 * L90@36 60 R30@70 L30@70 40 L90@36 150',
    widths: [[0, 24], [0.15, 24], [0.35, 20], [0.8, 20], [0.92, 24]],
    heights: [[0, 0]],
    pads: [[0.05, 0], [0.4, -3], [0.93, 4]],
  },
  {
    id: 'bui-vien', city: 'sg', name: 'Bùi Viện', level: 5, laps: 2,
    note: 'Phố Tây ban đêm, đèn neon hai bên, cua vuông liên tục',
    path: '130 L90@30 50 R90@30 40 L90@30 60 L90@30 * R90@30 30 L90@30 70 L90@30 * L90@30 90',
    widths: [[0, 22], [0.06, 20], [0.14, 16], [0.9, 17], [0.96, 22]],
    heights: [[0, 0]],
    pads: [[0.05, 0], [0.48, 0], [0.86, 0]],
  },
  {
    id: 'bach-dang', city: 'sg', name: 'Bến Bạch Đằng', level: 3, laps: 2,
    note: 'Chạy dọc sông Sài Gòn lúc hoàng hôn rồi lao qua cầu',
    path: '240 L25@160 80 R25@160 60 L90@55 * L90@60 150 R30@90 60 L30@90 * L60@60 70 L30@80 110 L90@50 130',
    widths: [[0, 25], [0.3, 24], [0.42, 20], [0.62, 20], [0.75, 23]],
    heights: [[0, 0], [0.28, 0], [0.4, 9], [0.58, 9], [0.72, 0]],
    pads: [[0.12, 0], [0.5, 0], [0.9, -5]],
  },
  {
    id: 'ho-guom', city: 'hn', name: 'Hồ Gươm', level: 1, laps: 2,
    note: 'Một vòng quanh Hồ Gươm, sương sớm và hàng liễu',
    path: '200 L20@260 120 L70@70 * L90@60 * R20@160 60 L30@160 90 L80@60 170 L90@60 120',
    widths: [[0, 24], [0.4, 22], [0.8, 22]],
    heights: [[0, 0]],
    pads: [[0.1, 0], [0.55, 4], [0.85, -4]],
  },
  {
    id: 'pho-co', city: 'hn', name: 'Hàng Đào', level: 5, laps: 2,
    note: 'Phố cổ lúc lên đèn, đường hẹp, nhà ống và đèn lồng',
    path: '120 R20@80 50 L40@60 40 L70@32 60 R90@30 40 L90@30 * L90@30 50 R60@34 30 L60@34 60 R45@40 15 L45@40 * L90@30 100 R45@36 L45@36 100 L90@30 110',
    widths: [[0, 22], [0.06, 20], [0.13, 16], [0.9, 16], [0.96, 22]],
    heights: [[0, 0]],
    pads: [[0.05, 0], [0.42, 0], [0.8, 0]],
  },
  {
    id: 'trang-tien', city: 'hn', name: 'Tràng Tiền', level: 3, laps: 2,
    note: 'Thẳng tới Nhà hát Lớn, phố Pháp trong nắng chiều',
    path: '220 L90@40 110 R60@44 40 L60@44 * L90@36 70 R45@50 L90@50 R45@50 * L90@36 140 R30@60 L30@60 70 L90@36 130',
    widths: [[0, 24], [0.15, 23], [0.35, 20], [0.85, 21], [0.95, 24]],
    heights: [[0, 0]],
    pads: [[0.07, 0], [0.45, -3], [0.94, 3]],
  },
  {
    id: 'thanh-nien', city: 'hn', name: 'Thanh Niên', level: 2, laps: 2,
    note: 'Con đường giữa Hồ Tây và Trúc Bạch lúc mặt trời lặn',
    path: '180 L25@200 120 R40@160 100 L35@120 60 L80@50 * L80@55 70 R30@90 80 L60@90 * L70@55 60 L80@55 110',
    widths: [[0, 23], [0.3, 22], [0.7, 20], [0.95, 23]],
    heights: [[0, 1], [0.4, 1], [0.55, 4], [0.7, 4], [0.85, 1]],
    pads: [[0.12, 0], [0.38, -3], [0.75, 3]],
  },
  {
    id: 'phan-dinh-phung', city: 'hn', name: 'Phan Đình Phùng', level: 4, laps: 2,
    note: 'Hai hàng cây cổ thụ mùa lá vàng, vòng qua bốt Hàng Đậu',
    path: '260 R60@42 L150@42 * L90@36 100 R35@60 L70@60 R35@60 * L90@36 70 L90@36 190',
    widths: [[0, 23], [0.2, 21], [0.35, 19], [0.85, 20], [0.95, 23]],
    heights: [[0, 0]],
    pads: [[0.1, 0], [0.5, 3], [0.92, 0]],
  },
];

/**
 * Laps of a race on `map` when `laps` were asked for. A road with two ends is driven once, and so is a loop that is long
 * enough for a whole race when it was drawn by lot. The service has the same rule (`Rooms.laps`).
 */
export const lapsOn = (map: MapDef, laps: number, drawn = false): number => (map.open || (drawn && map.laps === 1) ? 1 : laps);

/** The distance in words. */
export const courseText = (map: MapDef, laps: number): string => (map.open ? 'một chặng' : `${laps} vòng`);

const built: Track[] = [];

/** The road of a map, worked out once. */
export const trackOf = (map: number): Track => (built[map] ??= buildTrack(MAPS[map]));
