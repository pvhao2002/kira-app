import {site} from '@/lib/site';
import {StaticPage, staticMeta} from '../StaticPage';

export const metadata = staticMeta('Tiếp thị liên kết', '/tiep-thi-lien-ket', `${site.name} kiếm tiền từ link tiếp thị liên kết như thế nào.`);

export default function Affiliate() {
  return (
    <StaticPage title="Cách chúng tôi kiếm tiền">
      <p>{site.disclosure}</p>
      <h2>Điều này có nghĩa là gì</h2>
      <ul>
        <li>Nút “Xem giá trên Shopee” là link tiếp thị liên kết. Chúng được đánh dấu là quảng cáo với công cụ tìm kiếm.</li>
        <li>Hoa hồng không quyết định sản phẩm nào được chọn hay thứ tự trong danh sách.</li>
        <li>Chúng tôi giới thiệu sản phẩm, không bán hàng. Đơn hàng, giao hàng và đổi trả do sàn và người bán phụ trách.</li>
      </ul>
    </StaticPage>
  );
}
