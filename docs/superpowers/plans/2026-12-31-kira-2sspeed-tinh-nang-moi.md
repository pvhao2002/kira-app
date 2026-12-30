# kira-2sspeed: mười tính năng mới, kế hoạch

**Spec:** `docs/superpowers/specs/2026-12-31-kira-2sspeed-tinh-nang-moi-design.md`. Sổ tiến độ: cùng tên, đuôi `-progress.md`.
Đường dẫn dưới đây tính từ `kira-2sspeed/kira-2sspeed-ui/src`, trừ khi ghi khác. Mỗi mục: viết kiểm tra trước, nhìn nó hỏng, viết mã,
chạy `npm test` và `npx tsc --noEmit`, xem trên trình duyệt, `detect-changes`, commit, push, ghi sổ.

## Ràng buộc

Như `kira-2sspeed/AGENTS.override.md`: không cấp phát mỗi khung hình, ≤150 lượt vẽ/≤450k tam giác lúc xuất phát ở "Vừa", danh sách
chỉ thêm ở cuối, chữ tiếng Việt, `h()` chứ không `innerHTML`, WASD để trống, không tải gì về.

## Mục

- [x] 1. **Đua ngay.** `party.ts` `drawShort(random, not)`; `App.quick()`; nút trong `homePage`; tải trước đường đó ở trang chính.
      Kiểm tra: bốc thăm chỉ ra đường không phải `long`; trang chính có nút, Enter bấm nó.
- [x] 2. **Huy chương.** `sim/medals.ts`: `MEDALS`, `goalsOf(map): number[4]`, `medalOf(map, ms): 0..4`, `earned(map, before, after)`.
      Kiểm tra: mốc giảm dần, người lái thử đạt kim cương ở mọi đường. `award` trả thêm `medal`, `bonus`.
- [x] 3. **Khung kiểu chơi.** `sim/modes.ts`, `mode` trong `RaceSetup`, chọn kiểu ở `mapPage`, kết quả theo kiểu.
- [x] 4. **Loại trực tiếp.** `sim/knockout.ts` `Knockout.update(order) → Racer | null`; `Racer.out`; bảng trên HUD.
- [x] 5. **Biểu cảm.** `emotes.ts` (hình, chữ), `view/bubbles.ts`, `ui/emotes.ts`; `emote` trong `online.ts`, `Messages.java`, `Room`.
- [ ] 6. **Tết.** `sim/season.ts` `tetOn(day)`, `sim/pickups.ts`, `view/tet.ts`; cài đặt; xu.
- [ ] 7. **Gọi xe** (spec riêng: `specs/2026-12-31-kira-2sspeed-goi-xe-design.md`), thay cho "chạy xe ôm":
  - [ ] 7a. `sim/places.ts` (điểm có tên của 21 map), `sim/fares.ts` (`distance`, `price`, `Trip` với các bước, vòng dừng, thưởng).
        Kiểm tra: mọi điểm nằm trên đường, mỗi map có ít nhất hai cặp điểm 300 m–3 km, giá tăng theo quãng đường.
  - [ ] 7b. Tài xế với khách máy: `ride.ts` (màn chơi), thẻ cuốc, vòng sáng (`view/marker.ts`), khách đứng đợi, người ngồi sau.
  - [ ] 7c. Khách với tài xế máy: trang đặt xe, tìm xe, đứng đợi, đội nón, ngồi sau nhìn quanh, trả xu, chấm sao.
  - [ ] 7d. Máy chủ `ride/Dispatch.java`, tin `ride-*` ở `RaceSocket`, `Messages`, `docs/protocol.md`; `net/online.ts`. Kiểm tra:
        người rảnh lâu nhất được trước, từ chối thì sang người kế, hết 15 giây, một bên rời đi, thứ tự các bước.
  - [ ] 7e. Người thật với người thật, `e2e/ride.mjs` hai trình duyệt.
- [ ] 8. **Điểm drift.** `sim/score.ts`; máy chủ: `points` trong `Run`, bảng riêng trong `Tops`, `/api/top/drift`.
- [ ] 9. **Mưa.** `Car.wet`, `Bot` nhận `wet`; `uRain` trong `air.ts`, `view/rain.ts`, tiếng mưa.
- [ ] 10. **Dạo phố, chụp ảnh.** `view/orbit.ts`, `ui/camera.ts`; nút trong `openPause`.
- [ ] 11. **Đạo cụ.** `sim/items.ts`, `Car.spin`, `Bot.spin`, `view/items.ts`, ô món đồ trên HUD.
- [ ] 12. **Trong phòng.** `mode`, `rain` trong `create/choose/room/load`; `out`, `use` ở cả hai phía và `docs/protocol.md`.
- [ ] 13. **Kết.** Trang hướng dẫn, `AGENTS.override.md`, `README`, `e2e/modes.mjs`, đo độ nặng, chạy hết kiểm tra, rà soát thay đổi.

## Dễ sai

- Đường một chiều không quay đầu được: mốc loại, khách, hộp quà đều phải nằm phía trước, không quá vạch đích.
- Tạm dừng giữa trận: đồng hồ của ca xe ôm, món đồ và biểu cảm phải dừng theo.
- Hồ sơ cũ trong trình duyệt không có trường mới: `loadProfile` phải tự điền.
- Trang cũ nối vào máy chủ mới và ngược lại: trường mới đều có giá trị mặc định.
- Bấm Space hai lần liền chỉ dùng một món.
