# kira-2sspeed: mười tính năng mới, sổ tiến độ

TRẠNG THÁI: XONG

Đọc file này trước khi làm tiếp. Nhánh: `claude/eloquent-volta-vug9h9` (commit và push lên đây sau mỗi mục; không đụng `master`,
không mở pull request). Thiết kế và kế hoạch: cùng tên trong `specs/` và `plans/`.

## Chủ repo yêu cầu (nguyên văn, 2026-12-30)

> Tự lập plan làm hết đi

"Hết" là mười đề xuất: đua ngay, huy chương, đua loại trực tiếp, biểu cảm nhanh, mùa Tết, đua điểm drift, mưa Sài Gòn, dạo phố và
chụp ảnh, chạy xe ôm, đua đạo cụ. Kế hoạch đã được giao cho người làm tự quyết, không hỏi duyệt lại. Trả lời bằng tiếng Việt.

Yêu cầu thêm cùng ngày: "Lập thêm plan làm thêm tính năng trải nghiệm đặt xe công nghệ" (nguyên văn và các câu trả lời trong
`specs/2026-12-31-kira-2sspeed-goi-xe-design.md`). Chủ repo chọn làm sau năm món đầu (mục 1–6), gộp mục xe ôm.

## Đã xong

- Thiết kế, kế hoạch.
- Mục 1 (Đua ngay), 2 (huy chương, `src/sim/medals.ts`).
- Mục 3: `src/sim/modes.ts`, mỗi kiểu chơi là một lớp `Play` ở `src/play/` do `Game` gọi, trang chọn kiểu `src/ui/rules.ts`. Mục 4:
  `src/sim/knockout.ts`, `src/play/knock.ts`. Trong phòng có bạn thì chưa có (mục 12).
- Mục 5: `src/emotes.ts`, `src/view/bubbles.ts`, `src/ui/emotes.ts`, `src/sim/banter.ts`; tin nhắn `emote` ở máy chủ.
- Mục 6: `src/sim/season.ts`, `src/sim/pickups.ts` (dùng lại cho hộp quà đạo cụ), `src/view/{tet,flurry,goods}.ts`, `src/play/tet.ts`.

- Mục 7 (gọi xe): `src/road.ts` (phần chung của trận đua và chuyến xe), `src/ride.ts`, `src/sim/{places,fares,trip}.ts`,
  `src/net/rides.ts`, `src/view/{marker,walker}.ts`, `src/ui/{ride,board}.ts`; máy chủ `race/Dispatch.java`; `e2e/ride.mjs`.

- Mục 8: `src/sim/score.ts`, `src/play/drift.ts`; `Run.points` (chặn theo đường đi đã ghi), `Tops.drift/drifts`, `/api/top/drift`.

- Mục 9: `Car.wet`, `Bot(…, wet)`, `uRain` và `RAIN` trong `view/{air,materials,street}.ts`, `src/view/rain.ts`, `src/play/rain.ts`, `Sound.rain`;
  chọn trời ở bảng "Kiểu chơi" (`src/ui/rules.ts`).
- Mục 10: `stroll` trong `MODES`, `src/play/stroll.ts`, `src/sim/tour.ts`; `Road.pose/unpose/take`, `src/view/orbit.ts`, `src/ui/camera.ts`,
  `src/tint.ts`, `src/ui/picture.ts`.
- Mục 11: `src/sim/items.ts` (`Skirmish`, `roll`), `Car.spin/shove/drink/tank`, `Bot.spin/shove/drink/dazed`, `src/play/items.ts`,
  `src/view/missiles.ts`, `src/gear.ts`, ô món đồ `Hud.item`.
- Mục 12: `mode`, `rain` trong phòng; máy chủ làm trọng tài (`Room.cut`, `out`) và chuyển món đồ (`use`); ai bị loại thì xem xe dẫn đầu
  (`Game.watched`); `e2e/rooms.mjs knock|items`, `e2e/modes.mjs`.
- Mục 13: tài liệu, trang Cách chơi, chạy hết kiểm tra và các kịch bản trình duyệt, rà soát.

## Việc kế tiếp

- Không còn mục nào. Mở pull request, gộp vào master và deploy phải đợi người dùng cho phép.

## Quyết định đã tự chọn

- Mục 12: trong phòng chỉ có đua thường, loại trực tiếp, đạo cụ và mưa. Drift, dạo phố là chơi một mình.
