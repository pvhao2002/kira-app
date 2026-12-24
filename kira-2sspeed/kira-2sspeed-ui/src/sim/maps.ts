import { buildTrack, type MapDef, type Track } from './track';

/** Order is wire format (rooms send the index): append, never reorder. */
export const MAPS: MapDef[] = [
  {
    id: 'pho-long-den',
    name: 'Phố Lồng Đèn',
    note: 'Phố cổ lúc chạng vạng, đường rộng, cua êm',
    level: 1,
    laps: 3,
    width: 22,
    path: '* L90@55 90 R60@60 40 L60@60 60 L90@55 180 L90@60 * L90@55 70',
    heights: [[0, 0], [0.42, 0], [0.49, 6], [0.52, 6], [0.59, 0]],
    pads: [[0.125, 0], [0.55, -5], [0.74, 5]],
    theme: 'den',
  },
  {
    id: 'vinh-da-voi',
    name: 'Vịnh Đá Vôi',
    note: 'Đường ven biển, cầu dài qua vịnh, cua rộng tốc độ cao',
    level: 2,
    laps: 2,
    width: 22,
    path: '* L45@110 70 R70@90 60 L115@75 160 L60@60 40 R40@70 40 L100@55 90 R25@130 30 L50@130 30 R25@130 * L80@65 70 L70@60 70',
    heights: [[0, 6], [0.05, 6], [0.2, 16], [0.36, 7], [0.52, 7], [0.62, 12], [0.7, 18], [0.76, 18], [0.92, 6]],
    pads: [[0.06, 4], [0.35, 0], [0.77, -4]],
    theme: 'bien',
  },
  {
    id: 'doi-cat-bay',
    name: 'Đồi Cát Bay',
    note: 'Đồi cát lúc hoàng hôn, lên xuống dốc và những cú bay',
    level: 3,
    laps: 2,
    width: 24,
    path: '* L120@70 140 R150@55 80 L180@34 160 R60@70 60 L90@60 150 L90@60 60 R40@80 50 L80@80 50 R40@80 * L90@55 70',
    heights: [
      [0, 4], [0.07, 4], [0.145, 8], [0.168, 14.5], [0.195, 7.5], [0.22, 7.5], [0.3, 20], [0.39, 20], [0.435, 7], [0.545, 7],
      [0.585, 18.5], [0.612, 10.5], [0.7, 10.5], [0.78, 16], [0.86, 6], [0.95, 4],
    ],
    pads: [[0.035, 0], [0.5, 0], [0.885, 5]],
    theme: 'cat',
  },
  {
    id: 'deo-may-trang',
    name: 'Đèo Mây Trắng',
    note: 'Cua tay áo leo đèo giữa ruộng bậc thang rồi lao dốc',
    level: 4,
    laps: 2,
    width: 18,
    path: '* L90@40 130 R180@26 80 L180@26 80 R180@26 80 L180@26 210 L90@45 50 R30@70 30 L60@70 30 R30@70 40 L90@50 40 R45@60 60 L45@60 * L90@45 70',
    heights: [[0, 0], [0.06, 0], [0.5, 46], [0.58, 46], [0.88, 0]],
    pads: [[0.03, 0], [0.47, 3], [0.9, -3]],
    theme: 'nui',
  },
  {
    id: 'do-thi-neon',
    name: 'Đô Thị Neon',
    note: 'Phố đêm nhiều cua vuông gắt, cầu vượt cắt ngang thành phố',
    level: 5,
    laps: 2,
    width: 18,
    path: '* R90@30 70 L90@28 40 R90@28 70 R90@30 120 R45@50 30 L45@50 40 R90@30 * L90@30 110 L90@30 60 R90@28 40 L90@28 70 L90@30 80',
    heights: [[0, 0], [0.22, 0], [0.29, 6], [0.33, 6], [0.4, 0], [0.5, 0], [0.575, 9.5], [0.625, 9.5], [0.71, 0]],
    pads: [[0.05, 0], [0.37, 3], [0.66, -3]],
    theme: 'neon',
  },
];

const built: Track[] = [];

/** The road of a map, worked out once. */
export const trackOf = (map: number): Track => (built[map] ??= buildTrack(MAPS[map]));
