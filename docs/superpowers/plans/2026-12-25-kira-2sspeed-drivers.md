# Màn chọn tay đua và khung tay đua: kế hoạch

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alex hoặc Elena được chọn trước trận, thật sự đổi cách xe chạy, và có mặt ở góc màn hình khi đua.

**Architecture:** `shop/drivers.ts` giữ hai tay đua và đổi `Look` thành `CarSpec`; `ui/drivers.ts` là màn chọn; `ui/driver.ts` là khung
trong trận, do `Hud` giữ và `Game` gọi mỗi khung hình.

**Tech Stack:** TypeScript strict, DOM qua `h()`, CSS container query, vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-25-kira-2sspeed-drivers-design.md`

## Global Constraints

- Không sửa `src/sim/car.ts`, `src/net/*`, thứ tự `KINDS` và `ITEMS`.
- `Hud.update` và mọi thứ chạy mỗi khung hình không cấp phát, chỉ chạm DOM khi có gì đổi.
- Mọi chữ hiện ra là tiếng Việt và đi qua text node.
- Không commit khi chủ dự án chưa đồng ý.

## Review Focus

- Người chơi đang ngồi trong phòng online mở màn chọn: quay lại phải về phòng, không mất ghế.
- Chủ phòng bắt đầu trong lúc khách còn ở màn chọn: trận vẫn mở được.
- Tạm dừng giữa lúc radio đang nói; về đích trong lúc đang drift: khung phải tắt.
- Điện thoại nhỏ 640 × 360: khung không đè lên nút lái, nút về đường, tốc độ.
- `look.who` lạ từ bản lưu bị sửa tay: vẫn ra Alex, không lỗi.

### Task 1: Hai tay đua và chỉ số có tác dụng

**Files:** Create `src/shop/drivers.ts`, `src/shop/drivers.test.ts`; Modify `src/shop/catalog.ts` (tên trong `ITEMS.who`), `src/game.ts` (`spec`).

**Interfaces:** Produces `DRIVERS: readonly Driver[]`, `STATS`, `driverOf(look): Driver`, `specOf(look): CarSpec`, `type Cue = 'drift' | 'pad' | 'top'`.

- [ ] Test: mỗi mục của `ITEMS.who` có đúng một tay đua cùng tên; `specOf` của Elena có `vMax` và `nitro` lớn hơn Alex, của Alex có `handling` và `drift` lớn hơn; mọi hệ số nằm trong 0,9 đến 1,12; `CARS` không bị sửa; `who` lạ ra Alex.
- [ ] Test: trên mười phố, mỗi phố tám lần xuất phát, thời gian trung bình của hai người lệch nhau dưới 1 %, và không ai thắng cả mười.
- [ ] Chạy, thấy đỏ vì chưa có file; viết `drivers.ts`; chạy, thấy xanh.
- [ ] `game.ts` tạo xe bằng `specOf(entrant.look)`.

### Task 2: Màn chọn

**Files:** Create `src/ui/drivers.ts`, `src/ui/drivers.test.ts`, `src/art/drivers/{alex,elena}{,.face}.webp`; Modify `src/ui/menu.ts`, `src/ui/room.ts` (nút chân dung), `src/ui/shop.ts` (tên tab), `src/main.ts`, `src/styles.css`.

**Interfaces:** Consumes `DRIVERS`, `STATS`. Produces `driverPage(app, next, back): Screen`, `portrait(who): HTMLElement`.

- [ ] Test: thẻ đang chọn theo hồ sơ; bấm thẻ Elena thì lưu, báo phòng online và đổi `aria-checked`; phím mũi tên đổi người; nút chính và F5 đi tiếp; quay lại gọi `back`.
- [ ] Đỏ, viết, xanh.

### Task 3: Khung trong trận

**Files:** Create `src/ui/driver.ts`, `src/ui/driver.test.ts`; Modify `src/ui/hud.ts`, `src/game.ts`, `src/styles.css`.

**Interfaces:** Produces `class DriverFrame { el; update(dt, car, pad); rest() }`.

- [ ] Test: drift quá 0,35 giây thì sáng và nói, vẩy nhẹ thì không; đệm tăng tốc sáng ngay; chạm tốc độ tối đa chỉ báo một lần cho tới khi chậm lại; hai câu cách nhau ít nhất 3,5 giây; câu tự tắt; `rest()` tắt hết; không có gì đổi thì không chạm DOM.
- [ ] Đỏ, viết, xanh.

### Task 4: Kiểm tra

- [ ] `npm test`, `npm run build`; cập nhật và chạy `e2e/solo.mjs`, `phone.mjs`, `online.mjs`; xem ảnh ở 1280 × 720, 844 × 390, 640 × 360.
- [ ] README, `AGENTS.override.md`, ảnh tài liệu.
