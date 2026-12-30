# kira-2sspeed: bốn đường mới (Hà Giang, Chứa Chan, UIT – KTX, đèo Prenn), sổ tiến độ

TRẠNG THÁI: XONG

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

- Bản đầy đủ của bốn đường, ảnh cột mốc, ảnh README, chữ trong tài liệu và trang cài đặt.
- Sửa trang chọn map: "UIT – KTX B – KTX A" hiện đủ ba nơi, ô "Ngẫu nhiên" không bị cắt trên điện thoại thấp.

| Map | Vạch xuất phát (lệnh vẽ / tam giác) | Giữa chặng | Dung lượng |
| --- | --- | --- | --- |
| 16 `ha-giang` | 121 / 274k | 81 / 141k | 1,42 MB |
| 17 `chua-chan` | 90 / 319k | 80 / 198k | 1,43 MB |
| 18 `uit` | 81 / 286k | 75 / 200k | 1,99 MB |
| 19 `prenn` | 90 / 275k | 83 / 196k | 1,57 MB |

Kiểm tra: UI 659 test và build, service 49 test, `solo.mjs`, `phone.mjs`, `online.mjs` đều qua. Chưa thử trên điện thoại thật.

## Việc kế tiếp

Không còn. Tự rà soát, chưa có người khác rà soát. Đưa vào `master` là việc của chủ repo.

## Cần biết

- Lịch "Làm tiếp kira-2sspeed khi có lại token" gửi tin vào phiên này mỗi giờ. Xong việc thì tắt lịch.
