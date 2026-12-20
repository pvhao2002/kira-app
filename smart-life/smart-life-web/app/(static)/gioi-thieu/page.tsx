import Link from 'next/link';
import {site} from '@/lib/site';
import {StaticPage, staticMeta} from '../StaticPage';

export const metadata = staticMeta('Giới thiệu', '/gioi-thieu', `${site.name} làm gì và chọn sản phẩm theo cách nào.`);

export default function About() {
  return (
    <StaticPage title={`Về ${site.name}`}>
      <p>{site.name} viết hướng dẫn chọn đồ dùng cho học tập, làm việc và gia đình. Mỗi bài bắt đầu từ một nhu cầu cụ thể, nêu tiêu chí nên xem, rồi mới tới sản phẩm.</p>
      <h2>Cách chúng tôi chọn</h2>
      <ul>
        <li>So thông số với nhu cầu thật, không chọn theo độ nổi tiếng.</li>
        <li>Mỗi gợi ý ghi rõ hợp với ai và điều cần lưu ý.</li>
        <li>Giá chỉ hiện ở trang sản phẩm, kèm thời điểm kiểm. Chúng tôi không dựng đánh giá sao hay số người mua.</li>
      </ul>
      <h2>Sửa sai</h2>
      <p>Nếu thấy thông tin sai hoặc đã cũ, bạn <Link href="/lien-he">báo cho chúng tôi</Link>. Bài được sửa sẽ ghi ngày cập nhật.</p>
    </StaticPage>
  );
}
