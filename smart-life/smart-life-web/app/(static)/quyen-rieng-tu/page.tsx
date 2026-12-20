import Link from 'next/link';
import {site} from '@/lib/site';
import {StaticPage, staticMeta} from '../StaticPage';

export const metadata = staticMeta('Quyền riêng tư', '/quyen-rieng-tu', `${site.name} thu thập những dữ liệu nào và vì sao.`);

export default function Privacy() {
  return (
    <StaticPage title="Quyền riêng tư">
      <p>Trang này không yêu cầu tài khoản và không dùng cookie quảng cáo. Video chỉ tải từ YouTube khi bạn bấm phát.</p>
      <h2>Dữ liệu kỹ thuật</h2>
      <p>Máy chủ ghi nhật ký kỹ thuật (thời điểm, đường dẫn, mã lỗi) để vận hành và xử lý sự cố, giữ tối đa 14 ngày.</p>
      <h2>Khi bạn bấm sang Shopee</h2>
      <p>Từ lúc đó, dữ liệu của bạn do Shopee xử lý theo chính sách của họ.</p>
      <h2>Yêu cầu của bạn</h2>
      <p>Muốn hỏi hoặc yêu cầu xóa dữ liệu liên quan tới bạn, hãy <Link href="/lien-he">liên hệ</Link> qua email {site.contactEmail}.</p>
    </StaticPage>
  );
}
