# Danh mục ngân hàng, tên thẻ và nhóm thẻ cùng ngân hàng

**Module** `kira-credit-card` · **Trạng thái** Đặc tả để triển khai

Người dùng chọn ngân hàng bằng autocomplete, đặt tên riêng cho từng thẻ và mở một chồng thẻ để xem những thẻ cùng ngân hàng. Ứng dụng phục vụ danh mục và logo đã seed từ cùng domain. Mọi thao tác với thẻ vẫn thuộc phạm vi tài khoản Cloudflare Access đang đăng nhập.

## 1. Form thêm và sửa thẻ

Thứ tự trường là **Ngân hàng → Tên thẻ → 4 số cuối → Ngày sao kê → Ngày thanh toán**.

- **Ngân hàng** bắt buộc. Mỗi gợi ý có logo, tên thường gọi và tên pháp lý. Tìm cục bộ theo mã, BIN hoặc một phần tên, bỏ qua hoa thường, dấu tiếng Việt và phân biệt đ/d. Ưu tiên kết quả khớp chính xác mã hoặc BIN. Nếu nhiều ngân hàng trùng BIN, hiển thị từng lựa chọn.
- Hỗ trợ chạm trên mobile và phím lên/xuống, Enter, Escape. Combobox có nhãn và thông báo lựa chọn đang được focus cho trình đọc màn hình.
- Khi chọn gợi ý, lưu mã ngân hàng. Khi sửa nội dung ô sau khi chọn, xóa mã cũ. Nếu không có kết quả hoặc tải danh mục lỗi, người dùng vẫn có thể xác nhận tên nhập tay.
- **Tên thẻ** là tên do người dùng đặt, ví dụ “Visa Platinum”. Trường này tùy chọn, đề xuất tối đa 80 ký tự sau khi trim. Chuỗi rỗng được lưu thành null. Khi sửa thẻ, điền sẵn ngân hàng và tên hiện tại.
- Thẻ có tên riêng hiển thị tên đó ở dòng chính, bên dưới là ngân hàng và bốn số cuối. Ví dụ **Visa Platinum** và **Vietcombank · •••• 1234**. Nếu thiếu tên riêng, dùng tên ngân hàng ở dòng chính và chỉ hiện bốn số cuối ở dòng phụ.

## 2. Danh mục và logo

Script seed lấy danh sách từ `GET https://api.vietqr.io/v3/banks`. Dùng `code` làm khóa vì nhiều tổ chức có thể dùng chung BIN. Giữ BIN dưới dạng chuỗi. Ưu tiên `logos.circle.png`, kế đến `logos.rectangle.png`. Chỉ tải từ URL do API trả về trên CDN VietQR. [Tài liệu API Banks](https://www.vietqr.io/api-bank)

- Lần triển khai đầu kèm snapshot danh mục, seed D1 và các logo đã tải. Worker phục vụ ảnh qua Static Assets. D1 chỉ lưu đường dẫn ảnh nội bộ. Logo thiếu hoặc lỗi hiển thị chữ cái đầu tên ngân hàng.
- Khi cần cập nhật, chạy lại script. Upsert theo mã, giữ logo tốt gần nhất nếu tải ảnh mới lỗi. Nếu API lỗi hoặc trả danh sách rỗng bất thường thì giữ snapshot hiện hành. Mã biến mất khỏi nguồn được ngừng gợi ý cho thẻ mới, nhưng vẫn tra được cho thẻ đã lưu.
- Dùng đường dẫn ảnh có phiên bản hoặc hash nội dung để ảnh mới hiện sau khi cập nhật. Chỉ phát hành đường dẫn khi đã có file tương ứng. Việc mở danh sách, tìm kiếm và sửa thẻ không phát sinh request tới VietQR.

## 3. Dữ liệu và API

Thêm migration D1 sau `0002_card_ownership.sql`.

| Dữ liệu | Nội dung |
| --- | --- |
| `banks` | `code` khóa chính, `bin`, `short_name`, `name`, `logo_path` nullable, `active` |
| `cards.bank_code` | Khóa ngoại nullable tới `banks.code`. Null cho ngân hàng nhập tay hoặc thẻ cũ chưa xác định |
| `cards.card_name` | Tên riêng nullable. Tiếp tục dùng trường `bank` hiện có làm tên hiển thị dự phòng |

- `GET /api/banks` trả danh mục cho người dùng đã đăng nhập. Mỗi mục gồm `code`, `bin`, `shortName`, `name`, `logoPath`, `active`. UI dùng chung một lần tải thành công trong phiên để tra logo và lọc gợi ý tại máy.
- API đọc thẻ bổ sung `bankCode` và `cardName`. API tạo/sửa nhận hai trường này. Với mã hợp lệ, Worker lấy tên ngân hàng từ danh mục. Với mã nhập sai, trả 400. Với ngân hàng nhập tay, dùng quy tắc kiểm tra `bank` hiện tại. Cho phép thẻ cũ giữ mã đã ngừng hoạt động khi sửa trường khác.
- Client cũ có thể gửi payload thiếu hai trường mới. Khi cập nhật, giữ tên thẻ đã lưu nếu thiếu `cardName`. Giữ mã nếu tên ngân hàng không đổi. Nếu client cũ đổi ngân hàng, chỉ gắn mã mới khi khớp duy nhất, nếu không thì xóa liên kết cũ. Client mới gửi null để chủ động xóa tên riêng hoặc dùng tên ngân hàng nhập tay.
- Sau seed, backfill thẻ cũ bằng mã hoặc tên khớp chính xác sau chuẩn hóa và có đúng một kết quả. Không suy đoán qua tìm kiếm gần đúng. Giữ ID thẻ, chủ sở hữu và lịch sử thanh toán. Chạy lại backfill không ghi đè lựa chọn đã xác nhận của người dùng.

## 4. Chồng thẻ trên màn hình chính

- Một thẻ của một ngân hàng hiển thị như thẻ đơn. Từ hai thẻ cùng ngân hàng trở lên, hiển thị một chồng mặc định thu gọn. Khóa nhóm là `bankCode`. Với thẻ thiếu mã, chỉ xếp vào nhóm khi tên chuẩn hóa xác định duy nhất ngân hàng. Trường hợp mơ hồ hiển thị riêng.
- Đầu chồng là nút có logo, tên ngân hàng, tổng số thẻ, số thẻ quá hạn nếu có và dấu mở rộng. Ví dụ **Vietcombank · 3 thẻ · 1 quá hạn**. Một thẻ có nhiều kỳ quá hạn chỉ được đếm một lần, dùng cùng quy tắc với tổng quan đầu màn hình.
- Bấm đầu chồng để mở ngay tại chỗ, bấm lại để thu. Các nhóm mở độc lập. Dùng `aria-expanded` và hỗ trợ bàn phím. Khi mở, mỗi dòng có tên thẻ, bốn số cuối, trạng thái, hạn và thao tác riêng. Sửa hoặc đánh dấu đã trả tác động theo ID thẻ vừa bấm và giữ trạng thái mở sau khi tải lại.
- Duyệt danh sách theo thứ tự ưu tiên API hiện có. Vị trí nhóm lấy theo thẻ đầu tiên thuộc nhóm, các thẻ con giữ thứ tự API. Nhờ đó nhóm có thẻ quá hạn được đưa lên trước. Khi thêm, đổi ngân hàng hoặc xóa thẻ, tính lại nhóm. Nhóm còn một thẻ tự chuyển thành dòng đơn.
- Tổng đầu màn hình luôn đếm **số thẻ thực tế của tài khoản**. Việc mở hoặc thu nhóm không làm thay đổi tổng này.

## 5. Tiêu chí nghiệm thu

| Tình huống | Kết quả cần đạt |
| --- | --- |
| Seed cùng snapshot hai lần, sau đó thử cập nhật khi VietQR lỗi | Không trùng mã, danh mục và logo đã dùng vẫn khả dụng |
| Mở app, gõ tên không dấu, mã hoặc BIN, chọn gợi ý trên điện thoại | Hiện đúng ngân hàng và logo, trường kế tiếp là tên thẻ, không gọi VietQR từ trình duyệt |
| Nhập tay, bỏ trống tên thẻ hoặc logo lỗi | Lưu được thẻ hợp lệ, danh sách vẫn nhận diện được ngân hàng và bốn số cuối |
| Migration trên dữ liệu có sẵn, bao gồm tên viết tay mơ hồ | Bảo toàn chủ thẻ và các kỳ đã trả, chỉ gắn mã khi khớp duy nhất |
| Ba thẻ cùng ngân hàng và một thẻ khác, trong đó có một thẻ quá hạn | Tổng là 4 thẻ, hiện một chồng 3 thẻ và một dòng đơn. Thấy số quá hạn ngay khi chồng đang đóng |
| Mở chồng, đánh dấu trả một thẻ, sau đó thu và mở lại | Đúng ID và kỳ được cập nhật, số quá hạn phản ánh dữ liệu mới, các thẻ còn lại giữ đúng trạng thái |
| Đổi ngân hàng hoặc xóa bớt thẻ cho đến khi nhóm còn một thẻ | Thẻ chuyển đúng nhóm hoặc trở thành dòng đơn, tổng đếm đúng sau khi tải lại |
| Hai tài khoản có thẻ tại cùng ngân hàng | Mỗi tài khoản chỉ thấy, đếm và thao tác trên thẻ của mình |
