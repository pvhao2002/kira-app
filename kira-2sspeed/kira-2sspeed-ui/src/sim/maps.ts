import { buildTrack, type MapDef, type Track } from './track';

/**
 * Ten famous streets, closed for a race: a lap is laid out for driving and follows the blocks around its street only
 * loosely. From the eleventh on, the roads are those of the map: three ways across Saigon at two fifths of their length,
 * the block of Thái Văn Lung a third larger than it is, Trần Duy Hưng at three fifths, the shore of Hồ Tây at one third.
 * Order is wire format (rooms send the index): append, never reorder. The scenery is built from the same data by
 * `kira-2sspeed/art`: after changing a road here, rebuild that map.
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
  {
    id: 'ute', city: 'long', name: 'UTE – Hồ Đá', level: 3, laps: 1,
    note: 'Từ UTE ra Xa lộ, qua Suối Tiên, Làng Đại học, Hồ Đá rồi vòng về UTE',
    path: '130 L90@36 112 L90@40 143 L36@80 * L23@520 99 L77@45 L20@150 55 R30@70 L65@100 R76@50 27 L17@150 24 R12@150 24 L47@70 24 R48@70 24 L78@48 76 R12@250 103 L4@300 44 R47@300 L81@45 29 L42@80 R19@150 339 L102@45 306 R87@45 R13@200 * R31@160 92 L90@75 45 R127@38 90',
    widths: [[0, 23], [0.0204, 23], [0.037, 20], [0.0611, 20], [0.0962, 22], [0.1185, 27], [0.385, 27], [0.4072, 22], [0.4664, 19], [0.4886, 16], [0.6441, 16], [0.6848, 18], [0.7385, 20], [0.7625, 24], [0.8162, 24], [0.8366, 17], [0.918, 17], [0.9439, 20], [0.968, 23]],
    heights: [[0, 0], [0.1897, 0], [0.1973, 2.4], [0.2058, 2.4], [0.2134, 0], [0.4127, 0], [0.4312, 0], [0.4627, 5], [0.4923, 5], [0.5478, 0.4], [0.6052, 0.4], [0.6478, 4], [0.6811, 4], [0.7329, 0], [0.8477, 0], [0.8699, 3], [0.8976, 3], [0.9236, 0]],
    pads: [[0.1407, 0], [0.2887, -5], [0.7089, 0], [0.8736, 0]],
    lines: [[0, 'two'], [0.1009, 'fast'], [0.4064, 'two'], [0.4979, 'bare'], [0.6848, 'two'], [0.7514, 'fast'], [0.8181, 'two']],
  },
  {
    id: 'thu-duc', city: 'long', name: 'Thủ Đức – Nguyễn Huệ', level: 2, laps: 1, open: true,
    note: 'Từ chợ Thủ Đức dọc theo metro, qua cầu Sài Gòn, lên tới phố đi bộ',
    path: '140 L17@150 40 L16@150 60 R19@150 60 R21@120 50 L22@120 120 R112@45 520 L20@400 300 R70@260 620 L79@90 260 R96@90 180 L74@110 150 R18@150 60 L84@45 40 R19@200 60 R40@140 220 L15@150 40 R28@120 50 R105@40 400',
    widths: [[0, 24], [0.022, 24], [0.0459, 20], [0.1238, 20], [0.1398, 24], [0.1638, 28], [0.5273, 28], [0.5632, 24], [0.6111, 24], [0.6391, 22], [0.7549, 22], [0.7789, 24], [0.8987, 24], [0.9227, 25]],
    heights: [[0, 0], [0.2616, 0], [0.2876, 7], [0.3116, 7], [0.3395, 0], [0.4314, 0], [0.4634, 10], [0.4933, 10], [0.5273, 0], [0.6421, 0], [0.6541, 3.6], [0.6641, 3.6], [0.6761, 0]],
    pads: [[0.1118, 0], [0.2037, 5], [0.3795, -5], [0.5912, 0]],
    lines: [[0, 'two'], [0.1378, 'fast'], [0.5604, 'one'], [0.6401, 'fast'], [0.6781, 'one'], [0.7549, 'two'], [0.9187, 'one']],
  },
  {
    id: 'tan-son-nhat', city: 'long', name: 'Tân Sơn Nhất – Quận 7', level: 4, laps: 1, open: true,
    note: 'Rời sân bay, xuống Nam Kỳ Khởi Nghĩa, qua kênh Tẻ tới cầu Ánh Sao lúc lên đèn',
    path: '170 R116@60 260 R16@200 60 R21@150 50 L126@45 150 R24@150 330 R12@250 560 R24@180 200 R72@45 110 L87@45 L14@250 230 R106@50 170 L91@45 190 R32@160 330 R15@400 260 L17@250 90 L84@55 340 L24@250 100 R85@55 60 R60@180 160',
    widths: [[0, 24], [0.0277, 24], [0.0554, 25], [0.1034, 24], [0.1256, 19], [0.1588, 20], [0.2401, 19], [0.4247, 18], [0.5171, 18], [0.5854, 19], [0.6316, 22], [0.7018, 26], [0.7719, 26], [0.8126, 28], [0.8717, 26], [0.9104, 20], [0.9455, 19], [0.9788, 22]],
    heights: [[0, 0], [0.2493, 0], [0.2613, 4], [0.2705, 4], [0.2825, 0], [0.4506, 0], [0.4672, 6], [0.4783, 6], [0.4986, 0], [0.6279, 0], [0.6519, 8], [0.6722, 8], [0.6981, 0], [0.8606, 0], [0.8753, 4], [0.8864, 4], [0.9012, 0]],
    pads: [[0.0776, 0], [0.2216, 0], [0.325, 0], [0.8421, 5]],
    lines: [[0, 'one'], [0.1127, 'two'], [0.1994, 'one'], [0.2475, 'fast'], [0.2844, 'one'], [0.4247, 'two'], [0.4488, 'fast'], [0.5005, 'two'], [0.626, 'fast'], [0.9095, 'two']],
  },
  {
    id: 'thai-van-lung', city: 'sg', name: 'Thái Văn Lung', level: 4, laps: 2,
    note: 'Phố Nhật ở Quận 1 lúc lên đèn: hẻm đèn lồng đỏ, cua gắt quanh Nguyễn Siêu, Ngô Văn Năm',
    path: '207 L90@34 * L104@30 23 R44@45 15 L29@60 37 L11@80 46 L80@32 3 R83@32 * L83@34 230 L90@36 114',
    widths: [[0, 22], [0.118, 21], [0.2012, 18], [0.3747, 18], [0.4441, 16], [0.5621, 17], [0.7287, 18], [0.8605, 20], [0.9299, 22]],
    heights: [[0, 0]],
    pads: [[0.0763, 0], [0.2776, -3], [0.7981, 3]],
    lines: [[0, 'one']],
  },
  {
    id: 'tran-duy-hung', city: 'hn', name: 'Trần Duy Hưng', level: 2, laps: 2,
    note: 'Đại lộ hai chiều giữa rừng cao ốc, vượt sông Tô Lịch, quay đầu ở hai nút giao',
    path: '330 L7@400 * R31@55 L242@30 R31@55 470 R7@364 344 R10@364 87 R31@55 L242@30 R31@55 * L10@400 14',
    widths: [[0, 23], [0.1041, 22], [0.3415, 22], [0.3707, 20], [0.4165, 20], [0.4415, 22], [0.8122, 22], [0.8663, 20], [0.9163, 20], [0.9579, 23]],
    heights: [[0, 0], [0.227, 0], [0.2686, 6.4], [0.3061, 6.4], [0.3478, 0], [0.4373, 0], [0.479, 6.4], [0.5165, 6.4], [0.5581, 0]],
    pads: [[0.075, 0], [0.1958, -4], [0.6039, 4], [0.733, 0]],
    lines: [[0, 'one']],
  },
  {
    id: 'ho-tay', city: 'hn', name: 'Hồ Tây', level: 3, laps: 1,
    note: 'Trọn một vòng Hồ Tây lúc mặt trời lặn: chùa Trấn Quốc, phủ Tây Hồ, vòng quay ở Nhật Chiêu',
    path: '92 L45@110 55 L14@260 * L45@80 83 R36@80 122 L86@60 56 R33@150 100 L72@70 * L27@240 80 L80@60 135 R10@200 198 R84@55 73 R39@75 18 R54@75 71 L92@48 5 R102@46 91 L51@60 71 L45@80 133 L4@190 46 L94@50 49 R94@50 0 L116@42 149 R3@300 134 L8@300 123 L6@300 101 L12@300 38 L68@80 33 R47@80 110 R3@200 125',
    widths: [[0, 23], [0.0185, 22], [0.0617, 19], [0.1974, 20], [0.2242, 22], [0.2735, 22], [0.3044, 21], [0.3908, 20], [0.4587, 18], [0.5759, 18], [0.6664, 19], [0.7075, 18], [0.7733, 20], [0.905, 20], [0.9502, 22], [0.9749, 23]],
    heights: [[0, 0.6], [0.2057, 0.6], [0.2345, 1], [0.2735, 1], [0.3044, 2.6], [0.3661, 2.6], [0.4031, 0.8], [0.4998, 0.8], [0.5348, 0.6]],
    pads: [[0.0905, 0], [0.3209, -3], [0.4792, 0], [0.7816, 3], [0.8803, 0]],
    lines: [[0, 'two']],
  },
];

/** The maps in the order the picker shows them, one group after the other: their numbers only tell when they were made. */
export const SHOWN: readonly number[] = (['sg', 'hn', 'long'] as const).flatMap((city) => MAPS.flatMap((m, i) => (m.city === city ? [i] : [])));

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
