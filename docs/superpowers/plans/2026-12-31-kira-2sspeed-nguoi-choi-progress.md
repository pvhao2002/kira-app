# kira-2sspeed: kéo người chơi, sổ tiến độ

TRẠNG THÁI: XONG

Đọc file này trước khi làm tiếp. Nhánh: `claude/eloquent-volta-vug9h9` (commit và push lên đây sau mỗi phần; không đụng
`master`, không mở pull request). Thiết kế và kế hoạch: cùng tên trong `specs/` và `plans/`.

## Chủ repo yêu cầu (nguyên văn, 2026-12-30)

> Làm thách đấu trước

> Sau đó làm hết tất cả tính năng đề xuất, cứ làm trước rồi improve sau

Các tính năng: thách đấu bằng link, ảnh xem trước cho link và ảnh khoe kết quả, đường của ngày và nhiệm vụ ngày, bảng xếp hạng
tuần, hướng dẫn trong trận đầu, bộ đếm ẩn danh. Không làm: map mới, tài khoản, nạp tiền, chat. Trả lời bằng tiếng Việt.

## Đã xong

- Thiết kế, kế hoạch.

## Đã xong

- Mục 1–3 (thách đấu bằng link, ảnh xem trước). `src/net/ghost.ts` thay cho `src/sim/ghost.ts` trong kế hoạch. Kiểm tra: `e2e/challenge.mjs`.

- Mục 4 (ảnh khoe, `src/ui/brag.ts`), 5 (`src/shop/daily.ts`, `src/ui/today.ts`), 6 (`src/ui/top.ts`), 7 (`src/ui/coach.ts`),
  8 (`count` trong `src/net/api.ts`). Kiểm tra: `e2e/daily.mjs`, chạy thêm với `PHONE=1`.

- Mục 9: tài liệu, ảnh, kiểm tra. 716 kiểm tra của trang, 75 của máy chủ, năm bộ trên trình duyệt (`challenge` và `daily` cả
  trên màn hình điện thoại), nginx thật đều qua. Độ nặng ở "Vừa": Nguyễn Huệ 93 lượt vẽ lúc xuất phát, 65 giữa đường; Làng
  Đại học 119 và 86.

## Việc kế tiếp

- Không còn. Chờ chủ repo quyết định mở pull request và gộp vào `master`.

## Chưa làm, chưa thử

- Chưa dựng thử ảnh Docker (máy này không có Docker chạy), chưa dán link vào Zalo, Messenger thật, chưa thử trên điện thoại thật.
- Bảng tuần vẫn gian lận được nếu cố tình, và tên trên bảng không có ai duyệt.
- Chưa có biểu cảm nhanh trong phòng.
