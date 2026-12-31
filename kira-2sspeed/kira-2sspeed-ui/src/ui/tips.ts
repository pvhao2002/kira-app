import type { Steering } from './coach';

const KEYS = [
  'Nhấn ↑ đúng lúc đèn xanh bật thì xe được đẩy một đoạn.',
  'Vừa hết drift, nhấn W ngay để phun nhỏ. Không tốn bình.',
  'Bình N2O để dành cho đường thẳng, xả giữa cua dễ đụng rào.',
];
const THUMBS = ['Bình N2O để dành cho đường thẳng, xả giữa cua dễ đụng rào.'];
const BOTH = [
  'Huy chương tính theo thời gian, về nhì vẫn lấy được vàng.',
  'Mũi tên sáng trên mặt đường đẩy xe đi nhanh hơn. Cán qua hết nha.',
  'Máy chạy mạnh yếu theo bạn. Muốn cố định thì chỉnh ở trang Chọn map.',
  'Drift càng dài, bình đầy càng nhanh. Trữ được hai bình.',
  'Đường của ngày thưởng gấp đôi xu. Vào mục Hôm nay là thấy.',
];

/** Something about the game for race number `n`. */
export function tipFor(by: Steering, n: number): string {
  const list = by === 'keys' ? [...KEYS, ...BOTH] : [...THUMBS, ...BOTH];
  return list[n % list.length];
}
