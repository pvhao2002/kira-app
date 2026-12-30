# kira-2sspeed: kéo người chơi, sổ tiến độ

TRẠNG THÁI: ĐANG LÀM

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

## Việc kế tiếp

- Mục 9: tài liệu (README, AGENTS.override, protocol, deployment), ảnh tài liệu, chạy lại mọi kiểm tra, đo độ nặng.
