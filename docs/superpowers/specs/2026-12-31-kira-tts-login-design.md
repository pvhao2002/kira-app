# kira-tts: trang đăng nhập — thiết kế

Ngày: 2026-12-31 · Trạng thái: đã duyệt 2026-12-31. Bổ sung cho `2026-12-30-kira-tts-design.md`.

## Mục đích

Thay hộp thoại mật khẩu của nginx bằng một trang đăng nhập đẹp, cùng bộ với trang Tạo audio. Vẫn chỉ một chủ.

## Các cách đã cân nhắc

1. **Server tự đăng nhập, cookie có chữ ký (chọn).** Một chỗ giữ luật, không thêm dịch vụ, test được.
2. nginx `auth_request` hỏi server: vẫn phải viết đúng phần trên, thêm cấu hình nginx phải chép tay.
3. Cloudflare Access: không tự vẽ được trang, đăng nhập bằng mã gửi email.

## Quyết định

- Chỉ hỏi mật khẩu. `PAGE_PASSWORD` trong `server.env`, ít nhất 10 ký tự; thiếu thì server không chạy, chứ không mở cửa.
- Cookie `__Host-kira-tts`: HttpOnly, Secure, SameSite=Lax, 30 ngày. Lax vì Strict sẽ hỏi lại mật khẩu khi mở link từ app chat; các việc
  ghi đã có header riêng chặn trang khác. Khoá ký lấy từ mật khẩu, nên đổi mật khẩu là đăng xuất mọi máy.
- Sai 10 lần trong 15 phút thì mọi lần đăng nhập phải chờ. Đếm chung, không theo địa chỉ: địa chỉ khách do header báo, ai gọi thẳng vào máy
  chủ thì tự bịa được. Người đang đăng nhập không bị ảnh hưởng.
- Mặc định đóng: chưa đăng nhập chỉ thấy trang đăng nhập và file của nó. `/worker/` giữ nguyên, có khoá riêng.
- Hết phiên khi đang soạn: giữ chữ đang gõ, đăng nhập xong hiện lại.
- Giao diện: màu của `style.css`, dải sóng âm chuyển động, tôn trọng "giảm chuyển động". CSP không cho script/style nội tuyến.

## Không làm

Nhiều tài khoản, quên mật khẩu, 2 lớp, đổi mật khẩu trên trang.

## Đưa lên

`deploy.sh` đang kiểm tra bằng `/api/jobs` không mật khẩu; đổi sang hỏi thẳng SQLite trong container, chạy được với cả bản cũ khi phải quay lại.
Thứ tự: `PAGE_PASSWORD` vào `server.env` → merge → bỏ `auth_basic` ở nginx. Làm nginx trước thì trang mở toang.
