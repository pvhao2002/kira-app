# Smart Life · Đặc tả sản phẩm và kỹ thuật

**Kira App / `smart-life`** · Phiên bản 1.1 · 18/12/2026 · Bản thiết kế để triển khai (thay đổi so với 1.0: §16.4)  
**Vị trí dự kiến** `kira-app/smart-life/docs/SMART_LIFE_SPEC.md` · Thị trường Việt Nam · Ngôn ngữ `vi-VN` · Tiền tệ VND

> Smart Life giúp người đọc đi từ một nhu cầu đời thường đến một lựa chọn mua sắm có căn cứ. Người dùng có thể tìm “bàn nhỏ sâu 50 cm, cần thêm chỗ để laptop”, đọc cách đo, xem phương án miễn phí, kiểm tra kích thước sản phẩm rồi mở đúng lựa chọn trên Shopee.

**Quy ước đọc.** “Đã chốt” là yêu cầu từ chủ dự án. “Đề xuất” là phương án triển khai mặc định để đội phát triển có thể bắt đầu. “Cần xác minh” là phụ thuộc dữ liệu, giấy phép, hạ tầng hoặc dịch vụ bên ngoài. Các API, bảng, màn hình và số đo của Smart Life dưới đây mô tả trạng thái mong muốn. Tài liệu này không xác nhận đã triển khai hoặc benchmark.

## Mục lục

- [01 · Quyết định và phạm vi](#s01)
- [02 · Người dùng và luồng nghiệp vụ](#s02)
- [03 · Cấu trúc website và giao diện](#s03)
- [04 · Back Office và xuất bản](#s04)
- [05 · Sản phẩm, giá, link và Shopee](#s05)
- [06 · Kiến trúc trong kira-app](#s06)
- [07 · Mô hình PostgreSQL](#s07)
- [08 · Tìm kiếm thông minh tiếng Việt](#s08)
- [09 · Hợp đồng API và ví dụ](#s09)
- [10 · SEO, Next.js và cache](#s10)
- [11 · Media, AI và phân phối nội dung](#s11)
- [12 · Đo lường và báo cáo](#s12)
- [13 · Bảo mật và quyền riêng tư](#s13)
- [14 · Vận hành, triển khai và khôi phục](#s14)
- [15 · Kiểm thử và nghiệm thu](#s15)
- [16 · Lộ trình và quyết định còn mở](#s16)

<a id="s01"></a>
## 01 · Quyết định và phạm vi

### 1.1 Những quyết định nền tảng

| Hạng mục | Quyết định | Trạng thái |
|---|---|---|
| Danh tính | Thư mục cấp gốc `smart-life/` trong `pvhao2002/kira-app`, prefix kỹ thuật `smart-life`. Tên thương hiệu công khai và domain chưa chốt (§16.2) | Thư mục đã chốt, tên cần xác minh |
| Sản phẩm | Một website tiếng Việt cho năm nhóm nội dung, kiếm hoa hồng qua Shopee Affiliate | Đã chốt |
| Public web | Next.js App Router, TypeScript. Trang cần SEO có HTML chứa nội dung chính | Đã chốt Next.js |
| Nghiệp vụ | Spring Boot, kiến trúc modular monolith. REST API là nơi thực thi quy tắc | Đã chốt Spring Boot |
| Dữ liệu | PostgreSQL, tìm kiếm kết hợp từ khóa, ngữ nghĩa với pgvector và lọc SQL. Go-live P0 chạy từ khóa + synonym; nhánh ngữ nghĩa bật khi đạt cổng §8.4 | Đã chốt |
| Quản trị | Angular độc lập trong module, không dùng chung phiên với khách đọc web. Host admin đặt sau Cloudflare Access (§13.1) | Đề xuất |
| Hạ tầng | VPS hiện có, Docker Compose, Nginx, Cloudflare Free cho DNS/CDN. Không yêu cầu Workers. Web, API và DB chung một VPS ở Singapore; embedding và backup ở VPS khác (§14.1) | Đề xuất |
| Ảnh và video | Ảnh tối ưu qua R2 với domain riêng, video nhúng theo yêu cầu. Dùng storage cục bộ khi dev | Đề xuất, kiểm tra phí và quyền |
| Tích hợp Shopee | Nhập link đã duyệt trước. Adapter kết nối `kira-affilate` sau khi xác minh quyền và hợp đồng | Đề xuất |
| Giá trị của AI | Hiểu truy vấn và gợi ý nội dung. Người biên tập chịu trách nhiệm kiểm chứng | Đề xuất |

### 1.2 Mục tiêu và tiêu chí thành công

1. Độc giả nhận được hướng dẫn hữu ích ngay cả khi không mua hàng. Mỗi gợi ý trả lời được ai nên mua, giới hạn nào cần kiểm tra và vì sao chọn.
2. Một thay đổi giá, tình trạng hoặc link được quản lý ở cấp offer và lan tới mọi nơi sử dụng. Không sửa từng bài.
3. Tìm được sản phẩm theo mã, câu không dấu, lỗi chính tả nhẹ và nhu cầu tự nhiên có ngân sách. Giới hạn người dùng đưa ra phải được tôn trọng.
4. Tạo traffic từ tìm kiếm tự nhiên, nội dung chia sẻ và truy cập quay lại. Đánh giá bằng dữ liệu Search Console, hành vi tìm và click có đồng ý đo lường.
5. MVP hoạt động khi chưa được cấp Shopee Open API và vẫn phục vụ nội dung khi dịch vụ embedding gián đoạn.

### 1.3 Phân kỳ chức năng

| Mức | Bàn giao |
|---|---|
| **P0 · MVP** | Home, hub chủ đề, bài hướng dẫn/danh sách, chi tiết sản phẩm đủ dữ liệu, bộ sưu tập, tìm kiếm từ khóa + synonym có lọc giá (nhánh ngữ nghĩa xây sau cờ, bật khi đạt cổng §8.4), gợi ý nhanh, quản trị biên tập, offer/link và khoảng giá thủ công, media, SEO, click nội bộ, giám sát, sao lưu |
| **P1 · Sau khi ổn định** | So sánh 2–4 sản phẩm, Gift Finder, Desk Setup Planner, Travel Checklist, adapter đồng bộ được phép, phát hiện link lỗi, đề xuất liên kết nội bộ và bài tương tự, pending change cho Editor sửa catalog, màn Tổng quan/Báo cáo/Vận hành, gộp sản phẩm trùng, MFA nếu bỏ Cloudflare Access |
| **P2 · Theo dữ liệu** | Lịch sử giá đáng tin cậy (bảng `price_snapshot`), theo dõi deal, tài khoản độc giả và wishlist đa thiết bị, cá nhân hóa có đồng ý, gợi ý bằng AI, tự động tạo bản nháp video |
| **Ngoài phạm vi** | Giỏ hàng, checkout, lưu thông tin thanh toán, vận hành shop, thay thế hệ thống kế toán/thuế, tự nhận đơn qua click, thu thập dữ liệu trái quyền hoặc tự xuất bản hàng loạt |

### 1.4 Chiến lược danh mục

| Chủ đề | Slug | Nhu cầu mẫu | Tính năng hỗ trợ | Thứ tự đề xuất |
|---|---|---|---|---|
| Góc làm việc | `goc-lam-viec` | Bàn nhỏ, đi dây, màn hình, phụ kiện gõ phím | So kích thước, lập ngân sách | Đợt 1 |
| Đồ gia dụng thông minh | `nha-cua` | Ở trọ, sắp xếp bếp, phòng nóng | Checklist, gợi ý theo diện tích | Đợt 1 |
| Gợi ý quà tặng | `qua-tang` | Theo dịp, người nhận và ngân sách | Gift Finder | Đợt 2 |
| Du lịch & phượt | `du-lich` | Hành lý, số ngày, lịch trình | Travel Checklist | Đợt 2 |
| Chăm sóc thú cưng | `thu-cung` | Dụng cụ cho chó/mèo, vệ sinh, di chuyển | Bộ đồ theo hoàn cảnh | Đợt 2 |

Mở sẵn mô hình dữ liệu cho cả năm nhóm. Chỉ hiển thị hub khi có nội dung được duyệt và có đường dẫn liên quan hữu ích. Không xuất bản trang rỗng. Một sản phẩm có thể xuất hiện ở nhiều chủ đề nhưng giữ một URL chuẩn. Ví dụ đèn bàn có thể ở cả “Góc làm việc” và “Quà tặng”.

<a id="s02"></a>
## 02 · Người dùng và luồng nghiệp vụ

### 2.1 Vai trò

| Tác vụ | Khách | Editor | Reviewer | Admin |
|---|:---:|:---:|:---:|:---:|
| Xem nội dung công khai, tìm kiếm, mở link | ✓ | ✓ | ✓ | ✓ |
| Tạo/sửa bản nháp, nhập media | — | ✓ | ✓ | ✓ |
| Sửa catalog, offer, link, khoảng giá, bộ sưu tập, nhập CSV ở P0. Từ P1, Editor đề xuất qua pending change | — | — | ✓ | ✓ |
| Preview có xác thực, xem lịch sử biên tập | — | ✓ | ✓ | ✓ |
| Duyệt, hẹn giờ, gỡ bài, bật/tắt offer | — | — | ✓ | ✓ |
| Xem báo cáo tổng hợp | — | — | ✓ | ✓ |
| Quản lý quyền, cấu hình tích hợp, replay job, xem audit | — | — | — | ✓ |

Đăng nhập chỉ dành cho quản trị ở P0. Khi dự án có một người vận hành, Admin được tự duyệt sau khi hoàn tất checklist §4.3. Danh sách mục đã tick được lưu cùng revision. Ghi actor và revision thực tế.

### 2.2 Các hành trình chính

**U01 · Từ Google đến sản phẩm.** Khách mở bài hướng dẫn → đọc giải pháp và tiêu chí → xem thẻ sản phẩm → chọn offer → mở đúng link Shopee. Dù tắt JavaScript, nội dung và liên kết vẫn đọc, mở được. Không ép đăng nhập hoặc chặn chuyển trang vì analytics.

**U02 · Tìm theo nhu cầu.** Nhập “quà cho bạn gái thích công nghệ dưới 500k” → hệ thống hiển thị điều kiện đã hiểu → khách bỏ một điều kiện nếu muốn → xem lý do gợi ý, thời điểm giá và biến thể → mở sản phẩm. Nếu không có kết quả, đề xuất người dùng tự nới điều kiện.

**U03 · Cập nhật tập trung.** Một offer xuất hiện ở 12 bài. Reviewer tắt link cũ, bật link thay thế cho cùng offer. Sau commit, mọi trang phụ thuộc được đánh dấu làm mới. Không sửa nội dung 12 bài, không thay đổi dữ liệu click lịch sử.

**U04 · Sự cố nhà cung cấp.** Shopee hoặc dịch vụ liên kết không phản hồi → trang dùng thông tin công khai đã được duyệt và còn hạn → ẩn giá hết hạn → API tìm kiếm và blog tiếp tục hoạt động. Nếu link bị thu hồi, áp dụng quy trình gỡ khẩn tại §10.

**U05 · Vòng phản hồi.** Reviewer xem cụm truy vấn không có kết quả → đối chiếu kho sản phẩm → bổ sung từ đồng nghĩa, bài hoặc dữ liệu còn thiếu → chạy lại bộ đo search trước khi phát hành.

<a id="s03"></a>
## 03 · Cấu trúc website và giao diện

### 3.1 Bản đồ trang

| Route public | Nội dung bắt buộc | Cách render và index |
|---|---|---|
| `/` | Ô tìm kiếm, nhóm nhu cầu, bài nổi bật được chọn, bài mới, danh mục có dữ liệu | ISR, index |
| `/chu-de/{slug}` | Giới thiệu, bài nền tảng, chủ đề con, danh sách phân trang | ISR, index khi có ≥ 3 bài đã xuất bản (§10.3) |
| `/bai-viet/{slug}` | H1, tác giả, ngày, mục lục, nội dung, sản phẩm, nguồn và bài liên quan | ISR, index khi đã duyệt |
| `/san-pham/{slug}` | Tên, thông số, lý do chọn, giới hạn, biến thể, offers, hướng dẫn liên quan | Dynamic `no-store` vì có giá và link có hạn (§10.1). Index theo quy tắc §10.3 |
| `/bo-suu-tap/{slug}` | Tiêu chí chọn, danh sách có chú giải, lựa chọn thay thế | ISR, index sau duyệt |
| `/tim-kiem?q=…` | Query, điều kiện đã hiểu, tabs sản phẩm/bài viết, sắp xếp, phân trang | Dynamic, noindex |
| `/gioi-thieu`, `/bien-tap`, `/tiep-thi-lien-ket`, `/quyen-rieng-tu`, `/lien-he` | Đơn vị vận hành, phương pháp chọn, quyền lợi thương mại, riêng tư và sửa sai. `/bien-tap` có hồ sơ từng tác giả (`author_profile`, §7.2). `/lien-he` dùng email, P0 không có form | SSG hoặc ISR |
| `/cong-cu/{slug}` | Hướng dẫn, form tương tác và kết quả có thể chỉnh | P1, index trang gốc hữu ích, noindex state tạm |
| `/so-sanh/{slug}` | Hai đến bốn lựa chọn cùng nhóm, khác biệt và kết luận theo nhu cầu | P1, index bản biên tập, noindex tổ hợp ad hoc |

Slug dùng chữ thường ASCII và dấu gạch ngang, không đổi theo tiêu đề sau lần xuất bản đầu. URL bài tách khỏi đường dẫn category để đổi nhóm mà không đổi URL. Đổi slug cần tạo redirect vĩnh viễn một bước và giữ lịch sử.

### 3.2 Quy tắc giao diện

- **Mobile-first.** Kiểm tra từ 360 px, tablet và desktop. Một cột khi đọc bài, ảnh có kích thước xác định, bộ lọc mở dạng sheet trên mobile. Giữ query, bộ lọc và vị trí khi quay lại từ chi tiết.
- **Thẻ sản phẩm.** Ảnh có alt, tên và biến thể, một lý do phù hợp, một hạn chế khi cần, giá có timestamp hoặc “Xem giá trên Shopee”, CTA ghi rõ đích đến. Không dùng countdown giả, đánh giá tự chế hoặc tuyên bố đã dùng khi chưa thử.
- **Giá trên trang có cache.**
  - Thẻ trên trang ISR (home, hub, bài, bộ sưu tập) không hiện số tiền hay khoảng giá. CTA ghi “Xem giá trên Shopee”.
  - Thẻ trong bài chỉ trỏ thẳng tới link affiliate khi link không có `ends_at`, hoặc `ends_at` còn ≥ 24 giờ lúc render. Trường hợp còn lại, CTA dẫn về trang sản phẩm.
  - Giá kèm thời điểm kiểm và khoảng giá biên tập chỉ hiện ở trang sản phẩm và kết quả tìm kiếm, vì hai nơi này không cache (§10.1).
- **Tìm kiếm.** Enter gửi ngay, phím mũi tên chọn gợi ý, Esc đóng, phím Tab truy cập được. Có nhãn cho ô tìm và vùng thông báo kết quả. Không chèn nội dung query thô dưới dạng HTML.
- **Trạng thái.** Loading giữ kích thước, empty có thao tác xóa bộ lọc, timeout cho phép thử lại, thiếu ảnh có placeholder, hết hàng ẩn CTA mua tương ứng. Khi chỉ lỗi phần liên quan, trang chính vẫn dùng được.
- **Tiếp cận.** Mục tiêu WCAG 2.2 AA. Focus rõ, thứ tự heading hợp lý, text thường tương phản tối thiểu 4,5:1, không phụ thuộc màu, caption cho video có lời, tôn trọng giảm chuyển động.

### 3.3 Đặc tả công cụ P1

| Công cụ | Đầu vào | Xử lý | Kết quả và ngoại lệ |
|---|---|---|---|
| Gift Finder | Dịp, sở thích, đối tượng tự chọn, khoảng giá | Lọc giá hợp lệ rồi xếp theo nhu cầu | Nêu lý do gợi ý. Không tự vượt ngân sách, không suy đoán sở thích chỉ dựa vào giới |
| Desk Setup Planner | Rộng/sâu bàn theo cm, đồ đã có, ngân sách, mục đích | Ghép món tương thích với kích thước và tổng chi phí | Cho thay từng món. Thiếu kích thước thì ghi “Cần kiểm tra”, không cam kết vừa |
| Travel Checklist | Số ngày, loại chuyến đi, số người, vật dụng có sẵn | Sinh nhóm vật dụng theo quy tắc, cho thêm/bỏ, tick | Lưu trên trình duyệt nếu được phép, có nút xóa và in. Phân biệt vật dụng cần mang với gợi ý mua |
| Compare | 2–4 sản phẩm cùng loại | Chuẩn hóa đơn vị, đánh dấu khác biệt quan trọng | Giá theo đúng biến thể. Thiếu dữ liệu hiển thị “Chưa xác minh”, không điền số 0 |

Trước khi làm Travel Checklist, đánh giá việc dùng lại checklist du lịch đã có trong `kira-gateway` (`TravelChecklistController`) và `kira-travel`, thay vì viết mới.

<a id="s04"></a>
## 04 · Back Office và xuất bản

### 4.1 Màn hình Angular

| Màn hình | Quy trình chính |
|---|---|
| Tổng quan | Bài chờ duyệt, offer quá hạn, lỗi media, độ trễ index, click theo khoảng ngày, cảnh báo tích hợp |
| Nội dung | Lọc trạng thái, category, tác giả. So revision, preview mobile/desktop, hẹn giờ, gỡ, khôi phục thành bản nháp |
| Danh mục & bộ sưu tập | Cây chủ đề tối đa ba cấp, ngăn chu trình, thứ tự hiển thị, chọn bài trụ cột, sắp xếp thủ công |
| Catalog | Gộp sản phẩm trùng có preview tác động, quản lý biến thể, thuộc tính, nguồn, offer, giá và nơi đang sử dụng |
| Affiliate | Nhập link duyệt tay hoặc CSV, kiểm đích đến, thời hạn, chiến dịch, thay link, vô hiệu hóa và xem các trang bị ảnh hưởng |
| Media | Upload, xác minh loại file, khai báo quyền sử dụng, alt, crop, tái sử dụng, kiểm tra nơi tham chiếu trước khi xóa |
| Search & SEO | Synonym có phiên bản, truy vấn thiếu kết quả, preview kết quả, metadata, redirects, sitemap, trạng thái embedding |
| Vận hành | Job retry, thời điểm đồng bộ gần nhất, kiểm tra quyền, audit log và báo cáo. Không hiển thị secret sau khi lưu |

**Phạm vi P0.**
- **Làm ở P0:** Nội dung, Danh mục & bộ sưu tập, Catalog (trừ gộp sản phẩm trùng), Affiliate (gồm CSV), Media, và phần synonym của Search & SEO.
- **Để P1:** Tổng quan, Báo cáo, Vận hành, gộp sản phẩm trùng, và phần còn lại của Search & SEO.
- **Thay thế trong P0:** theo dõi vận hành bằng Grafana, lấy báo cáo qua endpoint JSON/CSV (§9.1), retry job bằng runbook gọi API admin.

### 4.2 Trạng thái và phiên bản

```text
DRAFT → IN_REVIEW → APPROVED → SCHEDULED → PUBLISHED
           │            └───────────────────↑
           └── yêu cầu sửa → DRAFT
PUBLISHED → UNPUBLISHED → ARCHIVED
PUBLISHED → tạo revision DRAFT mới, giữ nguyên revision đang phục vụ
```

1. Mỗi lần lưu có phiên bản khóa lạc quan. Nếu If-Match trỏ đến phiên bản cũ, API trả 412 và dữ liệu để đối chiếu. Nội dung revision đã duyệt là bất biến.
2. Preview đọc đúng revision, yêu cầu phiên quản trị, trả `private, no-store` và `noindex`. Không dùng cache public.
3. Scheduler lưu thời gian UTC, nhập và hiển thị theo Asia/Ho_Chi_Minh. Claim job theo khóa bài + revision + lần hẹn. Hủy lịch hoặc đổi revision làm job cũ vô hiệu.
4. Khi xuất bản, khóa bản ghi bài, xác nhận quyền và trạng thái, cập nhật con trỏ revision, các quan hệ đang public và event outbox trong một transaction. Worker cập nhật index, sitemap, cache sau commit.
5. Gỡ bài loại ngay khỏi API public và truy vấn search qua kiểm tra trạng thái gốc. Đánh dấu làm mới trang, sitemap và liên kết. Khôi phục lịch sử tạo revision mới, giữ audit.
6. Block editor hỗ trợ đoạn văn, heading, danh sách, bảng, ảnh, video, FAQ hiển thị, trích nguồn, sản phẩm, bộ sưu tập, so sánh và checklist. Chỉ render block có schema hợp lệ. Không chấp nhận script/iframe tùy ý.

Ví dụ block tham chiếu giữ nguyên khi đổi offer trong catalog.

```json
{
  "blockId": "desk-choice-01",
  "type": "product",
  "productId": 101,
  "variantId": 201,
  "selection": "BEST_ELIGIBLE",
  "note": "Kiểm tra chiều sâu chân đế trước khi đặt trên bàn 50 cm."
}
```

### 4.3 Checklist duyệt bài

- [ ] Ý định tìm kiếm rõ, có kết luận và tiêu chí chọn. Đã kiểm tra bài trùng, nguồn, thông số, đơn vị và giới hạn thực tế.
- [ ] Phân biệt đã trải nghiệm với tổng hợp tài liệu. Ghi người chịu trách nhiệm, ngày cập nhật thực, quyền ảnh và video.
- [ ] Đã kiểm tra tiêu đề, mô tả, slug, alt, canonical, liên kết nội bộ, giá và biến thể. Không nhúng cứng giá động vào thân bài.
- [ ] Công khai quan hệ affiliate trước liên kết thương mại đầu tiên. Thử link thật trên mobile, không tự chuyển hướng.
- [ ] Trang vẫn hữu ích nếu ẩn toàn bộ CTA. Bài có rủi ro sức khỏe người hoặc thú cưng cần nguồn chuyên môn phù hợp.

Reviewer tick từng mục khi duyệt. Approve mà thiếu mục nào thì bị từ chối. Danh sách đã tick, người duyệt và thời điểm được lưu vào `article_revision.review_checklist` và audit.


<a id="s05"></a>
## 05 · Sản phẩm, giá, link và Shopee

### 5.1 Đơn vị nghiệp vụ

- **Product** đại diện một mẫu hàng, có thể thuộc nhiều chủ đề. **Variant** đại diện cấu hình cụ thể. Sản phẩm không có lựa chọn vẫn có một variant mặc định.
- **Offer** là đề nghị bán của một shop cho đúng variant, có nguồn, giá, tình trạng và lần kiểm tra cuối. Khóa ngoại phải đảm bảo offer thực sự thuộc variant được chọn.
- **Affiliate link** là một phiên bản URL đã được xác nhận cho offer và chiến dịch cụ thể. Không dùng URL làm ID.
- **Placement** chỉ vị trí xuất hiện một CTA. `placement_key` có ba dạng: `article:{revisionId}:{blockId}:{position}` (dòng trong bảng `placement`), `collection:{collectionId}:{rank}` (dòng trong `collection_item`) và `product:{productId}` (CTA trên trang sản phẩm và kết quả tìm kiếm). Placement trong bài dùng `campaign_id` của dòng đó. Hai dạng còn lại dùng campaign mặc định.
- **Khoảng giá biên tập** (`price_band_min_vnd`, `price_band_max_vnd`, `price_band_verified_at` trên variant) là tầm giá người biên tập đã kiểm tay. Dùng để lọc ngân sách khi không có giá còn mới (§5.2). Không phải giá bán, không bao giờ hiển thị như giá.
- **Collection** là danh sách do biên tập sắp xếp, có lý do chọn từng món. **Category** là phân loại để điều hướng. Một bộ sưu tập có thể chứa sản phẩm thuộc nhiều danh mục.

### 5.2 Quy tắc chọn offer duy nhất

Dùng chung một chính sách cho thẻ sản phẩm, kết quả tìm kiếm, trang chi tiết và công cụ. Tất cả điều kiện phải được kiểm tra trên **cùng một offer của cùng biến thể**.

1. Chọn sản phẩm công khai, variant đang bật, shop/nguồn được duyệt và offer chưa bị thu hồi. Tôn trọng variant mà biên tập đã khóa. Không âm thầm thay bằng cấu hình khác.
2. Với CTA có hoa hồng, chỉ sử dụng link HTTPS đã duyệt, đúng chiến dịch hoặc chiến dịch mặc định được phép, còn trong khoảng `[starts_at, ends_at)`. Link lỗi hoặc bị thu hồi không được sử dụng lại.
3. Nếu có ràng buộc giá hoặc stock, bắt buộc có bằng chứng phù hợp và còn mới. Ví dụ TTL khởi điểm 24 giờ cho giá thường, khuyến mãi kết thúc sớm hơn thì theo hạn khuyến mãi. Cấu hình theo nguồn sau khi xác minh điều khoản. Giá không rõ là NULL.
   - **Khi không có giá còn mới** (thường gặp ở P0 vì giá nhập tay), ràng buộc ngân sách được thỏa bằng khoảng giá biên tập của **chính variant đó**, với hai điều kiện: `price_band_verified_at` còn trong `SL_PRICE_BAND_MAX_AGE` (mặc định 30 ngày), và **cả khoảng** nằm trong ngân sách. “Dưới 500k” cần `price_band_max_vnd < 500000`, “không quá 500k” cần `≤ 500000`, “từ X” / “trên X” xét `price_band_min_vnd`. Kết quả mang reason code `WITHIN_BUDGET_BAND`, hiển thị “Tầm giá … · kiểm dd/MM”.
   - Khoảng giá không chứng minh tình trạng hàng: lọc “còn hàng” vẫn bắt buộc có bằng chứng stock còn mới. Có giá còn mới thì chỉ xét giá, không xét khoảng giá.
4. Loại giá của phụ kiện rẻ hơn hoặc biến thể không khớp. Giá từ voucher, hội viên, điều kiện mua kèm phải ghi rõ và không dùng làm giá phổ thông. Chưa tính vận chuyển thì hiển thị phạm vi đó.
5. Xếp các offer đủ điều kiện theo lựa chọn người dùng, giá có thể so sánh, độ mới và ID ổn định. Ưu tiên do biên tập chỉ có hiệu lực trong tập hợp hợp lệ. Không đưa mức hoa hồng vào xếp hạng hữu cơ P0.
6. Nhiều offer chỉ tạo một kết quả sản phẩm. Response trả `matchedVariantId`, `matchedOfferId` và giá của chính kết quả đó. Khi khớp bằng khoảng giá, `priceVnd` là null và response có thêm `priceBand {minVnd, maxVnd, verifiedAt}`. Nếu giá hết hạn và không lọc giá, có thể chỉ ghi “Xem giá trên Shopee” khi link vẫn được phép. Hết hàng đã xác nhận thì ẩn CTA tương ứng.
7. Không có offer hợp lệ vẫn có thể giữ bài hoặc trang sản phẩm hữu ích kèm lựa chọn thay thế. Không chuyển sang sản phẩm khác bằng cùng CTA.

**Ca biên bắt buộc.** Màu trắng 459.000đ đã hết hàng, màu đen 529.000đ còn hàng. Tìm “màu trắng còn hàng dưới 500k” phải trả về 0 cho mẫu này. Tuyệt đối không lấy giá thấp nhất kết hợp trạng thái còn hàng của biến thể khác. Tương tự, không ghép khoảng giá của biến thể này với stock hoặc link của biến thể khác.

### 5.3 Ranh giới với `kira-affilate`

Trong `kira-app` đã có module `kira-affilate/` (giữ nguyên chính tả thư mục). Theo README và tài liệu API của module đó, đây là công cụ quản lý tài khoản, link, chiến dịch, đơn hàng và báo cáo. Smart Life quản lý trải nghiệm độc giả, nội dung, catalog công khai, placements và click đo tại website.

| Nhu cầu | P0 độc lập | P1 kết nối có kiểm soát |
|---|---|---|
| Nhập link | Operator tạo link bằng công cụ được phép, copy hoặc nhập CSV đã kiểm tra | Adapter có thể dùng hợp đồng `POST /api/v1/links/convert` sau xác minh auth và quyền |
| Chọn sản phẩm | Nhập thông số và nguồn đã kiểm chứng | Tham khảo `GET /api/v1/shopee/offers/products`, map đơn vị giá và quyền hiển thị trước khi dùng |
| Báo cáo | Click tại Smart Life. Đơn và hoa hồng chưa có nguồn hiển thị “Chưa có dữ liệu” | Nhập báo cáo được cấp phép hoặc gọi API đã thỏa thuận để ghép theo campaign/Sub ID xác thực |
| Mất kết nối | Xem bài và link đã duyệt bình thường nếu còn hạn | Timeout, backoff có jitter, dừng khi bị giới hạn, cảnh báo người vận hành |

Không truy cập database MySQL của module kia. Không sao chép App Secret, mật khẩu hay refresh token của operator. Hợp đồng đang mô tả xác thực người dùng, chưa mặc định có machine-to-machine token. Muốn tự động hóa cần cơ chế ủy quyền phạm vi hẹp, có thể thu hồi, có audit. Không sửa module kia trong scope của file này.

**CSV P0 đề xuất.** Header `external_ref,product_slug,variant_code,shop_ref,offer_ref,price_vnd,checked_at,stock,affiliate_url,campaign_code,expires_at`. UTF-8, cột định danh lưu dạng chuỗi, ngày ISO-8601 có offset, giá nguyên. Dry-run trả diff và lỗi theo dòng. Xác nhận bằng mã batch + hash file. Mặc định rollback cả batch khi có dòng lỗi. Import lại cùng nguồn và mã bên ngoài cập nhật có kiểm soát, không nhân đôi. CSV xuất phải vô hiệu hóa công thức từ dữ liệu không tin cậy.

### 5.4 Link, chiến dịch và đối soát

- P0 dùng thẻ a trỏ trực tiếp đến URL affiliate được duyệt, `rel="sponsored noopener"` khi mở tab mới. Không sửa query ký sẵn. Không giả định Shopee cho phép tự thêm tracking param, redirect hoặc che URL.
- Chỉ cấp Sub ID thông qua quy trình đã xác minh. Định danh ngắn, không chứa PII. Lưu mapping phiên bản chiến dịch và thời gian hiệu lực. Thiếu mapping thì attribution ở trạng thái UNATTRIBUTED.
- Dòng công khai gợi ý “Smart Life có thể nhận hoa hồng khi bạn mua qua liên kết trên trang này.” Đặt gần gợi ý đầu tiên và có trang giải thích phương pháp chọn.
- Báo cáo tách ước tính, xác nhận, từ chối và đã đối soát. Không suy ra “đã nhận tiền” từ trạng thái đối soát. Lưu ID nguồn và phiên bản báo cáo cho hoàn/điều chỉnh. Không tự tính thuế hoặc áp một mức khấu trừ cố định.

<a id="s06"></a>
## 06 · Kiến trúc trong kira-app

### 6.1 Cấu trúc đích

Theo `AGENTS.md` và `docs/project-reference.md` ở root, các module tự build, không có root build chung. Smart Life là một module nghiệp vụ độc lập. Cây sau mô tả giai đoạn triển khai, chỉ tài liệu đặc tả được tạo ở bước hiện tại.

```text
kira-app/
  smart-life/
    docs/SMART_LIFE_SPEC.md
    smart-life-api/           Maven riêng, Spring Boot, Flyway
    smart-life-web/           Next.js App Router, TypeScript
    smart-life-admin/         Angular Back Office
    infra/                    Nginx, script vận hành, profile embedding
    docker-compose.yml        stack riêng
    .env.example              khóa cấu hình với placeholder
  kira-affilate/              module hiện có, tích hợp tùy chọn qua hợp đồng
```

- Java 21 là baseline đề xuất theo trao đổi, pin cặp JDK/Spring Boot được hỗ trợ khi khởi tạo. Một số module lân cận dùng JDK 25, không thay toolchain của chúng. Mỗi frontend có lockfile riêng. TypeScript dùng hai khoảng trắng và quy ước repo.
- Mỗi module nghiệp vụ backend có `Controller → Service → Repository`, DTO tách entity. Viết query FTS/vector bằng JDBC có bind parameters khi JPA không diễn đạt tốt. Flyway quản lý schema và index. Không đưa entity riêng vào `kira-schema` mặc định.
- Đặt prefix tài nguyên `smart-life` cho container, volume, network, job, cache key và secret. Không yêu cầu các app khác của repo phải chạy. Không chỉnh root Compose hoặc gateway khi chưa có nhu cầu tích hợp cụ thể.

### 6.2 Luồng request

```text
Độc giả ── HTTPS ── Cloudflare ── Nginx ── Next.js (HTML, ISR, route handlers)
                                                │  API nội bộ
Quản trị ── HTTPS ── Nginx ── Angular ──────────┤  /api/v1/admin qua cùng origin
                                                ▼
                                     Spring Boot · smart-life-api
                                       │        │          │
                                 PostgreSQL  Caffeine   Outbox worker
                                   + vector               ├─ embedding nội bộ
                                                          ├─ revalidate Next.js
                                                          └─ adapter ngoài tùy cấu hình
Ảnh công khai ── media host ── R2              Video ── embed sau thao tác chủ động
```

Web backend gọi `http://smart-life-api:8080` trong network riêng. Client chỉ gọi route cùng origin được allowlist. Nginx proxy endpoint admin trên host admin. Không public cổng database, embedding, actuator nội bộ hoặc endpoint revalidation. Khi cần API riêng cho client khác, bổ sung contract và auth trước khi mở.

| Khối | Sở hữu |
|---|---|
| identity | Người quản trị, session, RBAC và nhật ký truy cập |
| editorial | Bài, revision, chủ đề, collection, kiểm duyệt, xuất bản |
| catalog | Sản phẩm, variant, thuộc tính, seller, offer, tính hợp lệ |
| affiliate | Link, placement, chiến dịch, nhập CSV và adapter |
| discovery | Search document, parser, embedding, ranking, gợi ý và so sánh |
| publishing | Projection public, phụ thuộc cache, slug, redirects, sitemap |
| media | Quyền, upload, chuyển đổi, biến thể ảnh, thumbnail |
| analytics | Impression, click, tổng hợp, đối soát được phép |
| jobs | Outbox, lease, retry, dead letter và xử lý lại |

**Luồng trang bài.** Next.js gọi một endpoint tổng hợp để lấy revision công khai, thông tin SEO, breadcrumb, block, thẻ sản phẩm và bài liên quan. API batch load theo ID để tránh N+1. Không gọi Shopee, embedding hoặc sinh nội dung khi người dùng đọc bài. Đặt timeout, bỏ phần liên quan khi lỗi phụ, giữ lỗi 5xx nếu nội dung chính không lấy được và không có bản cache hợp lệ.

<a id="s07"></a>
## 07 · Mô hình PostgreSQL

### 7.1 Quy ước và quan hệ

PK nội bộ `bigint generated … as identity`, mã ngoài `text` để giữ số 0 đầu. JSON ID lớn truyền chuỗi nếu có thể vượt giới hạn số nguyên an toàn JS. Tiền nguyên VND dùng bigint có check không âm. Tỷ lệ dùng numeric. Thời gian `timestamptz`, xử lý UTC. Bảng có chỉnh sửa mang `created_at, updated_at, version`. ID sự kiện dùng UUID. Dữ liệu ví dụ dùng ID nhỏ.

```text
category ──< content_category >── article ──< article_revision ──< placement
                                     │                            │
                                     └── published_revision_id    ▼
collection ──< collection_item >────────────────────────────── product
                                                               └─< variant
shop ────────────────────────────────────────────────────────────< offer
                                                                    ├─< price_snapshot (P2)
campaign ──────────────────────────────────────────────────────────< affiliate_link
placement + offer + link_version ──────────────────────────────────< outbound_event
article / product / collection ──> search_document ──> search_embedding
```

### 7.2 Từ điển dữ liệu cốt lõi

| Bảng | Cột nghiệp vụ chính | Ràng buộc, index hoặc lifecycle |
|---|---|---|
| admin_user, admin_session | email_norm, password_hash, role, enabled, session_digest, expires_at | Unique email. Một user nhiều session. Thu hồi khi đổi quyền hoặc vô hiệu hóa |
| category | parent_id, slug, name, intro, sort_order, enabled | Unique slug toàn nhóm. FK tự tham chiếu, ứng dụng chặn chu trình |
| author_profile | admin_user_id?, slug, display_name, bio, avatar_media_id? | Unique slug. Hồ sơ công khai của tác giả, tách khỏi tài khoản quản trị. Không bao giờ trả email |
| article | slug, type, author_id → author_profile, published_revision_id, first_published_at, visibility | Unique slug. Con trỏ revision phải thuộc cùng article |
| article_revision | article_id, seq, workflow_state, title, summary, blocks_json, seo_json, reviewer_id, review_checklist, scheduled_at, content_hash | Unique (article_id, seq). Index (workflow_state, scheduled_at). Revision duyệt giữ nguyên nội dung |
| content_category, product_category | article_id hoặc product_id, category_id, is_primary | Bảng nối tách riêng, PK cặp. Partial unique một primary mỗi entity, publish bắt buộc có primary |
| product | slug, name, brand, model_code, description, limitations, attributes, visibility, verified_at | Unique slug, index brand và model chuẩn hóa. Model trùng giữa các brand được phép |
| variant | product_id, code, spec_json, is_default, enabled, price_band_min_vnd, price_band_max_vnd, price_band_verified_at | Unique (product_id, code), tối đa một variant mặc định cho mỗi product. Ba cột khoảng giá cùng NULL hoặc cùng có giá trị, min ≤ max, không âm |
| shop | platform, external_id, display_name, status | Unique (platform, external_id) |
| offer | variant_id, shop_id, source, external_ref, price_vnd, stock, price_basis, checked_at, valid_until, status | Unique (source, shop_id, external_ref, variant_id). Index (variant_id, status, price_vnd). Nullable price |
| price_snapshot | offer_id, observed_at, source_event_id, price_vnd, basis | **P2**, không tạo ở P0. Append-only nếu điều khoản cho phép, unique theo offer và source_event_id |
| campaign | code, provider, external_ref, starts_at, ends_at, enabled | Unique code, ngày kết thúc lớn hơn ngày bắt đầu |
| affiliate_link | offer_id, campaign_id, url, seq, sub_ids, state, approved_by, starts_at, ends_at | Unique (offer_id, campaign_id, seq). Dùng campaign mặc định có ID. Không cho khoảng ACTIVE chồng nhau trong cùng cặp |
| placement | revision_id, block_id, product_id, variant_id?, campaign_id, position | Unique (revision_id, block_id, position). Index ngược product_id, variant_id. Variant khóa phải thuộc product |
| collection, collection_item | slug, title, intro, state, product_id, variant_id?, reason, rank | Unique slug trên collection. Unique (collection_id, rank) trên item. Bắt buộc reason |
| media_asset, media_usage | provider, object_key, mime_type, sha256, width, height, rights, rights_expire_at, alt, target_type, target_id | Unique (provider, object_key). Chặn xóa thông thường khi đang tham chiếu, giữ đường xử lý thu hồi khẩn. Alt theo ngữ cảnh được phép ghi đè |
| slug_redirect | old_path, new_path, created_by | Unique old_path. Chỉ path nội bộ đã xác thực. Cấm vòng lặp và redirect chain |
| search_document | entity_type, entity_id, title_norm, title_fold, body_norm, body_fold, model_norm, terms, semantic_text, content_hash, source_version, is_public | Một document mỗi entity P0, không lưu giá stale làm điều kiện cuối |
| search_embedding | document_id, model_key, input_hash, embedding, embedded_at | Unique (document_id, model_key). Chỉ dùng vector có hash khớp nội dung hiện tại |
| synonym_rule | term_norm, expansions, scope, state, rule_version | Có kiểm duyệt, không tự mở rộng vòng tròn |
| outbound_event | event_id, occurred_at, kind, placement_key, product_id, offer_id, link_id, page_key, source_group | PK event_id cho dedupe. `placement_key` theo ba dạng ở §5.1. Không ghi request URL đầy đủ, thông tin khách mua hoặc cookie thô |
| attribution_import | provider, source_row_key, report_version, bucket, amount_vnd, campaign_id?, imported_at | P1. Idempotency theo nguồn, dòng, version. Dòng mới nhất hợp lệ phục vụ tổng hợp |
| outbox_event, event_delivery | event_id, aggregate_id, aggregate_version, type, payload, consumer, state, attempts, next_run_at, lease_until, last_error | Unique (event_id, consumer). Partial index công việc đang chờ. Payload chỉ chứa dữ liệu tối thiểu |
| audit_log, import_batch | actor, action, entity, before_hash, after_hash, trace_id, file_hash, status | Giới hạn quyền đọc, không lưu bí mật. Unique idempotency theo nguồn và batch |

Các reference đa hình như search_document và media_usage cần kiểm tra entity ở service và job phát hiện orphan. Không dùng khóa ngoại giả giữa nhiều bảng. Dùng composite FK cho cặp variant/product và revision/article. Các trường thường xuyên lọc như giá, stock, model, capacity đưa ra cột typed. JSONB dành cho thuộc tính còn biến động, với schema và đơn vị theo từng loại.

**Lưu thay đổi chờ duyệt ngoài bài viết (P1).** Ở P0, chỉ Reviewer+ được sửa catalog, và mọi thay đổi đều ghi audit. Khi có Editor sửa catalog, dùng bảng `pending_change(id, entity_kind, entity_id, base_version, patch_json, state, submitted_by, reviewed_by, reviewed_at)` để editor không sửa thẳng bản public của catalog. Reviewer xác thực lại quyền, version và dữ liệu khi áp dụng patch trong cùng transaction với audit và outbox. Không chạy trực tiếp câu lệnh từ patch.

**Khóa offer.** `starts_at` của campaign và link là bắt buộc. Khi đổi link, khóa cặp offer/campaign, đóng khoảng hiệu lực cũ và mở khoảng mới trong cùng transaction. Chặn xung đột bằng exclusion constraint trên khoảng thời gian với extension thích hợp hoặc khóa hàng cha nhất quán cho toàn bộ writer. Tách trạng thái biên tập khỏi hạn thời gian. Link đang ACTIVE nhưng đã qua ends_at vẫn phải bị loại.

### 7.3 DDL tham chiếu cho chỉ mục tìm kiếm

Khởi tạo extension bằng role migration có quyền phù hợp. Runtime role chỉ đọc/ghi dữ liệu cần thiết. Đoạn này dành cho migration thiết kế, chưa phải bộ DDL đầy đủ của module.

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE search_document (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN ('PRODUCT','ARTICLE','COLLECTION')),
  entity_id bigint NOT NULL,
  title_norm text NOT NULL,          -- NFC, chữ thường, giữ dấu
  title_fold text NOT NULL,          -- bỏ dấu, đ → d
  body_norm text NOT NULL DEFAULT '',
  body_fold text NOT NULL DEFAULT '',
  model_norm text NOT NULL DEFAULT '',
  terms tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple'::regconfig, title_norm), 'A') ||
    setweight(to_tsvector('simple'::regconfig, model_norm), 'A') ||
    setweight(to_tsvector('simple'::regconfig, body_norm), 'B') ||
    setweight(to_tsvector('simple'::regconfig, title_fold), 'C') ||
    setweight(to_tsvector('simple'::regconfig, body_fold), 'D')
  ) STORED,
  semantic_text text NOT NULL,
  content_hash text NOT NULL,
  source_version bigint NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  UNIQUE (entity_type, entity_id)
);
CREATE INDEX sl_doc_terms ON search_document USING gin (terms) WHERE is_public;
CREATE INDEX sl_doc_trgm ON search_document USING gin (title_fold gin_trgm_ops)
  WHERE is_public;
CREATE INDEX sl_doc_code ON search_document (model_norm) WHERE is_public;

CREATE TABLE search_embedding (
  document_id bigint NOT NULL REFERENCES search_document(id) ON DELETE CASCADE,
  model_key text NOT NULL,
  input_hash text NOT NULL,
  embedding vector(384) NOT NULL,
  embedded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, model_key)
);
```

Chuẩn hóa tiếng Việt tại thời điểm ghi và tìm bằng cùng phiên bản hàm. Không đặt trực tiếp hàm `unaccent` không immutable trong generated column. `title_fold`/`body_fold` do ứng dụng tính khi ghi, không dùng `unaccent` của PostgreSQL. `terms` chứa cả token có dấu (trọng số A/B) lẫn token đã bỏ dấu (C/D), nên một tsquery dùng được cho cả hai kiểu gõ theo quy tắc §8.3 B. Nếu dùng HNSW sau benchmark, tạo ngoài transaction migration trên bảng lớn để tránh khóa ghi kéo dài, theo dõi index invalid nếu bị ngắt.

```sql
CREATE INDEX CONCURRENTLY sl_emb_e5_v1_hnsw
  ON search_embedding USING hnsw (embedding vector_cosine_ops)
  WHERE model_key = 'e5-small-v1';
```

Query dùng partial index phải có điều kiện planner chứng minh được. Đo bằng EXPLAIN (ANALYZE, BUFFERS) trên staging. Mỗi vector 384 chiều float32 khoảng 1.544 byte, 100.000 vector khoảng 154 MB dạng thô, chưa bao gồm row, index, dữ liệu text và RAM.


<a id="s08"></a>
## 08 · Tìm kiếm thông minh tiếng Việt

### 8.1 Hợp đồng hành vi

Search trả hai nhóm độc lập **Sản phẩm** và **Hướng dẫn**, có thể thêm bộ sưu tập. Giá và stock chỉ ràng buộc nhóm sản phẩm. Không trộn một bài viết chứa chữ “500k” vào danh sách đã lọc giá. Query có ngân sách mặc định mở tab sản phẩm. Ràng buộc ngân sách được thỏa bằng giá còn mới, hoặc bằng khoảng giá biên tập còn hạn theo §5.2.3. Kết quả giải thích được bằng tiêu chí cụ thể, ví dụ “Đúng mã G304”, “Còn hàng, dưới 500.000đ” hoặc “Phù hợp mặt bàn hẹp” khi có thuộc tính xác minh.

| Truy vấn | Parser và hành vi kỳ vọng |
|---|---|
| `ban phim co` | Chuẩn hóa không dấu trùng “bàn phím cơ”. Bản có dấu vẫn giữ cho embedding |
| `quà cho bạn gái` | Token có dấu chỉ khớp chữ có cùng dấu: không lấy sản phẩm hay bài chỉ vì khớp “bàn” hoặc “bán” |
| `qua cho ban gai` | Gõ không dấu thì chấp nhận nhập nhằng bạn/bàn/bán. Xếp hạng nhờ các từ còn lại, và nhờ nhánh ngữ nghĩa khi đã bật |
| `bàn phím coo` | Thử trigram khi nhánh exact/FTS không đủ. Cho sửa query, không tự đổi sang chủ đề khác |
| `Logitech G304` | Mã và brand khớp được ưu tiên nếu thỏa filter. Không đẩy G3040 lên vì giống chuỗi |
| `quà cho bạn gái thích công nghệ dưới 500k` | Intent quà tặng, sở thích công nghệ, giá < 500.000. Tránh bắt buộc tiêu đề chứa mọi từ |
| `tai nghe từ 300k đến 1,5 triệu` | 300.000 ≤ giá ≤ 1.500.000. Hiển thị hai mốc cho phép bỏ |
| `quạt không quá 500.000đ` | Giá ≤ 500.000. Phân biệt với “dưới” |
| `tai nghe trên 300k` | Giá > 300.000 (`minExclusive`). “Từ 300k” là ≥ 300.000 |
| `bàn dài 1m2 sâu 60 cm` | Đọc theo ngữ cảnh kích thước. Khi không chắc hiển thị gợi ý, không diễn giải thành giá |
| `đồ cho mèo khi đi vắng` | Ưu tiên giải pháp ăn uống, giám sát đã gắn nhu cầu và hướng dẫn phù hợp |
| `phòng trọ nóng quá` | Tìm theo vấn đề, hiển thị giải pháp và hướng dẫn, có thể gồm quạt hoặc rèm chống nóng |

### 8.2 Indexing

1. Tạo projection từ nội dung đã duyệt và đang công khai. Product dùng tên, brand, mã, category, nhu cầu, thông số phân biệt, ưu/nhược điểm và tag đã xác minh. Article dùng tiêu đề, tóm tắt và các heading có ích. Không index script, URL, bí mật, phần quản trị, giá hoặc hoa hồng trong embedding.
2. Dùng Unicode NFC (input NFD từ bàn phím iOS/macOS phải cho cùng kết quả), chữ thường, chuẩn hóa khoảng trắng, tách ký hiệu, chuyển đ/Đ đúng cách cho bản không dấu. Lưu cả bản có dấu (`*_norm`) lẫn bản không dấu (`*_fold`), vì bỏ dấu sẽ gộp nhiều từ khác nghĩa (bàn/bán/bạn, cơ/có/cô). Giữ token như USB-C, G304 và đơn vị cho exact match. Không coi FTS `simple` là bộ hiểu tiếng Việt. Dùng từ điển có kiểm duyệt cho các cặp như “giá đỡ màn hình” và “monitor arm”.
3. Đề xuất baseline `intfloat/multilingual-e5-small`, 384 chiều. Pin model revision, tokenizer, preprocessing, pooling và normalization. Dùng prefix `query: ` cho truy vấn và `passage: ` cho tài liệu, kể cả văn bản tiếng Việt. Giới hạn chiều dài theo tokenizer. Tạo tóm tắt tuyển chọn cho bài dài, tránh cắt mất thông tin chính.
4. Job cập nhật document kiểm tra source_version, ghi upsert theo entity, bỏ event cũ. Hash gồm chuỗi semantic đã chuẩn hóa và phiên bản xử lý. Skip embed nếu cùng hash + model. Khi đổi hash, vector cũ không tham gia tìm. Nếu job cũ hoàn tất muộn, ghi có điều kiện trên hash và version.
5. Cập nhật giá, lượt click và link không sinh lại vector. Khi gỡ entity, truy vấn phải đối chiếu trạng thái public gốc ngay cả khi outbox chưa chạy. Reconciliation định kỳ tìm document thiếu, orphan và hash lệch.
6. Khi thử BGE-M3 dense 1024 chiều, tạo bảng/index theo dimension mới, backfill, chạy so sánh song song, chuyển cấu hình đồng bộ cả query và document, giữ đường rollback. Không trộn hai embedding space hoặc nhét 1024 chiều vào cột 384.

### 8.3 Pipeline đọc

```text
Query gốc → normalize + parse intent/giá/model → hợp nhất filter
              ├─ exact mã/brand + FTS + trigram ─────────┐
              └─ cache vector → embedding → pgvector ───┤
                             điều kiện offer hợp lệ ────┤
                     dedupe theo entity → RRF → kiểm tra → trang kết quả
```

**A. Parse và lọc.** Query tối đa 200 ký tự sau trim, min 2 cho suggest, Enter hỗ trợ mã ngắn. Hiểu k, nghìn, ngàn, tr, triệu, cách viết 1tr5 và 1,5 triệu, và đơn vị tiền. “Dưới” là cận trên không gồm, “không quá” là cận trên có gồm, “trên” là cận dưới không gồm (`minExclusive`), “từ” là cận dưới có gồm. “Khoảng 500k” là ưu tiên mềm, không áp trần ngầm. Các facet có cấu trúc là điều kiện rõ ràng. Nếu facet chọn tay xung đột với giá được parse, ưu tiên facet cho cùng thuộc tính, ghi chú điều kiện đã thay. Nếu min > max hoặc khoảng rỗng, trả 422. Không tự bỏ điều kiện khi ít kết quả.

**B. Từ khóa.** Truy vấn exact mã chuẩn hóa và brand, sau đó FTS có trọng số trên tên, mã, mô tả. Quy tắc theo từng token: token người dùng gõ có dấu được giữ nguyên, nên chỉ khớp token có dấu trong `terms`; token không dấu được fold, nên khớp phần đã bỏ dấu. Nhờ vậy “bạn gái” không khớp “bàn”, còn “ban gai” vẫn tìm được “bạn gái”. Dùng `websearch_to_tsquery('simple', :terms)` với input được bind. Bỏ từ mang ý định và từ giá khỏi chuỗi FTS khi đã trích ra. Fallback bằng trigram trên `title_fold`, có ngưỡng hiệu chỉnh và giới hạn số ứng viên. Autocomplete chạy keyword/prefix, debounce khoảng 200 ms, hủy request cũ và không gọi model từng phím.

**C. Ngữ nghĩa.** Chỉ chạy khi `SL_SEMANTIC_ENABLED=true`, tức là sau khi đạt cổng §8.4. Chạy song song lấy query vector và nhánh lexical với timeout riêng. Caffeine cache ngắn theo model + phiên bản parser + HMAC truy vấn semantic đã chuẩn hóa. Không dùng chung kết quả đã filter khác nhau. Query vector chỉ được cấp bởi dịch vụ nội bộ. Kiểm tra dimension, hữu hạn và norm > 0. Embedding timeout, quá tải hoặc index đang nạp lại thì dùng lexical và ghi lý do degraded.

**D. Candidate retrieval.** Khởi điểm 50 ứng viên mỗi nhánh cho trang đầu. Với lọc hẹp ưu tiên exact search trên tập hợp đã lọc, dùng HNSW khi benchmark chứng minh cần. Trên pgvector hỗ trợ iterative scan, thử tăng lượt quét có giới hạn nếu ANN + filter thiếu kết quả. Đo recall so với exact. Không tuyên bố hết sản phẩm nếu chỉ hết cửa sổ ANN.

Ví dụ SQL minh họa nhánh semantic cho “còn hàng dưới 500k”, campaign mặc định, kiểm tra đồng nhất giá/variant/stock và thời gian. Áp cùng predicate cho nhánh lexical bằng query builder hoặc view dùng chung.

```sql
SELECT d.entity_id, best.variant_id, best.offer_id, best.price_vnd,
       e.embedding <=> CAST(:vec AS vector) AS distance
FROM search_embedding e
JOIN search_document d ON d.id = e.document_id AND d.content_hash = e.input_hash
JOIN product p ON p.id = d.entity_id AND p.visibility = 'PUBLIC'
JOIN LATERAL (
  SELECT v.id AS variant_id, o.id AS offer_id, o.price_vnd
  FROM variant v
  JOIN offer o ON o.variant_id = v.id
  JOIN shop s ON s.id = o.shop_id AND s.status = 'ACTIVE'
  WHERE v.product_id = p.id AND v.enabled AND o.status = 'ACTIVE'
    AND o.price_basis = 'STANDARD' AND o.stock = 'IN_STOCK'
    AND o.price_vnd < :exclusive_cap AND o.checked_at >= :fresh_since
    AND (o.valid_until IS NULL OR o.valid_until > :as_of)
    AND EXISTS (
      SELECT 1 FROM affiliate_link l JOIN campaign c ON c.id = l.campaign_id
      WHERE l.offer_id = o.id AND c.id = :campaign AND c.enabled
        AND l.state = 'ACTIVE' AND l.starts_at <= :as_of
        AND (l.ends_at IS NULL OR l.ends_at > :as_of)
        AND c.starts_at <= :as_of AND (c.ends_at IS NULL OR c.ends_at > :as_of)
    )
  ORDER BY o.price_vnd, o.checked_at DESC, o.id
  LIMIT 1
) best ON true
WHERE d.is_public AND d.entity_type = 'PRODUCT' AND e.model_key = 'e5-small-v1'
ORDER BY e.embedding <=> CAST(:vec AS vector)
LIMIT :candidate_limit;
```

Thêm ràng buộc thuộc tính variant vào chính khối LATERAL khi người dùng chỉ định màu, kích cỡ, v.v. Bảo đảm điều kiện category, giá và quyền public cũng áp dụng khi fallback hoặc cached search. Query minh họa cần đo query plan với dữ liệu thật.

**E. Hợp nhất.** Mỗi danh sách chỉ có một dòng mỗi entity, rank bắt đầu ở 1. Gộp FTS và fuzzy làm nhánh lexical, tránh đếm trùng tín hiệu. Điểm mặc định `RRF = Σ 1/(60 + rank_i)`, vắng mặt ở nhánh nào đóng góp 0 ở nhánh đó. Mã chính xác đủ điều kiện được ưu tiên trong chế độ relevance. Tie-break bằng độ đầy đủ dữ liệu rồi ID. Khi sort giá, xác định tập sản phẩm phù hợp trước rồi sort theo giá hợp lệ và ID, không sort riêng từng trang. Không quảng cáo kết quả top-K là toàn bộ catalog.

**F. Phân trang.** Trả tối đa 20 kết quả mặc định, trần 50. Mỗi nhóm xếp hạng tối đa 200 ứng viên.
- **Không giữ snapshot phía server ở P0.** Xếp hạng là tất định (tie-break theo ID, vector query lấy từ cache), nên mỗi trang tính lại thứ tự rồi cắt theo offset.
- **Cursor** là chuỗi opaque ký HMAC, gồm hash query, hash filter, sort, offset và thời điểm cấp, không chứa PII. Cursor không khớp query/filter trả 400. Cursor quá 15 phút trả 410, UI giữ query và bắt đầu lại.
- Trang sau kiểm tra lại quyền và offer như trang đầu.
- **Đánh đổi:** nếu dữ liệu đổi giữa hai lần chuyển trang, một kết quả có thể lặp hoặc bị bỏ qua. Chấp nhận được ở P0. Nút “Xem thêm” bỏ ID đã hiện. Quay lại cách giữ snapshot nếu đo thấy vấn đề. Khi chạm giới hạn hiển thị “Thu hẹp tìm kiếm để xem thêm”. Không hiển thị tổng ước đoán như số thật.

### 8.4 Đánh giá chất lượng

- Bộ test khởi điểm 100 truy vấn do người Việt gắn nhãn, gồm 20 mã/tên, 20 không dấu hoặc lỗi gõ, 20 nhu cầu gián tiếp, 20 giá và thuộc tính, 10 truy vấn đa nghĩa, 10 không có kết quả. Lưu phiên bản catalog, query, ràng buộc và mức liên quan 0–3. Có tập giữ lại để kiểm tra thay đổi.
- So lexical-only, semantic-only và hybrid cùng dữ liệu. Theo dõi top-1 mã duy nhất, Recall@20, NDCG@10, tỷ lệ vi phạm filter, kết quả rỗng và latency. Không gán điểm relevance cho tập hợp không có đáp án đúng, đánh giá nhóm đó riêng.
- Cổng nghiệm thu đề xuất là 0 vi phạm hard filter và 100% top-1 ở mã duy nhất có offer hợp lệ. Hybrid phải cải thiện NDCG@10 nhóm truy vấn theo nhu cầu so với lexical, không phá bộ exact. Nếu chưa đạt, giữ feature flag và chỉnh dữ liệu, parser hoặc model trước khi bật rộng. Cổng này chỉ quyết định bật nhánh ngữ nghĩa. Nó không chặn go-live P0 chạy từ khóa + synonym.
- Truy vấn trống, cực ngắn, nhiễu hoặc ngoài phạm vi không được tự sinh sản phẩm. Ngưỡng từ chối semantic hiệu chỉnh trên tập âm, không chốt một cosine threshold dùng cho mọi model.

<a id="s09"></a>
## 09 · Hợp đồng API và ví dụ

### 9.1 Quy ước

Base path nội bộ `/api/v1` trong service Smart Life. Các route public và admin bên dưới tương đối với base đó. JSON UTF-8, thời gian ISO-8601 UTC, lọc ngày báo cáo theo múi giờ Việt Nam. Public trả DTO allowlist. Không trả ghi chú nội bộ, hoa hồng, secret, vector hoặc stack trace. Các danh sách thường dùng `page` bắt đầu 0, `size` mặc định 20, tối đa 100, sort allowlist có tie-break ID. Search theo cursor như §8. Cần xuất OpenAPI chính xác khi code, ví dụ dưới đây mô tả contract tối thiểu.

| Method và route | Input | Kết quả hoặc quy tắc |
|---|---|---|
| GET `/public/home` | — | Danh mục có dữ liệu, bài nổi bật, bộ sưu tập, bài mới |
| GET `/public/categories/{slug}` | page, size | Intro, breadcrumb, child categories, bài và pagination |
| GET `/public/articles/{slug}` | — | Published revision, SEO, block đã resolve, links, related, cache dependencies nội bộ |
| GET `/public/products/{slug}` | variant tùy chọn | Variant, thông số, offer đúng hạn, nguồn, bài liên quan |
| GET `/public/collections/{slug}` | — | Tiêu chí và item đã resolve theo thứ tự |
| GET `/public/suggest` | q, limit ≤ 8 | Chỉ lấy từ tiêu đề, mã và brand của nội dung đang công khai và synonym đã duyệt. Không dùng log truy vấn |
| GET `/public/search` | q, type, category, minPrice, minExclusive, maxPrice, maxExclusive, inStock, sort, cursor, size | filtersApplied, groups, nextCursor, degraded. Sort trong relevance, price_asc, price_desc. Sort theo giá dùng giá còn mới, không có thì dùng cận dưới khoảng giá, không có cả hai thì xếp cuối |
| GET `/public/sitemap/{kind}` | afterId, limit | Danh sách path chuẩn, lastModified và cursor. Next.js sinh XML |
| POST `/public/events` | Tối đa 20 sự kiện, eventId, loại, ID ngữ cảnh, `placementKey` theo §5.1 | 202, dedupe eventId, rate limit. Không nhận URL đích tự do |
| POST `/public/tools/{tool}` | P1, payload typed theo công cụ | Danh sách thỏa điều kiện và lý do, 422 với dữ liệu sai |

| Method và route quản trị | Quyền | Hành vi |
|---|---|---|
| GET `/admin/auth/csrf`, POST `/admin/auth/login`, POST `/admin/auth/logout`, GET `/admin/auth/me` | Operator | Cấp CSRF trước đăng nhập, session cookie bảo mật, logout thu hồi server-side, me trả role và CSRF token |
| GET/POST `/admin/articles`, GET/PATCH `/admin/articles/{id}` | Editor+ | Danh sách hoặc thao tác draft. PATCH yêu cầu If-Match |
| POST `/admin/articles/{id}/submit` | Editor+ | Đưa đúng revision vào duyệt |
| GET `/admin/articles/{id}/preview` | Editor+ | Preview revision theo ID, không cache |
| POST `/admin/articles/{id}/{action}` | Reviewer+ | action thuộc approve, reject, schedule, cancel-schedule, publish, unpublish, restore. Bắt buộc version, revisionId và lý do khi gỡ |
| GET/POST/PATCH `/admin/{resource}` hoặc `/admin/{resource}/{id}` | Editor+ đọc, Reviewer+ ghi ở P0 | categories, products, variants, collections, offers, links. Ghi theo DTO riêng. Từ P1, thao tác ghi của Editor tạo thay đổi chờ duyệt |
| POST `/admin/{resource}/{id}/activate` hoặc `/deactivate` | Reviewer+ | Kiểm tra toàn vẹn, khoảng hiệu lực, emit invalidation |
| POST `/admin/imports/preview`, POST `/admin/imports/{id}/commit` | Editor+, Reviewer+ tương ứng | Dry-run CSV và áp dụng batch một lần |
| POST `/admin/media/uploads`, POST `/admin/media/{id}/complete` | Editor+ | Cấp upload có hạn và xác thực object trước khi đưa dùng |
| GET `/admin/reports/{kind}` | Reviewer+ | from, to, category, campaign. Click, search, content hoặc attribution khi có nguồn. Trả JSON, hoặc CSV khi `format=csv`. P0 chưa có màn hình |
| GET `/admin/jobs`, POST `/admin/jobs/{id}/retry`, POST `/admin/search/reindex` | Admin | Job bất đồng bộ 202, trạng thái, progress, lý do retry |
| GET `/admin/audit`, PATCH `/admin/users/{id}` | Admin | Lọc audit, cập nhật quyền và thu hồi phiên cũ |

**Đồng thời và lỗi.** Ghi cần version dùng ETag + If-Match, thiếu trả 428, sai precondition trả 412, tranh chấp workflow/unique trả 409. Các thao tác publish/import/replay gửi Idempotency-Key. Lưu fingerprint payload + actor + route + kết quả, TTL đề xuất 24 giờ. Sau xác thực, kiểm tra key đã hoàn tất trước khi so If-Match để trả lại kết quả lần đầu cho retry hợp lệ. Cùng key khác payload trả 409. Ràng buộc business vẫn chống ghi trùng sau TTL. 400 cú pháp, 401 chưa xác thực, 403 không có quyền, 404 không công khai/không tồn tại, 422 filter sai, 429 kèm Retry-After, 503 khi dependency thiết yếu lỗi.

### 9.2 Ví dụ tìm kiếm xuyên suốt

```http
GET /api/v1/public/search?q=ban%20phim%20co%20duoi%20500k&type=PRODUCT&inStock=true&size=10
```

```json
{
  "requestId": "sl-demo-01",
  "filtersApplied": {
    "query": "ban phim co",
    "maxPrice": 500000,
    "maxExclusive": true,
    "inStock": true
  },
  "groups": [{
    "type": "PRODUCT",
    "items": [{
      "id": 101,
      "slug": "ban-phim-mau-68",
      "name": "Bàn phím cơ mẫu 68 phím",
      "matchedVariantId": 201,
      "matchedOfferId": 401,
      "priceVnd": 459000,
      "priceCheckedAt": "2026-12-18T02:00:00Z",
      "reasonCodes": ["TITLE_MATCH", "WITHIN_BUDGET", "IN_STOCK"]
    }],
    "nextCursor": null,
    "truncated": false
  }],
  "degraded": false
}
```

Bản ghi minh họa là dữ liệu giả lập, không phải thông tin thương mại. Nhánh bài viết dùng DTO riêng không có price. Search response không bắt buộc trả URL affiliate cho đến khi có placement được duyệt. Ở P0, kết quả search trỏ về trang sản phẩm, và click affiliate ghi ở đó với `product:{productId}` (§5.1).

Item khớp bằng khoảng giá (ví dụ 105 khi không lọc còn hàng) có `"priceVnd": null`, `"priceBand": {"minVnd": 350000, "maxVnd": 420000, "verifiedAt": "2026-12-12T03:00:00Z"}` và `reasonCodes` chứa `WITHIN_BUDGET_BAND`. Tập `reasonCodes` gồm `EXACT_MODEL`, `TITLE_MATCH`, `WITHIN_BUDGET`, `WITHIN_BUDGET_BAND`, `IN_STOCK`, `SEMANTIC_MATCH`.

### 9.3 Ví dụ publish và lỗi

```http
POST /api/v1/admin/articles/301/publish
If-Match: "7"
Idempotency-Key: 26a67b46-7bcb-4079-a934-591d358a4bc0
Content-Type: application/json

{"revisionId":701}
```

Thành công 200 khi transaction đã commit, trả `articleId, revisionId, version, publishedAt, propagationStatus`. Nếu cache và index còn cập nhật, Back Office hiển thị “Đã xuất bản, đang cập nhật trang và tìm kiếm”. Scheduler trả 202 kèm jobId cho yêu cầu hẹn giờ.

```json
{
  "status": 409,
  "code": "REVISION_NOT_APPROVED",
  "message": "Phiên bản này chưa được duyệt.",
  "fieldErrors": [],
  "traceId": "sl-demo-02"
}
```

### 9.4 Webhook riêng giữa API và Next.js

Đề xuất `POST /internal/revalidate` trên host nội bộ Next.js, ngoài base REST. Ký HMAC-SHA256 trên timestamp, event ID và digest body theo format đóng băng ở cả hai đầu. Chấp nhận lệch đồng hồ tối đa 5 phút. Replay thành công trả 2xx idempotent, sai chữ ký trả 401, body quá lớn trả 413. Con đường gọi lại ký timestamp mới với cùng event ID. Đích tự map ID sang cache tag hợp lệ, từ chối đường dẫn tùy ý và wildcard từ request.

```json
{
  "eventId": "0a3a3cda-5ba9-4d20-b196-c71d577511f2",
  "type": "OFFER_CHANGED",
  "aggregateId": 401,
  "version": 9,
  "productIds": [101],
  "affectedArticleIds": [301, 302],
  "affectedCollectionIds": [501]
}
```


<a id="s10"></a>
## 10 · SEO, Next.js và cache

### 10.1 Chiến lược render

P0 chạy một Next.js Node instance trên VPS. Dùng Server Components cho nội dung đọc, Client Components cho autocomplete, filter, video, compare và đo sự kiện. Cấu hình cache rõ theo phiên bản Next.js đã pin. Không dựa vào mặc định của framework. Kiểm tra cả HTML ban đầu lẫn điều hướng trong app.

| Loại | TTL khởi điểm | Cache tag hoặc cơ chế |
|---|---:|---|
| Home | 10 phút | `sl:home` |
| Category và trang phân trang | 30 phút | `sl:category:{id}` |
| Article | 24 giờ cho nội dung ổn định. Thẻ sản phẩm không chứa số tiền (§3.2) | `sl:article:{id}` và phụ thuộc sản phẩm |
| Product | 0: dynamic `no-store` vì hiện giá và khoảng giá có hạn | Đọc trực tiếp API mỗi request |
| Collection | 1 giờ. Thẻ không chứa số tiền | `sl:collection:{id}` |
| Deal nếu triển khai | Tối đa 1–5 phút, điều chỉnh theo hạn | Dynamic khi có hạn cứng |
| Trang chính sách | Khi deploy hoặc publish | Static hoặc tag theo page |
| Search, admin, preview, session | 0 | private/no-store theo ngữ cảnh |
| Sitemap | 1 giờ + invalidation | `sl:sitemap:{kind}` |

**Giá và link có hạn.** TTL trang không được quyết định một mình thời gian hợp lệ của offer. Schedule job ở mốc hết hạn, invalidation khi cập nhật và giới hạn tuổi fragment. ISR có thể phục vụ bản cũ khi tái tạo lỗi. Với giá/link phải dừng chính xác theo giờ, render route hoặc vùng offer động đọc trực tiếp dữ liệu mới với no-store, hoặc không đưa dữ liệu có hạn vào HTML cache. Khi chưa bảo đảm điều kiện này, bài chỉ hiển thị CTA còn hạn đã kiểm tra hoặc link nội bộ đến chi tiết. Không phụ thuộc vào JavaScript để che giá sai đã gửi cho crawler. **Quyết định P0:** dùng cả hai cách. Trang sản phẩm render dynamic. Các trang ISR không đưa số tiền vào HTML và chỉ đưa link affiliate còn hạn ≥ 24 giờ (§3.2).

### 10.2 Invalidation và nhất quán

1. Thay đổi product, offer, campaign, link, media hoặc revision ghi event cùng transaction. Xác định tập trang theo bảng placement, collection_item, danh mục và phụ thuộc của homepage. Khi đổi quan hệ, lấy cả tập cũ lẫn mới.
2. Worker gom ID, chia lô, gửi webhook HMAC. Next.js gọi API revalidation phù hợp phiên bản đã khóa. Dùng tag cho dữ liệu chung, path cho trang cần làm mới, bao gồm cả slug cũ và mới. Nếu cache theo slug, giữ ánh xạ slug–ID và xóa cả negative cache.
3. Invalidation chỉ đánh dấu cache. Với trang ưu tiên, worker chủ động GET sau revalidate và đối chiếu revision/cờ hiệu lực. Đánh dấu propagation hoàn tất sau kiểm tra. Không lưu error body 5xx thành HTML hợp lệ.
4. Cloudflare Free và Nginx chủ yếu cache file có hash, CSS, JS và ảnh công khai. Bypass HTML P0 để Next.js làm chủ freshness. Nếu thêm full-page CDN cache sau này, tách response HTML/RSC, query và cookie, purge cả hai tầng, kiểm tra cache poisoning và cá nhân hóa.
5. Nếu scale Next.js nhiều replica, chuyển sang cache handler chia sẻ hoặc phát invalidation đến mọi replica, kiểm tra deployment version. Caffeine chỉ là cache cục bộ. Không cache quyền và giá nhạy thời gian lâu hơn mốc hiệu lực.

**Gỡ khẩn.** Tắt link/asset tại nguồn và enqueue invalidation ưu tiên. Khi không xác nhận được bản mới, operator bật bypass cache hoặc tạm chặn URL bị ảnh hưởng tại Nginx, trả 503 + Retry-After khi chặn tạm. Kiểm tra từ ngoài bằng URL chuẩn và URL cũ trước khi mở lại. Link đã tải về trình duyệt hoặc đã chia sẻ sang nền tảng khác không thể thu hồi bằng cách xóa cache tại Smart Life. Nếu cần, yêu cầu bên phát hành vô hiệu hóa link gốc.

### 10.3 Chính sách SEO

- **Metadata.** Head có title, mô tả riêng, chuẩn ngôn ngữ, canonical tuyệt đối, Open Graph và ảnh chia sẻ hợp lệ. Lấy origin từ cấu hình tin cậy. Loại utm khỏi canonical. Mỗi trang phân trang có nội dung riêng dùng self-canonical, liên kết trang trước/sau bằng thẻ a.
- **Index.** Search nội bộ, filter tự do, công cụ với trạng thái riêng và kết quả trống dùng noindex. Hub chủ đề chỉ index khi có ≥ 3 bài đã xuất bản. Trang sản phẩm chỉ index khi đủ cả ba điều kiện: có phần viết riêng của biên tập (mô tả, lý do chọn, giới hạn, tổng cộng ≥ 150 từ), có thông số đã xác minh, và được ít nhất một bài đã xuất bản tham chiếu. Trang không đủ điều kiện dùng `noindex, follow`, để tránh bị xếp vào nội dung affiliate mỏng. Không chặn crawl các trang cần đọc noindex. Admin và preview có auth. Staging được bảo vệ bằng auth và noindex. robots.txt không phải cơ chế bảo mật.
- **Dữ liệu có cấu trúc.** Article/BlogPosting, BreadcrumbList và Organization khi khớp nội dung. Product/Offer chỉ trên trang chi tiết phù hợp, không nhận mình là người bán nếu chỉ giới thiệu. Thiếu giá/availability tin cậy thì bỏ trường hoặc bỏ markup không đủ điều kiện. VideoObject chỉ khi đáp ứng điều kiện. Không dựng rating, số người mua hay kết quả thử nghiệm giả.
- **Sitemap.** Index XML tách bài, sản phẩm, collection và category. Tối đa 50.000 URL hoặc 50 MB chưa nén mỗi file, phân lô thấp hơn nếu cần. Chỉ đưa canonical 200 có thể index, cập nhật lastmod khi nội dung có thay đổi đáng kể, bỏ bản gỡ, noindex và redirect.
- **HTTP.** 301/308 khi đổi đường dẫn lâu dài, 404 khi không có hoặc chưa công khai, 410 nếu đã gỡ vĩnh viễn có chủ đích (bài `UNPUBLISHED` trả 404 vì có thể xuất bản lại, bài `ARCHIVED` trả 410), 503 khi sự cố tạm thời. Không biến timeout thành 404. Xác định status trước khi stream nếu cần mã HTTP thật.
- **Nội dung.** Mỗi chủ đề có bài trụ cột, bài giải quyết vấn đề, tiêu chí chọn và ví dụ. Dùng internal link đúng ngữ cảnh. Chỉ tạo landing nhu cầu/ngân sách nếu có nhu cầu thật, dữ liệu đủ, nội dung riêng và reviewer duyệt. Không index tích Descartes của filter.
- **Kiểm chứng.** Dùng Search Console, URL Inspection, Rich Results Test và kiểm tra HTML không JS. Theo dõi duplicate canonical, trang bị crawl nhưng không index, 404 bất thường và trang mồ côi. Không hứa traffic hoặc thứ hạng.

### 10.4 Hiệu năng frontend

Mục tiêu dữ liệu người dùng thực p75 phân tách mobile/desktop là LCP ≤ 2,5 giây, INP ≤ 200 ms, CLS ≤ 0,1. Trước khi đủ dữ liệu thật, dùng lab test và đánh dấu là số đo lab. Ảnh hero đúng kích thước, không lazy load ảnh LCP. Ảnh dưới màn hình lazy load, có width/height và sizes. Giảm bundle JavaScript, tải font subset tiếng Việt, chỉ khởi tạo player sau khi người xem nhấn. Không cho script analytics ảnh hưởng luồng mở link.

<a id="s11"></a>
## 11 · Media, AI và phân phối nội dung

### 11.1 Storage và quyền

- Lưu object key độc lập nhà cung cấp. Đề xuất key `public/{yyyy}/{MM}/{hash}-{width}.webp`, không nhúng domain storage trong body bài. Ảnh public qua `media.<domain>`. Bản gốc private, preview có hạn. Dev có thể dùng local storage qua cùng interface.
- R2 là lựa chọn đề xuất. Không giả định miễn phí vô hạn. Đo GB-tháng, lượt ghi/đọc, dung lượng ảnh biến thể, cache hit, phí xử lý ảnh và sao lưu. Kiểm tra giá, điều khoản và ngân sách trước khi bật. Hugging Face chỉ dành cho tài nguyên AI có quyền chia sẻ phù hợp. Không dùng kho dataset public làm CDN mặc định cho media thương mại.
- Upload từ admin qua URL ký ngắn hạn vào vùng tạm. Server xác minh magic bytes, kích thước, số pixel, quyền sở hữu key, checksum, rồi re-encode, bỏ toàn bộ metadata gồm EXIF vị trí (re-encode thay cho quét virus: ảnh được giải mã và mã hóa lại từ pixel nên không mang theo nội dung lạ), chặn SVG hoặc nội dung active chưa được xử lý. Worker sinh ảnh 480/768/1200 px nếu bản gốc đủ lớn. Chỉ asset READY còn quyền mới được publish.
- Dữ liệu quyền gồm nguồn, tác giả, bằng chứng, phạm vi thương mại, ngày hết hạn, yêu cầu ghi công. Không suy ra quyền tái sử dụng từ việc thấy ảnh trên Shopee. Khi hết quyền, gỡ khỏi trang liên quan và CDN. Không dùng URL upload private làm canonical ảnh.
- Video P0 dùng ID provider nằm trong danh sách cho phép, thumbnail, phụ đề và mô tả text. Nhúng sau khi người dùng tương tác và khi đáp ứng quyền riêng tư. Giữ phương án xem nội dung bài nếu video bị xóa.

### 11.2 Pipeline nội dung mở rộng

```text
Nhu cầu → brief → nguồn & sản phẩm xác minh → draft → kiểm tra dữ kiện/trùng lặp
       → Reviewer → bài public → phiên bản rút gọn → duyệt riêng từng kênh
```

Một bài có thể sinh kịch bản dọc 9:16, bản carousel và mô tả chia sẻ. P2 ưu tiên template Remotion + FFmpeg với ảnh thật, pan/zoom nhẹ, phụ đề và âm thanh có bản quyền phù hợp. AI video cloud chỉ khi có quyền thương mại và API được phép. Không dựa vào quota web miễn phí để hứa sản lượng. Khi hết quota, dùng footage hợp pháp hoặc template. Không mô phỏng tính năng, hiệu quả hay trải nghiệm chưa có chứng cứ.

Job render giữ input revision, template version, asset IDs, output hash và trạng thái. Worker có thể chạy ngoài VPS để tránh giành CPU với PostgreSQL. Chỉ cấp quyền lấy asset của job, upload kết quả vào vùng review. Không tự đăng lên TikTok, YouTube hay nền tảng khác khi chưa có cấu hình, ủy quyền và duyệt. Đo hiệu quả từng bản qua campaign nguồn riêng.

<a id="s12"></a>
## 12 · Đo lường và báo cáo

| Event | Khi nào phát | Thuộc tính tối thiểu |
|---|---|---|
| page_view | Một lần khi mở hoặc chuyển route thành công | pageKey, contentType, sourceGroup |
| search_submitted | Enter hoặc chọn gợi ý, không đo từng phím | requestId, intentGroup, resultBucket, degraded |
| search_result_opened | Khách mở kết quả | requestId, type, entityId, rank |
| product_impression | Đề xuất ≥50% thẻ hiển thị ít nhất 1 giây, một lần mỗi placement trong page view | pageViewId, placementKey, productId |
| affiliate_click | Người dùng thực sự bấm CTA | eventId, pageViewId, placementKey, offerId, linkId, campaignId |
| tool_completed | Hoàn thành công cụ P1 | toolName, số kết quả, khoảng ngân sách đã gom nhóm |

**Ghi nhận.** Dùng `sendBeacon` hoặc fetch keepalive nếu được phép, điều hướng trực tiếp không đợi response. Chỉ lưu event hợp lệ, dedupe theo eventId, kiểm tra ID thuộc placement. Không gửi query nhạy cảm hoặc URL chứa token vào GA4. Chuẩn hóa source/channel, giới hạn chiều dài. Tách bot, preview, admin, retry và môi trường test. Việc chặn tracking hoặc tắt JS có thể làm báo cáo thiếu click.

**Quyết định P0 về đồng ý.**
- Chỉ thu event first-party ở bảng trên, không dùng cookie, không lưu IP (IP chỉ dùng trong bộ nhớ để rate limit), không lưu query thô, `pageViewId` sinh ngẫu nhiên cho mỗi lượt xem.
- Coi đây là số liệu vận hành cần thiết, **chờ xác minh pháp lý** (§13.7).
- GA4 và mọi script bên thứ ba tắt cho tới khi có cơ chế đồng ý.
- Event click chỉ được nhận khi `offerId`/`linkId` thuộc đúng sản phẩm hoặc dòng mà `placementKey` trỏ tới (§5.1).

| Chỉ số | Công thức và giới hạn |
|---|---|
| CTR thẻ | Số cặp pageViewId + placement có cả impression và click / số cặp có impression trong cùng tập đo. Mẫu số 0 hiển thị N/A |
| Tỷ lệ search rỗng | Search hợp lệ có 0 kết quả / tổng search hợp lệ. Báo riêng timeout và degraded |
| Search success | Search có ít nhất một kết quả được mở / search hợp lệ, dùng requestId để nối |
| Click ra Shopee | Event website sau lọc trùng và bot. Không gán nhãn click được Shopee ghi nhận |
| Đơn và hoa hồng | Chỉ từ báo cáo đáng tin cậy, phân loại theo trạng thái và nguồn. Không cộng nhiều phiên bản của cùng dòng |
| EPC có điều kiện | Hoa hồng được xác nhận gắn đúng cohort chiến dịch / click nội bộ đủ điều kiện. Thiếu mapping/cửa sổ tương ứng thì N/A |

Báo cáo lọc ngày Việt Nam theo khoảng nửa mở từ 00:00 ngày đầu đến 00:00 ngày sau ngày cuối, chuyển UTC trước truy vấn. Dashboard tách ngày phát sinh, ngày chốt báo cáo và thời điểm đồng bộ. Hiển thị coverage đo lường khi có thể, không so trực tiếp cohort chưa chốt với cohort đã chốt.

<a id="s13"></a>
## 13 · Bảo mật và quyền riêng tư

1. **Quản trị.** Không mở đăng ký admin công khai. Cấp user đầu tiên qua quy trình bootstrap một lần. Mật khẩu băm Argon2id hoặc BCrypt theo cấu hình đã kiểm tra. Đặt host admin sau Cloudflare Access (repo đã dùng cho `kira-credit-card`) để trang đăng nhập không lộ ra Internet. Đăng nhập và phân quyền của ứng dụng vẫn giữ nguyên, là lớp bảo vệ chính. MFA riêng của ứng dụng để P1, chỉ làm nếu bỏ Cloudflare Access. Rate limit đăng nhập theo tài khoản và nguồn, trả lỗi chung.
2. **Phiên.** Đề xuất Spring Security + Spring Session JDBC, cookie host-only Secure, HttpOnly, SameSite phù hợp, rotate session ID khi đăng nhập. Kiểm tra CSRF cả luồng login và mutation, cấp token trước đăng nhập qua endpoint công khai giới hạn trên host admin. Hết hạn idle và tuyệt đối, revoke khi logout/đổi quyền. CORS chỉ origin cụ thể khi cần.
3. **Phân quyền.** Áp RBAC ở API và service, không chỉ giấu nút Angular. DTO không cho client tự set approvedBy, role hoặc trạng thái xuất bản. Audit thay đổi link và giá, redaction token, không log Authorization/cookie.
4. **Đầu vào.** Bind SQL, allowlist sort, validate schema block, escape HTML và JSON-LD khi nhúng trong script. Sanitize rich text. CSP giới hạn script, frame, media và connect. Kiểm tra HTTPS, host và port của link. Không dùng endpoint nhận destination tự do.
5. **Nguồn ngoài.** Nếu worker phải truy xuất URL, chỉ dùng nguồn được duyệt, kiểm tra DNS và từng redirect, chặn địa chỉ nội bộ, metadata và URL chứa userinfo. Giới hạn dung lượng, timeout và egress. Tránh phát sinh click affiliate giả khi kiểm tra link.
6. **Hạ tầng.** TLS từ edge tới origin có xác minh chứng chỉ. Không tin client IP header từ nguồn tùy ý. Tách role migration/runtime/backup, private network, secret theo môi trường, rotate và audit. Không đặt credential trong biến NEXT_PUBLIC, repository, trang preview hay log CI.
7. **Riêng tư.** Giảm dữ liệu thu thập. Trước go-live, đối chiếu Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân (cần xác minh văn bản và hiệu lực hiện hành), đặc biệt cho quyết định đồng ý ở §12. Không fingerprint độc giả phục vụ attribution. Đề xuất tắt mặc định tracking không thiết yếu đến khi có cơ sở xử lý/đồng ý phù hợp. Có chức năng rút đồng ý, chính sách và kênh yêu cầu xóa. Không lưu query raw mặc định. Báo cáo từ khóa cần bước lọc PII, ẩn nhóm quá ít và phê duyệt riêng.
8. **Lưu giữ đề xuất.** Event thô 30 ngày, tổng hợp không định danh 12 tháng, log vận hành 14 ngày, audit quản trị 180 ngày. Thiết lập retention theo quy định, mục đích và nghĩa vụ riêng trước production. Không áp lịch xóa này cho chứng từ có nghĩa vụ lưu theo luật.
9. **Điều kiện trước go-live.** Kiểm tra điều khoản affiliate, quyền dùng hình ảnh/giá/logo, URL chia sẻ, công khai quảng cáo, quyền riêng tư, thủ tục website, quyền kinh doanh và nghĩa vụ thuế theo mô hình thực tế tại Việt Nam. Tài liệu kỹ thuật không kết luận mức thuế hoặc miễn thủ tục.


<a id="s14"></a>
## 14 · Vận hành, triển khai và khôi phục

### 14.1 Topology và cấu hình

Topology P0 dựa trên số đo các VPS hiện có ngày 18/12/2026 (chi tiết và IP ở `SMART_LIFE_PLAN.md`):

| VPS | Vai trò |
|---|---|
| `kira-app`, OCI Singapore, 1 OCPU / 20 GB, RTT từ VN ≈ 84 ms | Nginx, web, admin, API, PostgreSQL. Gần độc giả nhất, mà HTML bypass CDN nên TTFB phụ thuộc vào origin. API và DB chung host nên cổng DB không rời network Docker |
| `kira-24gb`, OCI Milan, 4 OCPU / 24 GB | Embedding (khi bật semantic), staging, benchmark, diễn tập restore. Nối với kira-app qua WireGuard, RTT ≈ 174 ms |
| `contabo`, EU, khác nhà cung cấp | Kho backup mã hóa |
| `kira-queue`, OCI Singapore, cùng subnet với kira-app | Không chạy gì của Smart Life. P1 gọi `kira-affilate` qua IP private |

Điểm nghẽn là 1 OCPU của kira-app: nâng OCPU trước khi tách thêm dịch vụ. Nginx dùng host riêng cho public, admin và media. Chỉ reverse proxy nhận lưu lượng public. Dùng image PostgreSQL có sẵn pgvector tương thích, pin version và digest. Chưa có số liệu để cam kết số người dùng đồng thời.

| Biến đề xuất | Phạm vi | Mục đích |
|---|---|---|
| SL_PUBLIC_ORIGIN, SL_ADMIN_ORIGIN, SL_MEDIA_ORIGIN | Server | Domain theo môi trường, không dùng Host header để tạo canonical |
| SL_API_INTERNAL_URL, SL_WEB_INTERNAL_URL | Container | Address nội bộ API và webhook |
| SL_DB_URL, SL_DB_USER, SL_DB_PASSWORD_FILE | API | Kết nối PostgreSQL runtime. Flyway có credential riêng |
| SL_REVALIDATION_SECRET_FILE | API và web | HMAC theo môi trường, hỗ trợ xoay khóa |
| SL_EMBEDDING_URL, SL_MODEL_KEY, SL_MODEL_DIM, SL_SEMANTIC_ENABLED | API | Endpoint private, model, dimension, kill switch semantic |
| SL_MEDIA_PROVIDER, SL_R2_BUCKET, SL_R2_ENDPOINT, SL_R2_SECRET_FILE | API và worker | Storage và credential phạm vi hẹp |
| SL_AFFILIATE_MODE | API | MANUAL mặc định. Chỉ bật ADAPTER sau kiểm tra |
| SL_TRACKING_ENABLED, SL_PRICE_MAX_AGE, SL_PRICE_BAND_MAX_AGE, SL_JOB_CONCURRENCY | API | Bật đo theo môi trường, TTL của giá và khoảng giá, giới hạn job |

Kiểm tra cấu hình lúc startup, báo lỗi dễ hiểu nếu thiếu biến bắt buộc. Không yêu cầu secret chưa dùng khi integration tắt. Nếu dimension sai, chặn index sai, tắt semantic và báo degraded thay vì phá nhánh lexical. Healthcheck liveness đánh giá process, readiness phân biệt DB thiết yếu và AI tùy chọn. Giới hạn Hikari pool theo tổng connection budget gồm mọi replica, job, migration và phần dự phòng cho admin.

### 14.2 Outbox và lịch nền

- Ghi business record và outbox cùng transaction. Mỗi consumer có delivery độc lập, ví dụ cập nhật lexical, enqueue embedding, invalidation HTML và kiểm tra propagation. Không để lỗi model chặn publish.
- Claim theo batch với `FOR UPDATE SKIP LOCKED`, ghi lease/attempt rồi commit. Thực hiện HTTP ngoài transaction, ack theo lease token để worker hết hạn không ghi đè worker mới. Lease hết hạn có thể claim lại. Thiết kế at-least-once, consumer idempotent và kiểm tra source_version.
- Retry lỗi tạm thời theo backoff có jitter, ví dụ 10 giây, 1 phút, 5 phút, 30 phút và 2 giờ. Tôn trọng Retry-After. Lỗi quyền/cấu hình không retry liên tục. Quá số lần chuyển dead letter có lý do và thao tác replay được phân quyền.
- Lịch đề xuất: publish đến hạn mỗi phút, quét link/giá hết hạn mỗi 5 phút kèm job chính xác cho hạn cứng, kiểm tra index và orphan hằng đêm, tổng hợp báo cáo sau ngày Việt Nam. Không quét link bằng click tự động. Tần suất đồng bộ ngoài phải phù hợp quyền và hạn mức.

### 14.3 Ngân sách hiệu năng đề xuất

| Metric | Đích khởi điểm | Điều kiện đo |
|---|---|---|
| HTML TTFB trang ISR đã warm | p95 ≤ 500 ms | Từ vị trí đại diện độc giả Việt Nam, đo origin và edge riêng |
| Suggest | p95 ≤ 150 ms | Tại API, không gọi embedding |
| Search lexical | p95 ≤ 300 ms | Tại API với filter và phân trang |
| Search hybrid | p95 ≤ 800 ms | Chỉ đo khi bật semantic. Tại API, model đã warm. Log cache hit/miss và tỷ lệ fallback riêng |
| Cập nhật nội dung | p95 ≤ 60 giây | Từ commit đến GET thấy revision mới trong điều kiện bình thường |
| Embedding mới | p95 ≤ 5 phút | Đo hàng chờ sau publish dưới tải bình thường |
| API 5xx | < 1% | Cửa sổ 15 phút có đủ mẫu. Tách lỗi phụ thuộc và timeout |

Bài thử đề xuất trên staging dùng 10.000 sản phẩm, 30.000 offer, 1.000 bài. Warm 5 phút, chạy 15 phút ở 10 request/giây với 60% đọc trang, 25% search, 10% suggest, 5% event. Thử cold start, cache hit/miss, tắt embedding, batch update và tăng tải theo bậc. Lặp khi đạt 100.000 document. Ghi cấu hình máy, phiên bản model, p50/p95/p99, CPU, RAM, GC, I/O, query plan, pool wait, số request và quality delta. Số trên là tiêu chí đề xuất, chưa phải kết quả test hay dự báo traffic.

### 14.4 CI/CD và rollback

1. Lọc thay đổi trong `smart-life/**`, chỉ chạy kiểm tra liên quan. Tôn trọng `AGENTS.md` root và override áp dụng khi làm việc trong repo. Tài liệu thuần Markdown chỉ kiểm tra liên kết, ví dụ và cấu trúc.
2. Khi xây pipeline cho module, pin Node/JDK, Maven wrapper và lockfile. Kiểm tra contract, migration trên PostgreSQL có extension thật và test tập trung. Build image bất biến gắn commit SHA, không chép secrets vào image. Mọi thay đổi workflow được review riêng.
3. Backup trước migration. Dùng expand → backfill → chuyển đọc/ghi → contract ở bản sau. Đảm bảo image trước còn chạy được khi rollback. Migration Flyway đã lên production không sửa tại chỗ.
4. Deploy staging, smoke test home, article, canonical, filter, admin và webhook. Deploy production theo điều kiện repo. Kiểm tra health, warm các trang quan trọng, kiểm tra cache và metric. Không cần thay đổi app khác trong monorepo.
5. Khi lỗi, tắt flag tích hợp gây sự cố, rollback image về SHA tốt đã biết và kiểm tra lại. Nếu dữ liệu sai, cô lập ghi và khôi phục có kiểm soát. Không drop volume để rollback.

### 14.5 Quan sát, backup và playbook

Log JSON có traceId, route template, status, latency, cache state, event ID và lý do degraded. Theo dõi pool, lock wait, chậm SQL, CPU/IO, disk, cache hit, lag outbox, embedding lỗi, tỷ lệ không tìm thấy, lỗi webhook, chi phí storage. Giới hạn cardinality, không dùng raw query, URL hoặc user ID làm nhãn metric.

| Tín hiệu | Xử lý ưu tiên | Bằng chứng khôi phục |
|---|---|---|
| Search chậm, CPU model cao | Tắt semantic tạm, giảm concurrency, kiểm tra query plan | Lexical hoạt động, đúng filter, latency ổn định |
| Trang cũ sau publish | Kiểm tra outbox → delivery → chữ ký → tag → response proxy | Revision ngoài public trùng bản duyệt |
| Adapter lỗi quyền hoặc rate limit | Dừng sync, giữ manual mode, cảnh báo | Quyền được xác nhận và dry-run thành công |
| PostgreSQL mất kết nối | Tạm dừng job không cần, phục vụ HTML hợp lệ còn cache, route phụ thuộc trả 503 | Pool phục hồi, đọc/ghi kiểm tra đúng, backlog giảm |
| Disk gần đầy | Dừng batch lớn, kiểm tra log/backup/WAL/index, mở rộng volume | Dung lượng an toàn, backup kiểm chứng được |
| Media bị thu hồi | Vô hiệu hóa asset, thay dự phòng, purge và rà trang dùng | Không còn file public vi phạm ở URL do hệ thống kiểm soát |

**Khôi phục.** Đề xuất RPO ≤ 24 giờ và RTO ≤ 4 giờ cho MVP. Backup PostgreSQL hằng ngày, mã hóa ngoài VPS, giữ 7 bản ngày và 4 bản tuần tùy dung lượng. Sao lưu riêng media gốc và cấu hình phục hồi, giữ khóa giải mã ngoài nơi backup. Nếu cần RPO nhỏ hơn, bổ sung WAL archive/PITR. Hằng tháng restore vào môi trường cô lập, tắt outbound thật, kiểm tra row counts, FK, revision, link, quyền và ảnh mẫu, rebuild search khi cần, đo thời gian và ghi kết quả. Cảnh báo ngay nếu backup lỗi hoặc bản thành công gần nhất quá 24 giờ.

<a id="s15"></a>
## 15 · Kiểm thử và nghiệm thu

### 15.1 Dữ liệu chuẩn nhỏ

Dùng dữ liệu giả lập, đồng hồ cố định `2026-12-18T03:00:00Z`, campaign mặc định trong hạn, đơn vị VND. Không gửi click đi Shopee thật. Product 101 có variant 201, offer 401 giá 459.000 còn hàng, kiểm lúc 02:00Z. Product 102 có giá đúng 500.000 còn hàng. Product 103 có trắng 459.000 hết hàng, đen 529.000 còn hàng. Product 104 giá 399.000 lần cuối kiểm 72 giờ trước. Bài 301 và 302 cùng tham chiếu 101, bài 303 chưa duyệt. Product 105 không có giá còn mới, nhưng variant mặc định có khoảng giá 350.000–420.000 kiểm ngày 2026-12-12. Product 106 tên “Bàn gấp gỗ mini”, dùng cho ca dấu tiếng Việt. Bổ sung một mẫu Logitech G304, một G3040 và một link hết hạn.

### 15.2 Ma trận chấp nhận

| ID | Ca kiểm thử | Đạt khi |
|---|---|---|
| AC01 | Tải bài 301 không JavaScript, mở một trang sản phẩm thiếu phần viết riêng | Có H1, nội dung, disclosure, liên kết đúng, metadata và canonical trong HTML. Thẻ trong bài không chứa số tiền. Trang sản phẩm không đủ điều kiện §10.3 có `noindex, follow` |
| AC02 | Khách mở 303, sitemap, search, gợi ý | 404 ở public, không rò draft qua các kênh khác. Preview hợp lệ chỉ cho operator |
| AC03 | Hai editor lưu cùng version | Lần thứ hai nhận 412, không mất thay đổi của người đầu |
| AC04 | Publish lặp cùng key, rồi cùng key khác payload | Một lần publish logic, một tập event, payload khác trả 409 |
| AC05 | Gửi publish khi revision chưa duyệt hoặc bằng quyền Editor; Editor sửa offer; approve thiếu mục checklist | 409 khi sai workflow hoặc thiếu checklist, 403 khi thiếu quyền |
| AC06 | Tìm `ban phim co`, mã G304, typo nhẹ và `quà cho bạn gái` | Hỗ trợ không dấu, mã đúng ưu tiên, không trộn mã gần như exact. Query có dấu “bạn” không trả 106 chỉ vì khớp “bàn” |
| AC07 | Tìm còn hàng dưới 500k, rồi không quá 500k, sau đó bỏ điều kiện còn hàng | 101 có ở cả hai lần đầu, 102 chỉ ở lần hai, 103 và 104 không lọt qua lần nào. Khi bỏ “còn hàng”, 105 xuất hiện với `WITHIN_BUDGET_BAND`, `priceVnd = null` và nhãn tầm giá |
| AC08 | Màu trắng + dưới 500k + còn hàng | 103 bị loại dù một variant khác còn hàng |
| AC09 | Ngắt model, làm model chậm, cho vector sai dimension và document cũ | Lexical vẫn hoạt động, degraded có metric, không dùng embedding sai. Là điều kiện để bật semantic, không chặn go-live |
| AC10 | Tải trang sau rồi thay offer, sửa query trong cursor, hoặc để cursor hết hạn | Không rò offer sai. Cursor sai query/filter trả 400, cursor quá 15 phút trả 410. Khi dữ liệu không đổi, không có item trùng hay bị sót giữa các trang |
| AC11 | Đổi link của 101, worker xử lý lặp và đảo thứ tự | Bài 301, 302 và trang liên quan cùng dùng bản mới, audit giữ link cũ |
| AC12 | Gỡ khẩn link và làm webhook lỗi | Job retry, cảnh báo, kịch bản chặn tạm có thể áp dụng và kiểm chứng |
| AC13 | Đổi slug hai lần, chuyển chủ đề, gỡ bài và lưu trữ bài | URL cũ redirect một bước, không vòng lặp. Chuyển category không tự đổi URL bài. Bài `UNPUBLISHED` trả 404, bài `ARCHIVED` trả 410 |
| AC14 | Giá hết hạn trong thời gian cache, API lỗi | Không hiện giá cũ như giá còn hiệu lực, không biến outage thành 404 |
| AC15 | Click khi analytics bị chặn, event bị gửi lại, click từ bài, bộ sưu tập và trang sản phẩm | CTA vẫn mở. Event trùng ID chỉ đếm một lần. Mỗi nơi ghi đúng dạng `placementKey`. Offer không thuộc placement bị từ chối |
| AC16 | CSV lặp, sai host link, upload giả MIME | Không nhân đôi, không chấp nhận đích ngoài allowlist hoặc file sai định dạng |
| AC17 | Không có API Shopee và dữ liệu attribution | Site vẫn chạy, click nội bộ riêng, không tạo đơn/thu nhập giả |
| AC18 | Worker chết sau nhận job, scheduler chạy hai instance | Lease phục hồi, không xuất bản hai lần, không ghi đè revision mới |
| AC19 | Gửi webhook giả, CSRF, truy cập sai quyền | Bị từ chối, không thay đổi dữ liệu, log không chứa secret |
| AC20 | Tắt DB, restore trên staging và rebuild index | Có bằng chứng phục hồi, trang và tìm kiếm đúng dữ liệu, ghi nhận RPO/RTO |
| AC21 | Mobile 360 px, keyboard, ảnh hoặc player lỗi | Không tràn ngang ngoài bảng có vùng cuộn, focus rõ, bài vẫn đọc và CTA dùng được |
| AC22 | Search benchmark và quan sát cache | Báo cáo lexical (điều kiện go-live) và hybrid (điều kiện bật semantic) trên cùng tập nhãn, kiểm hard filter, p95, chi phí và fallback |
| AC23 | P1 công cụ, tổng giá và kích thước | Không vượt ngân sách, không xác nhận tương thích khi thiếu số đo. Trạng thái tạm không index |
| AC24 | P1 nhập lại báo cáo đã chỉnh và refund | Không cộng hai lần, phân biệt chưa gắn nguồn, đã đối soát và đã thanh toán |

### 15.3 Phân tầng kiểm thử khi triển khai

- Unit cho parser, chuẩn hóa, ranh giới giá, RRF, eligibility, phân quyền, lịch, idempotency và mapping tiền.
- Integration dùng PostgreSQL thật với vector, trgm, unaccent, Flyway, kiểm tra query và transaction. Fake embedding deterministic cho CI, smoke riêng cho model đã pin. Không dùng H2 để kết luận hành vi pgvector.
- Contract giữa Next.js, Angular và API. Mock adapter Shopee bằng fixture đã bỏ PII. Mọi live test phải có quyền hợp lệ và độc lập với CI mặc định.
- E2E theo luồng U01–U05, kiểm HTML bằng HTTP và khi tắt JS, navigation client, 404/503, thiết bị nhỏ. Kiểm tra screenshot khi có giao diện thực. Không chạy test suite của module khác.
- Release P0 chỉ được đánh dấu đạt khi lập bằng chứng AC01–AC22 trên môi trường tương ứng (riêng AC09 và phần hybrid của AC22 là điều kiện bật semantic, không phải điều kiện go-live), không còn lỗi rò draft, sai đích link, sai tiền hoặc vượt điều kiện search. AC23–AC24 thuộc P1. File spec hiện tại không có kết quả chạy các test chức năng.

<a id="s16"></a>
## 16 · Lộ trình và quyết định còn mở

### 16.1 Các lát triển khai theo thứ tự phụ thuộc

| Gói | Đầu ra dùng được | Nghiệm thu chính |
|---|---|---|
| SL-01 · Nền tảng | Module độc lập, Compose dev, migration, cấu hình, readiness, admin session và role | AC02, AC19 |
| SL-02 · Catalog | Một sản phẩm nhiều variant/offer, khoảng giá biên tập, nhập link và media, kiểm tra quyền, dry-run | AC07–08, AC16–17 |
| SL-03 · Nội dung | Tạo bài có block, preview, duyệt, xuất bản, hẹn giờ, home và hub | AC01–05, AC18, AC21 |
| SL-04 · Discovery | Suggest, FTS/trigram có dấu và không dấu, exact model code, lọc theo giá và khoảng giá, synonym, bộ test. Embedding và RRF xây sau cờ, bật khi đạt cổng §8.4 | AC06–08, AC10, AC22 phần lexical. AC09 và AC22 phần hybrid dùng để bật semantic |
| SL-05 · Phát hành | SEO, sitemap, redirect, dependency tracking, outbox, purge và rollback | AC11–14, AC18 |
| SL-06 · Đo và vận hành | Click, dashboard, privacy, quan sát, benchmark, backup và diễn tập khôi phục | AC15, AC17, AC19–22 |
| SL-07 · Mở rộng | Công cụ, adapter sau xác minh, đối soát, đề xuất content, video | AC23–24 cùng bộ hồi quy P0 |

**Lát đầu tiên nên demo.** Đưa một sản phẩm hai biến thể vào catalog → thêm vào bài → duyệt → thấy bài trong HTML → tìm không dấu dưới 500k → click đúng link → tắt offer → kiểm tra cả bài và search. Sau khi luồng này chạy ổn mới tăng số chủ đề và quy mô nhập dữ liệu.

### 16.2 Điều kiện cần kiểm tra trước khi khóa cấu hình

| Vấn đề | Mặc định để phát triển | Cách quyết định |
|---|---|---|
| Domain, thương hiệu Smart Life và chính sách | Placeholder `smartlife.kira.id.vn`, staging riêng tư. Code dùng prefix `smart-life`; tên công khai chỉ khai báo ở một chỗ trong web để dễ đổi | **Chặn SEO và go-live.** “Smart Life” trùng tên app nhà thông minh phổ biến của Tuya, trong khi site có nhóm “Đồ gia dụng thông minh”. Hệ quả: rủi ro nhầm lẫn, rủi ro nhãn hiệu, và gần như không thể xếp hạng khi người ta tìm đúng tên thương hiệu. Subdomain `kira.id.vn` đang dùng chung với các tool cá nhân. Chủ dự án chốt tên và domain riêng trước SL-05, đồng thời kiểm tra quyền sử dụng tên, nhận diện, thông tin pháp lý và kênh tiếp nhận phản hồi |
| VPS và chi phí | Một stack, một Next.js, một API, không cần Workers/Kafka/Redis ở P0 | Đo CPU/RAM/IO, dung lượng, concurrency và chi phí media. Tách inference hoặc DB khi có số liệu |
| Kết nối Shopee | Manual, không có dữ liệu doanh thu giả | Xác minh quyền API, giới hạn truy cập, trường giá, Sub ID, quyền dùng media và attribution |
| Embedding | E5-small 384, exact search trước | Benchmark tiếng Việt, license, độ trễ, bộ nhớ và chất lượng so với BGE-M3, HNSW |
| Cache | Next.js quản lý HTML, CDN phục vụ tài nguyên tĩnh | Kiểm chứng bằng header và revision sau publish, khi stale và khi origin lỗi |
| Nội dung ra mắt | Hai hub có kiểm duyệt, ba nhóm còn lại mở dần | Nghiên cứu truy vấn thật, chất lượng bài, phản hồi người dùng và tính hợp lệ của nguồn |
| Công nghệ phiên bản | Java 21 đề xuất, PostgreSQL có pgvector, Next.js và Angular pin theo module | Xác minh hỗ trợ bảo mật, Node/JDK, extension, adapter và API revalidation khi bootstrap. Cân nhắc Java 25 cho khớp kira-memory, kira-affilate và MatchMind (repo đã pin Corretto cho cả 21 và 25) |
| Nguồn giá | Nhập tay: giá còn mới trong 24 giờ, khoảng giá biên tập còn hạn 30 ngày | Đo tỷ lệ kết quả khớp bằng khoảng giá. Nếu Shopee cấp quyền Open API (hiện bị lỗi 10035 theo `kira-affilate/docs/shopee-api.md`), chuyển sang adapter |
| Đồng ý đo lường | Chỉ event first-party không định danh, không GA4 (§12) | Xác minh pháp lý theo §13.7 trước go-live |

### 16.3 Tài liệu liên quan

Đường dẫn tương đối dưới đây tính từ `smart-life/docs/` sau khi đặt file vào repo. Đã đối chiếu tài liệu repo trên nhánh mặc định cho bản thiết kế này. Các URL bên ngoài là tài liệu triển khai cần đối chiếu theo phiên bản và quyền tài khoản lúc tích hợp.

- [Quy tắc monorepo](../../AGENTS.md) · [Tổng quan kỹ thuật](../../docs/project-reference.md) · [Ví dụ module MatchMind](../../MatchMind/README.md)
- [Kira Affiliate](../../kira-affilate/README.md) · [Hợp đồng nội bộ](../../kira-affilate/docs/api.md) · [Trạng thái kiểm chứng Shopee](../../kira-affilate/docs/shopee-api.md)
- [Next.js self-hosting](https://nextjs.org/docs/app/guides/self-hosting) · [ISR](https://nextjs.org/docs/app/guides/incremental-static-regeneration) · [Spring Boot](https://docs.spring.io/spring-boot/)
- [PostgreSQL FTS](https://www.postgresql.org/docs/current/textsearch.html) · [pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html) · [pgvector](https://github.com/pgvector/pgvector)
- [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) · [BGE-M3](https://huggingface.co/BAAI/bge-m3)
- [Google Search Essentials](https://developers.google.com/search/docs/essentials) · [Liên kết trả phí](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links) · [Chính sách spam](https://developers.google.com/search/docs/essentials/spam-policies) · [Web Vitals](https://web.dev/articles/vitals)
- [Tài liệu Cloudflare R2](https://developers.cloudflare.com/r2/) · [Cổng Shopee Affiliate Open API](https://affiliate.shopee.vn/open_api)
- [Kế hoạch triển khai](SMART_LIFE_PLAN.md)

### 16.4 Lịch sử thay đổi

| Bản | Thay đổi | Lý do |
|---|---|---|
| 1.1 | Thêm khoảng giá biên tập để lọc ngân sách (§5.1, §5.2, §7.2, §8.1, §9.1, AC07) | Giá nhập tay khó giữ mới trong 24 giờ, và Shopee Open API chưa cấp quyền |
| 1.1 | Index cả bản có dấu lẫn không dấu, khớp theo từng token (§7.3, §8.1–§8.3, AC06) | Bỏ dấu gộp các từ khác nghĩa như bàn/bán/bạn |
| 1.1 | Thẻ trên trang ISR không có số tiền, trang sản phẩm render dynamic (§3.1, §3.2, §10.1, AC01) | Mâu thuẫn giữa việc hiện giá trên thẻ và cache bài 24 giờ |
| 1.1 | `placement_key` có ba dạng (§5.1, §7.2, §9.1, §12, AC15) | Click ngoài bài viết trước đây không có placement hợp lệ |
| 1.1 | Tên và domain trở thành điều kiện chặn (§1.1, §16.2) | Trùng tên app Tuya Smart Life |
| 1.1 | Semantic không chặn go-live (§1.1, §1.3, §8.3, §8.4, §15.3, §16.1, AC09, AC22) | Catalog lúc ra mắt nhỏ, và cổng chất lượng cần bộ nhãn |
| 1.1 | Dời sang P1/P2: pending change, `price_snapshot`, màn Tổng quan/Báo cáo/Vận hành, gộp sản phẩm trùng, MFA. Bỏ quét virus. Thêm Cloudflare Access cho admin (§1.3, §2.1, §4.1, §7.2, §11.1, §13.1) | Dự án chỉ có một người vận hành |
| 1.1 | Phân trang tính lại mỗi trang, cursor không trạng thái (§8.3 F, AC10) | Bỏ cache snapshot |
| 1.1 | Chốt: “trên/từ”, ngưỡng index, hồ sơ tác giả, 404/410, nguồn suggest, đồng ý đo lường, `/lien-he` dùng email, lưu checklist duyệt (§2.1, §3.1, §4.3, §7.2, §8.3, §9.1, §10.3, §12, §13.7, AC05, AC13) | Các chỗ còn mơ hồ ở bản 1.0 |
| 1.1 | Ghi topology 4 VPS, ghi chú dùng lại Travel Checklist và cân nhắc Java 25 (§1.1, §3.3, §14.1, §16.2) | Theo số đo thực tế và code đã có trong repo |

---

**Quy tắc cập nhật spec.** Khi thay đổi ngữ nghĩa giá, link, quyền truy cập, cache hoặc search, cập nhật hợp đồng, ca nghiệm thu và lịch sử quyết định trong cùng lần sửa. Không coi giả định chi phí, quyền API hoặc số benchmark dự kiến là dữ kiện đã xác minh.
