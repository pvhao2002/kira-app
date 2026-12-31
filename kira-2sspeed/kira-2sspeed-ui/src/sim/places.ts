import { MAPS, trackOf } from './maps';
import type { Track } from './track';

/** Somewhere to be picked up or set down: what stands there and how many metres along the road. */
export interface Place {
  name: string;
  s: number;
}

/** Shortest and longest way somebody takes a ride for, metres. */
export const NEAR = 300;
export const FAR = 3000;

const list = (...all: [string, number][]): Place[] => all.map(([name, s]) => ({ name, s }));

/** In the order of `MAPS`; measured on the scenery (`StreetHead.marks` and `free`), streets without a landmark by their corners. Rooms and rides send the index: append at the end of a road only. */
export const PLACES: readonly (readonly Place[])[] = [
  list(['Phố đi bộ Nguyễn Huệ', 30], ['Ủy ban Thành phố', 262], ['Ngã tư Tôn Thất Thiệp', 660], ['Bờ sông Sài Gòn', 1040]),
  list(['Đầu đường Đồng Khởi', 40], ['Nhà hát Thành phố', 392], ['Nhà thờ Đức Bà', 740], ['Công viên Chi Lăng', 1150], ['Bưu điện Trung tâm', 1520]),
  list(['Đường Lê Lợi', 30], ['Chợ Bến Thành', 279], ['Đầu đường Hàm Nghi', 690], ['Góc đường Pasteur', 1040]),
  list(['Đầu phố Bùi Viện', 30], ['Ngã tư Đỗ Quang Đẩu', 390], ['Góc Đề Thám', 760], ['Công viên 23 Tháng 9', 1040]),
  list(['Cột cờ Thủ Ngữ', 40], ['Bến tàu buýt sông', 443], ['Bến Nhà Rồng', 1310], ['Công viên bến Bạch Đằng', 1580]),
  list(['Nhìn ra Tháp Rùa', 100], ['Phố Hàng Khay', 480], ['Bưu điện Hà Nội', 780], ['Cầu Thê Húc', 1050]),
  list(['Phố Hàng Đào', 40], ['Phố Hàng Mã', 420], ['Chợ Đồng Xuân', 760], ['Ô Quan Chưởng', 1114]),
  list(['Phố Tràng Tiền', 40], ['Nhà hát Lớn', 270], ['Phố Ngô Quyền', 640], ['Phố Hai Bà Trưng', 1080]),
  list(['Đầu đường Thanh Niên', 60], ['Chùa Trấn Quốc', 300], ['Hồ Trúc Bạch', 960], ['Đền Quán Thánh', 1500], ['Dốc Yên Phụ', 1980]),
  list(['Cửa Bắc Hoàng thành', 126], ['Bốt Hàng Đậu', 390], ['Nhà thờ Cửa Bắc', 667], ['Vườn hoa Vạn Xuân', 1080]),
  list(['Cổng UTE', 68], ['Khu du lịch Suối Tiên', 1825], ['Đại học Quốc gia', 2273], ['Nhà văn hóa Sinh viên', 2458], ['Hồ Đá', 3130], ['KTX khu B', 3843], ['Phố Lê Văn Chí', 4700]),
  list(['Chợ Thủ Đức', 109], ['Cổng UTE', 545], ['Ga metro Thủ Đức', 880], ['Ga metro Thảo Điền', 1998], ['Đường Nguyễn Hữu Cảnh', 3100], ['Cầu Ba Son', 4054], ['Phố đi bộ Nguyễn Huệ', 4770]),
  list(['Ga quốc nội', 95], ['Đường Hoàng Văn Thụ', 860], ['Chùa Vĩnh Nghiêm', 1580], ['Dinh Độc Lập', 1985], ['Đường Khánh Hội', 3200], ['Đường Nguyễn Hữu Thọ', 4000], ['Cầu Ánh Sao', 5200]),
  list(['Sân khấu phố Nhật', 62], ['Hẻm lồng đèn đỏ', 480], ['Góc Lê Thánh Tôn', 800], ['Đường Lý Tự Trọng', 1130]),
  list(['Đường Trần Duy Hưng', 60], ['Phố Nguyễn Chí Thanh', 850], ['Bờ sông Tô Lịch', 1300], ['Siêu thị Trần Duy Hưng', 1740], ['Trung tâm Hội nghị', 2133]),
  list(['Đường Nguyễn Đình Thi', 560], ['Đền Quán Thánh', 1024], ['Chùa Trấn Quốc', 1243], ['Chợ hoa Quảng An', 2105], ['Phủ Tây Hồ', 2366], ['Đầm sen Quảng Bá', 2620], ['Vòng quay Nhật Chiêu', 3594], ['Đường Vệ Hồ', 4200]),
  list(['Cột mốc số 0', 126], ['Cổng trời Quản Bạ', 1280], ['Dốc Thẩm Mã', 1794], ['Lô Lô Chải', 2640], ['Chợ Đồng Văn', 3095], ['Đèo Mã Pí Lèng', 3599], ['Thị trấn Mèo Vạc', 3902], ['Nhà sàn Du Già', 4800]),
  list(['THPT Xuân Lộc', 166], ['Đường Hùng Vương', 900], ['Chợ Gia Ray', 1715], ['Ga Gia Ray', 1995], ['Rẫy tiêu', 3000], ['Chùa Gia Lào', 4554]),
  list(['Cổng UIT', 134], ['Nhà văn hóa Sinh viên', 980], ['Hồ Đá', 1915], ['KTX khu B', 2607], ['Đại học Quốc tế', 4235], ['KTX khu A', 4700]),
  list(['Thác Prenn', 136], ['Rừng thông cây số 7', 1330], ['Máng trượt Datanla', 2647], ['Thác Datanla', 2898], ['Ga cáp treo Robin', 4193], ['Cửa ngõ Đà Lạt', 4796]),
  list(['Nhà văn hóa Sinh viên', 63], ['Trường Nhân Văn', 313], ['Đại học Tự Nhiên', 842], ['Quán cơm tấm Hồ Đá', 1787], ['KTX khu B', 2550], ['Khoa Y', 3473], ['Trường Bách Khoa', 4418], ['KTX khu A', 4734]),
  list(['Chợ Bến Thành', 100], ['Góc đường Pasteur', 590], ['Ủy ban Thành phố', 740], ['Phố đi bộ Nguyễn Huệ', 1100], ['Bến Bạch Đằng', 1640], ['Cầu Ba Son', 2560], ['Thủ Thiêm', 3010]),
];

/** Metres from one place on the road to another, the way the road runs: round again on a loop, `Infinity` when an open road does not lead there. */
export function distance(t: Track, from: number, to: number): number {
  const m = to - from;
  return m >= 0 ? m : t.open ? Infinity : m + t.length;
}

/** Where one can be taken from there. */
export function reachable(map: number, from: number): number[] {
  const all = PLACES[map];
  return all.flatMap(({ s }, i) => {
    const m = distance(trackOf(map), all[from].s, s);
    return m >= NEAR && m <= FAR ? [i] : [];
  });
}

/** Any place with somewhere to go, and one of those. */
export function someTrip(map: number, random: () => number): { from: number; to: number } {
  const pairs = PLACES[map].flatMap((_, from) => reachable(map, from).map((to) => ({ from, to })));
  return pairs[Math.floor(random() * pairs.length)];
}

if (PLACES.length !== MAPS.length) throw new Error('Every map needs its places');
