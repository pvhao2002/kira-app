# Nhập vai (đi bộ trong các map): kế hoạch

> Thực hiện tuần tự trong phiên này (`superpowers:executing-plans`), mỗi việc theo TDD. Sổ tiến độ: `2026-12-30-kira-2sspeed-guests-walk-progress.md`.

**Mục tiêu:** Người chơi chọn một nhân vật rồi đi bộ, chạy, nhảy, trò chuyện trên cả 21 đường, giữa người đi đường 3D và cảnh vật rõ nét ở tầm mắt.

**Kiến trúc:** `Afoot` (`src/afoot.ts`) đứng cạnh `Game` và `Ride`, đều kế thừa `Road`. Luật đi (`src/sim/foot.ts`) và người đi đường (`src/sim/passers.ts`) là toán thuần. Phần nặng (người 3D, mặt tiền tầng trệt nét gấp ba) là tệp riêng, chỉ tải trong mode này.

**Thiết kế:** `docs/superpowers/specs/2026-12-30-kira-2sspeed-nhap-vai-design.md`

## Ràng buộc chung

- Mức "Vừa": không quá 150 lệnh vẽ và 450 nghìn tam giác.
- `src/sim` không nhập three.js, không đụng DOM. Không cấp phát trong mỗi khung hình.
- Chỉ thêm vào cuối các danh sách đã lưu hay truyền đi. Phím nằm trong `src/input.ts`. DOM dùng `h()`.
- Đua không tải thêm gì và không nặng hơn.

## Các việc

1. **Người đi đường** (`art/walkers.py`, `art/gait.py`, `src/art/crowd3d` qua `loadPassers()`): 16 người, hai mức chi tiết, một ảnh 2048. Test: tệp có đủ 16 người, tên khớp `crowd.people`, trọng số khớp cộng đủ 255, clip dài nhất ngắn hơn 128 khung.
2. **Luật đi** `src/sim/foot.ts`: `class Foot { x, y, z, yaw, speed, up, act; place(s, d); step(dt, want: Want) }`. Đi 1,4 m/s, chạy 4,2 m/s, nhảy 0,45 m; nhà, tường, gốc cây, đồ đạc chặn lại và trượt dọc theo; bậc vỉa hè bước lên được; hai đầu đường mở có điểm dừng. Test cho từng ý.
3. **Người khác** `src/sim/passers.ts`: `class Passers(track, head, crowd, seed)`: chỗ đứng lấy từ `head.cards`, thêm người đi dọc vỉa hè; vị trí là hàm của thời gian; né người chơi; đứng lại nói chuyện khi được bắt chuyện. Test: không ai đi xuyên nhà, cùng hạt giống ra cùng người, tránh người chơi.
4. **Vẽ người** `src/view/passers.ts`: `InstancedMesh` theo người và mức, xương trong ảnh dữ liệu, bóng đổ. Test phần chọn mức và chọn khung hình.
5. **Nhân vật của người chơi**: `Motion.extend(pack)`, `Walker` có bước chân theo quãng đường. Test nhịp chân theo mét.
6. **Phố khi đi bộ**: `buildStreet(..., { afoot })` bỏ đồ đua (rào, đệm tăng tốc, cổng, cổ động viên), mặt tiền tầng trệt nét (`<map>.near.webp`), chất liệu gần mắt. Test danh sách bị bỏ và số lượng còn lại.
7. **Xe hiền** `Traffic(map, track, { calm: true })`: chậm, thưa, dừng cho người sang đường. Test: xe dừng trước người đứng giữa đường.
8. **Màn chơi** `src/afoot.ts`, `src/view/shoulder.ts` (máy quay sau vai), `src/input.ts` (mode `walk`), `src/ui/walk.ts` (chọn map, HUD, cần gạt), nút trên trang chủ, tiếng bước chân. Test phím, trang, cần gạt; `e2e/walk.mjs` cho máy tính và điện thoại.
9. **Kết**: độ nặng, 21 đường, README, `AGENTS.override.md`, ghi công, cả bộ test, `npm run build`, PR, merge, theo dõi deploy.

## Dễ sai nhất

- Đứng ở mép thế giới (đầu và cuối đường mở, cầu, bờ nước): không rơi, không đi xuyên.
- Đường gấp khúc nhiều tầng (đèo): `locate` phải giữ đúng nhánh đang đứng.
- Thả tab rồi quay lại: không nhảy cóc, không kẹt phím.
- Xe chạy tới khi người chơi đứng giữa đường: xe dừng, không đâm.
- Máy yếu: ít người hơn, không trống trơn.
