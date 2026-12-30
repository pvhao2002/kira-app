# kira-2sspeed: bốn đường mới (Hà Giang, Chứa Chan, UIT – KTX, đèo Prenn), sổ tiến độ

TRẠNG THÁI: ĐANG LÀM

Đọc file này trước khi làm tiếp. Nhánh: `claude/eloquent-volta-vug9h9` (commit và push lên đây sau mỗi phần; không đụng
`master`, không mở pull request). Mẫu để làm theo: sổ, thiết kế và kế hoạch `2026-12-25-kira-2sspeed-roads*`.

## Chủ repo yêu cầu (nguyên văn, 2026-12-30)

> Làm thêm cho tao các map sau:
>
> * Hà Giang → Yên Minh → Lô Lô Chải → Đồng Văn → Mèo Vạc → Du Gìa → Hà Giang
> * Trường THPT xuân lộc ở đồng nai -> núi chứa chan
> * Trường đại học UIT HCM -> KTX B -> KTX A
> * Đường leo dốc đèo Prenn

Bốn map nối vào cuối `MAPS`: số 16, 17, 18, 19. Vẫn theo yêu cầu cũ: phải thật chân thật. Trả lời bằng tiếng Việt.

## Đã xong

- Đo bốn tuyến đường thật; thiết kế `docs/superpowers/specs/2026-12-30-kira-2sspeed-more-roads-design.md`, kế hoạch
  `docs/superpowers/plans/2026-12-30-kira-2sspeed-more-roads.md`.
- Task 1: đường, độ cao, bề rộng của bốn map trong `sim/maps.ts`.
- Task 2: đồi núi, vách đá, sông (`art/hills.py`, `view/hills.ts`).
- Task 3–6: cảnh của cả bốn map (`art/mountains.py`, `hagiang.py`, `dongnai.py`, `dalat.py`, `places.py`), đã xem bằng mắt.
- Máy chủ: `Rooms.MAPS = 20`, đường một chiều 17, 18, 19, vòng dài 16; test đã sửa.

## Việc kế tiếp

1. Dựng bản đầy đủ (không `quick`) cho `ha-giang`, `chua-chan`, `uit`, `prenn`: bản đang lưu là bản nháp ánh sáng.
2. Chữ "16 đường" trong README, AGENTS.override, index.html, trang cài đặt, `art/README.md`.
3. Ảnh cột mốc (`e2e/photos.mjs`), ảnh README, đo độ nặng map 16–19.
4. Toàn bộ kiểm tra (UI, service, solo, phone, online), tự rà soát, ghi XONG, push, tắt lịch.

## Cần biết

- Lịch "Làm tiếp kira-2sspeed khi có lại token" gửi tin vào phiên này mỗi giờ. Xong việc thì tắt lịch.
