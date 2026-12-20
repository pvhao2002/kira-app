import {site} from '@/lib/site';
import {StaticPage, staticMeta} from '../StaticPage';

export const metadata = staticMeta('Liên hệ', '/lien-he', `Liên hệ ${site.name}: góp ý, báo sai và hợp tác.`);

/** P0 has no form: email only (spec §3.1). */
export default function Contact() {
  return (
    <StaticPage title="Liên hệ">
      <p>Gửi email tới <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> để báo thông tin sai, góp ý bài viết hoặc hỏi về quyền riêng tư.</p>
      <p>Khi báo sai, bạn gửi kèm đường dẫn bài và đoạn cần sửa để chúng tôi kiểm nhanh hơn.</p>
    </StaticPage>
  );
}
