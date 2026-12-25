# kira-2sspeed: đường đua thật hơn và sáu map mới, sổ tiến độ

TRẠNG THÁI: XONG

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

Yêu cầu thêm cùng ngày (nguyên văn):

> Update thêm các map sau:
> - Đường thái văn lung quận 1 HCM
> - Đường trần duy hưng HN
> - Hồ tây HN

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

8. Task 6–8: ba map đường dài 10 `ute`, 11 `thu-duc`, 12 `tan-son-nhat` đã dựng bản đầy đủ (2,17 / 1,48 / 0,88 MB) và đã xem hết chiều dài
   trong game. Bố trí ở `art/routes.py`, công trình ở `art/places.py`, đá và vách mỏ ở `art/wild.py`, lan can cầu là dải `parapet` trong
   `art/cutouts.py`, nhà hai bờ kênh là `quays`. Phố 4 (Bến Bạch Đằng) dựng lại để cầu có lan can.

9. Task 10–12: ba map xin thêm 13 `thai-van-lung`, 14 `tran-duy-hung`, 15 `ho-tay` đã dựng bản đầy đủ (0,69 / 0,89 / 1,22 MB) và đã xem
   hết chiều dài trong game. Quán Nhật và đèn lồng: `art/japan.py`; công trình ở Hà Nội: `art/hanoi.py`. Cả 16 map có ảnh chọn map
   (`e2e/photos.mjs`). Phím mũi tên ở trang chọn map đi theo đúng thứ tự đang hiện (`SHOWN` trong `sim/maps.ts`). 536 test xanh.
10. README, `AGENTS.override.md`, `art/README.md`, trang Cài đặt: đã ghi 16 đường và nguồn bản đồ (OpenStreetMap, ODbL).

## Việc kế tiếp

Không còn việc nào. Task 9 đã làm, theo thứ tự:

- [x] Xem lại ba map cũ có nước (4 Bến Bạch Đằng, 5 Hồ Gươm, 8 Thanh Niên): shader mặt nước đã đổi cho mọi map.
- [x] Đo độ nặng 16 map: vạch xuất phát nhiều nhất 123 lệnh vẽ và 421 nghìn tam giác, trung vị cả trận nhiều nhất 83 lệnh và 283
  nghìn, phần code của game 0,2 ms mỗi khung. Để đạt mức: `src/view/pieces.ts` gộp hai chiều của đại lộ và cắt khúc dài hơn trên
  đường dài; Lê Lợi và Thái Văn Lung bớt xe máy đậu.
- [x] `npm run build`, `mvn -q -o verify -Djava.version=21`, `e2e/solo.mjs`, `phone.mjs`, `online.mjs`: đều đạt. Hai lỗi tìm ra khi rà
  soát đã sửa kèm test: vạch làn nhấp nháy chỗ đường rộng đúng 22 m; trận nhiều vòng trên map dài bị máy chủ cắt sau 10 phút.
- [x] Dựng lại đủ cả 16 phố: cổng xuất phát và nhiều công trình bị tối đen vì độ sáng chỉ đo ở góc khối; `props.openness` giờ đo trên cả
  mặt, cổng cao 9 m để không che tầm nhìn ở vạch xuất phát, các gian chùa Trấn Quốc có cửa, cột và cửa sổ tròn (`props.shrine`).
  Test `lets the light onto its arches and signs` trong `src/art/unpack.test.ts` giữ cho lỗi này không quay lại.
- [x] Chạy lại `npm test` (575 test), `npm run build`, `mvn verify` (49 test), `e2e/solo.mjs`, `phone.mjs`, `online.mjs` sau khi dựng lại
  phố: đều đạt. Đo lại các phố thay đổi nhiều: vẫn trong mức cho phép.
- [x] Ảnh trong README (`docs/images`) và 16 ảnh chọn map (`e2e/photos.mjs`) chụp lại trên phố mới. Đã tự rà soát cả nhánh:
  `src/` và máy chủ đọc lại hết; trong `art/` đọc lại `layout.py` và `street.py`, phần dựng hình còn lại kiểm bằng công cụ bắt lỗi và bằng
  mắt trong game. Dựng lại một phố hai lần giờ ra đúng cùng một file.

## Cần biết

- Lịch tự chạy lại sau khi reset token CHƯA đặt được: chế độ auto chặn lệnh tạo lịch, chủ repo phải duyệt. Việc ở đây đã xong nên
  không cần lịch nữa; chỉ cần nếu có việc dài khác.
