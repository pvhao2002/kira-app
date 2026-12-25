# kira-2sspeed: đường đua thật hơn và ba map mới, sổ tiến độ

TRẠNG THÁI: ĐANG LÀM

Đọc file này trước khi làm tiếp. Nhánh: `claude/eloquent-volta-vug9h9` (commit và push lên đây sau mỗi phần; không đụng
`master`, không mở pull request).

## Chủ repo yêu cầu (nguyên văn, 2026-12-25)

> Làm xong các phần bên trên thì improve lại đồ họa đường đua, nhân vật xung quanh đường đua cho chân thật hơn nha. Ngoài
> ra tao muốn có thêm các map sau:
>
> * Map 1: Xuất phát từ trường đại học UTE đi xuống suối tiên rồi vòng qua làng đại học rồi đi qua hồ đá rồi quay lại về UTE.
> * Map 2: Xuất phát từ Thủ đức đi lên phố đi bộ Nguyễn Huệ
> * Map 3: Xuất phát từ sân bay tân sơn nhất qua Quận 7.
>
> 3 map này phải thật chân thật, nếu đang làm mà chuẩn bị hết token thì phải làm sao cho next reset hiểu được và tự động
> thực hiện khi được reset token

Không dừng lại để hỏi. Trả lời bằng tiếng Việt.

## Đã xong

1. Alex, Elena, màn chọn tay đua, khung chân dung trong trận: commit `f3b10ec`, đã push.
2. Thiết kế `docs/superpowers/specs/2026-12-25-kira-2sspeed-roads-design.md` (ba tuyến thật: hướng, góc cua, bên trái và bên phải
   có gì) và kế hoạch `docs/superpowers/plans/2026-12-25-kira-2sspeed-roads.md` (9 việc).

3. Task 1: đường có hai đầu trong `src/sim` (`MapDef.open`, `Track.start/span`, `sample`, `metres`, `progressAt`). Mười map cũ
   giữ nguyên từng số.
4. Task 2: đường một chiều trong trận và trong phòng: `lapsOn`, `courseText`, `homeward`, HUD "Còn 4,8 km", bản đồ nhỏ có vạch
   xuất phát và đích, `Rooms.laps`. Luật nằm ở cả hai phía: map 11, 12 chạy một lần; map 10 bốc thăm trúng thì chạy một vòng.

5. Task 3: mặt đường, vạch sơn, vỉa hè. Ảnh do `art/surface.py` và `art/roadmarks.py` vẽ; `src/view/roadmarks.ts` xếp vạch qua
   đường, mũi tên, nắp cống, miếng vá, vết phanh, bóng người, bồn cây; shader `ground` và `roadmarks` trong `view/materials.ts`.
   Kiểu vạch của từng đoạn: `MapDef.lines` (`two`, `one`, `bare`). Gạch vỉa hè của từng phố: `head.paving`, sẽ ghi vào khi dựng
   lại phố ở Task 5 (đá: Nguyễn Huệ, Đồng Khởi, Bạch Đằng, Hồ Gươm, Tràng Tiền; terrazzo: Bến Thành, Bùi Viện, ba map mới;
   gạch: Phố cổ, Thanh Niên, Phan Đình Phùng). Độ nặng tăng 4 lệnh vẽ, khoảng 8.000 tam giác.

6. Task 4: người hai bên đường. 20 kiểu người (`art/folk.py`: cách dựng; `art/crowd.py`: ai mặc gì, chụp ảnh), 42 dáng, mỗi dáng chụp từ
   ba phía vào `streets/crowd.webp` và `crowd.relief.webp`. Trong game: `src/view/crowd.ts`. Hàng `cards` của mỗi phố có 7 số:
   `[ai (hoặc -1 là rào), x, y, z, hướng, cỡ (rào: dài mấy mét), s]`. Chỉ thêm người vào CUỐI danh sách `PEOPLE`. Chụp lại tất cả mất
   khoảng 13 phút: `python crowd.py`.

7. Task 5: đồ đạc ven đường và dựng lại cả mười phố. `art/layout.py` xếp mọi thứ dọc đường (nhà, phố nhánh ở ngã tư, xe đậu, đèn giao
   thông, trạm xe buýt, cờ, cổng xuất phát và đích, metro, cầu), `art/roadside.py` là hình các món đó, `art/street.py` chụp ảnh, nướng
   ánh sáng và ghi file. Phía game: `src/view/land.ts` (đất và nước hai bên, đường nhánh), `src/view/pavement.ts` (cao độ vỉa hè),
   `src/view/street.ts`. Kiểu vạch mới `fast`: đường cao tốc và cầu lớn, không có vạch qua đường nên cũng không có đèn và phố nhánh.

## Việc kế tiếp

- Task 6–8: ba map mới. Đã có: định nghĩa ba con đường (xem dưới), công trình trong `art/places.py`, bố trí trong `art/routes.py` (hai bên
  đường, metro, cổng, tòa nhà). Còn: ghép `routes.ROUTES` vào cuối `plans.PLANS` (đúng thứ tự `ute`, `thu-duc`, `tan-son-nhat`), thêm ba
  map vào CUỐI `MAPS` (`src/sim/maps.ts`, nhóm mới `city: 'long'`, "Đường dài"), xuất lại `tracks.json`, chạy `street.py <id>`, xem từng
  đoạn trong game, nâng `Rooms.MAPS` lên 13 kèm test phòng chạy map một chiều, `docs/protocol.md` ghi map 0–12, ảnh chọn map
  `src/art/maps/<id>.webp`.
- Test nào chạy qua mọi map thì phải nới cho đường dài và đường hai đầu (độ dài, số giây một vòng, số nhà).
- Rồi Task 9: chạy hết test, build, test máy chủ, e2e, đo độ nặng 13 map, README, `AGENTS.override.md`, `art/README.md`, ghi nguồn bản đồ
  (OpenStreetMap, ODbL) vào README và trang cài đặt, tự rà soát, ghi "TRẠNG THÁI: XONG".

## Cần biết

- Lịch tự chạy lại sau khi reset token CHƯA đặt được: chế độ auto chặn lệnh tạo lịch. Chủ repo phải duyệt.
