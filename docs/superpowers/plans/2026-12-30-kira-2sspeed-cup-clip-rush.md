# Giải đấu, clip pha hay, giờ tan tầm: kế hoạch

Thiết kế: `docs/superpowers/specs/2026-12-30-kira-2sspeed-cup-clip-rush-design.md`. Mỗi việc: viết test trước, thấy đỏ, làm cho xanh, chạy cả bộ, commit và push lên nhánh `claude/eloquent-volta-vug9h9`.

## A. Giải đấu

1. `race/Cup.java` + `CupTest`: `Cup(legs)`, `add(rows)`, `points(slot)`, `leg`, `legs`, `over`, `table`. Điểm 10 8 6 5 4 3 2 1.
2. `Room`, `Messages`, `Rooms`, `RaceSocket`: `cup` trong `create`/`choose`/`room`; `leg` trong `room`; `points` ở ghế; `cup` trong `result`. Test trong `RoomTest`.
3. `src/sim/cup.ts` + test: cùng luật cho trận với máy; so bảng điểm với tệp Java.
4. `net/online.ts`, `party.ts`, `main.ts`, `ui/rules.ts`, `ui/room.ts`, `ui/result.ts`, `ui/podium.ts`, bục trong `view/garage.ts`.
5. e2e `cup.mjs`: hai trình duyệt, một giải ngắn; và một giải với máy.

## B. Clip

1. `src/clip/tape.ts` + test: vòng nhớ, chép pha, đọc lại theo thời gian.
2. `src/clip/moments.ts` + test: chấm điểm pha.
3. `src/clip/shots.ts` + test: góc máy, nhịp chậm, máy quay luôn trong lòng đường.
4. `src/clip/film.ts` (`Road` chiếu lại) và `src/clip/camera.ts` (`MediaRecorder`, chọn định dạng), `sound.ts` cho tiếng ra bản ghi.
5. Nút ở trang kết quả, trang quay, trang xem lại. e2e `clip.mjs` đọc lại tệp quay được.

## C. Giờ tan tầm

1. `src/sim/traffic.ts` + test: dòng xe theo giờ, không chồng nhau, luôn có chỗ lách.
2. `src/sim/rush.ts` + test: lách sát, chuỗi, tông.
3. `art/traffic.py` → `src/art/vehicles/traffic.bin`; `src/view/traffic.ts` vẽ theo lô.
4. `src/play/rush.ts`, `MODES`, HUD.
5. Máy chủ: `Run.clean` cho lượt dở, `Tops.rushes`, `/api/top/rush`; `net/api.ts`, `ui/top.ts`.
6. e2e trong `modes.mjs`.

## D. Kết

Trợ giúp, README, AGENTS.override.md, `docs/protocol.md`, ảnh; đo độ nặng; chạy hết e2e; rà soát; đóng sổ, tắt lịch.

## Chú ý khi rà soát

- Người rời phòng hoặc rớt mạng giữa giải; chủ phòng đổi; người mới vào giữa giải.
- Phòng gọi vào trận trong lúc đang quay clip.
- Trận ngắn hơn 10 giây ghi hình; đang nhảy trang lúc quay; tab bị ẩn.
- Hai xe trong dòng chồng lên nhau ở khúc đường hẹp; xe hiện ra ngay trước mũi xe.
- Lượt chạy cũ trong bảng tuần đã lưu từ trước khi có bảng mới.
