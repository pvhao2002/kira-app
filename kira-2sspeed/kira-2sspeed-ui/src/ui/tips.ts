import type { Steering } from './coach';

const KEYS = [
  'Nhấn ↑ đúng lúc đèn xanh bật thì xe được đẩy một đoạn.',
  'Nhả Shift rồi nhấn W: đầu xe thẳng lại và phun nhỏ. Không tốn bình.',
  'Nhả Shift mà vẫn giữ hướng thì xe trượt tiếp. Bẻ ngược lại là thẳng đầu xe.',
  'Phun nhỏ xong nháy drift thêm một cái rồi nhấn W: phun đôi.',
  'Bình N2O để dành cho đường thẳng, xả giữa cua dễ đụng rào.',
];
const THUMBS = ['Bình N2O để dành cho đường thẳng, xả giữa cua dễ đụng rào.'];
const PAD = [
  'Nhấn RT đúng lúc đèn xanh bật thì xe được đẩy một đoạn.',
  'Nhả A rồi nhấn B: đầu xe thẳng lại và phun nhỏ. Không tốn bình.',
  'Cần trái đẩy nhẹ thì lái nhẹ. Vào cua gắt mới cần đẩy hết.',
];
const BOTH = [
  'Huy chương tính theo thời gian, về nhì vẫn lấy được vàng.',
  'Mũi tên sáng trên mặt đường đẩy xe đi nhanh hơn. Cán qua hết nha.',
  'Máy chạy mạnh yếu theo bạn. Muốn cố định thì chỉnh ở trang Chọn map.',
  'Drift càng dài, bình đầy càng nhanh. Trữ được hai bình.',
  'Đường của ngày thưởng gấp đôi xu. Vào mục Hôm nay là thấy.',
];

/** Something about the game for race number `n`. */
export function tipFor(by: Steering, n: number): string {
  const list = by === 'keys' ? [...KEYS, ...BOTH] : by === 'pad' ? [...PAD, ...THUMBS, ...BOTH] : [...THUMBS, ...BOTH];
  return list[n % list.length];
}
