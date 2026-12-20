/**
 * The only place the brand, the affiliate disclosure and the contact address are declared (plan: owner task 1).
 * The name is a placeholder until the owner picks one ("Smart Life" clashes with Tuya's app).
 */
export const site = {
  name: 'Smart Life',
  tagline: 'Chọn đồ dùng hằng ngày, có lý do rõ ràng',
  origin: process.env.SL_PUBLIC_ORIGIN ?? 'https://smartlife.kira.id.vn',
  locale: 'vi-VN',
  contactEmail: 'lienhe@smartlife.kira.id.vn',
  disclosure:
    'Một số link trong trang là link tiếp thị liên kết. Khi bạn mua qua link, chúng tôi có thể nhận hoa hồng từ sàn, giá bạn trả không đổi. Lựa chọn sản phẩm không phụ thuộc vào hoa hồng.'
} as const;
