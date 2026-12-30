# kira-2sspeed: map Làng Đại học TP. HCM, sổ tiến độ

TRẠNG THÁI: XONG

Đọc file này trước khi làm tiếp. Nhánh: `claude/eloquent-volta-vug9h9` (commit và push lên đây sau mỗi phần; không đụng
`master`, không mở pull request). Mẫu để làm theo: thiết kế và kế hoạch `2026-12-30-kira-2sspeed-more-roads*`.

## Chủ repo yêu cầu (nguyên văn, 2026-12-30)

> Làm thêm map:
>
> * Làng đại học HCM (Càng chi tiết càng tốt, đi quanh các điểm nổi bật khu sinh viên đó, cảnh vật, con người bên đường,
>   các cửa hàng rong...)

Map nối vào cuối `MAPS`: số 20, `lang-dai-hoc`. Trả lời bằng tiếng Việt.

## Đã xong

- Đo vòng thật (khoảng 11 km) trong dữ liệu bản đồ: Võ Trường Toản, Isaac Newton, Marie Curie, William Shakespeare, Nguyễn Du,
  Mạc Đĩnh Chi, Phùng Khắc Khoan, Tôn Thất Tùng, Hải Thượng Lãn Ông, Lê Quý Đôn, Nguyễn Du, Thánh Gióng, Tạ Quang Bửu,
  Quảng trường Sáng Tạo.

- Thiết kế `docs/superpowers/specs/2026-12-31-kira-2sspeed-lang-dai-hoc-design.md`, kế hoạch cùng tên trong `plans/`.
- Đường trong `sim/maps.ts` (5,3 km, một vòng), test qua.

- Máy chủ: `Rooms.MAPS = 21`, `LONG` có 20.
- Tám người mới (`art/crowd.py`), xe đẩy và hàng rong (`art/vendors.py`), trường, cổng, sân bóng và bản thiết kế (`art/langdaihoc.py`).
- Chủ repo báo giữa chừng: drift quá mạnh, một phát là quẹo tung. Đã sửa trong `sim/car.ts` (commit riêng `fix(kira-2sspeed)`).

