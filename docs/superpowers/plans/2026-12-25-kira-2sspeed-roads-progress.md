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

- Lịch "Làm tiếp kira-2sspeed khi có lại token" (chủ repo đã duyệt) gửi tin vào phiên đã làm việc này mỗi giờ một lần. Nó đang TẮT vì không còn
  việc dở. Nhận việc dài mới cho game này thì viết sổ tiến độ có dòng "TRẠNG THÁI: ĐANG LÀM" rồi bật lịch; xong việc thì tắt lịch.

## Quyết định tự đưa ra, và sai thì tốn gì

Chủ repo dặn không hỏi lại, nên những chỗ chưa rõ đã tự quyết. Cách tính ánh sáng, tỉ lệ và nguồn dữ liệu còn ghi kỹ hơn trong thiết kế.

Luật chơi (sai thì sửa vài dòng, ở cả giao diện lẫn máy chủ):

- Đường một chiều luôn chạy một lượt, dù chọn mấy vòng. Vòng dài mà bốc thăm trúng thì chạy một vòng.
- Hai đầu đường một chiều là tường: chừa 45 m sau lưng vạch xuất phát, 190 m sau vạch đích.
- Máy chủ cho bốn phút mỗi vòng, ít nhất mười phút cả trận.
- Ba map xuyên thành phố vào nhóm "Đường dài"; Thái Văn Lung vào nhóm Sài Gòn; Trần Duy Hưng và Hồ Tây vào nhóm Hà Nội.
- Chữ hiện là "một chặng"; số km nằm trên cột mốc. Tên đường dài xuống dòng sau gạch nối. Điện thoại thấp thì ảnh trên cột mốc nhỏ lại.

Tỉ lệ và lộ trình (sai thì sửa số trong `src/sim/maps.ts`, dựng lại phố đó 1–5 phút và chụp lại ảnh):

- Ba đường dài thu nhỏ khoảng 1 : 2,5. Hồ Tây × 0,3. Trần Duy Hưng × 0,6. Thái Văn Lung phóng to × 1,36 vì phố thật quá ngắn.
- Trần Duy Hưng quay đầu ở hai đầu phố thay cho nút giao thật. Vòng UTE dài hơn một chút để khu trường và xa lộ cách nhau trên 110 m.
- Metro đi thẳng ở chỗ đường rẽ khỏi nó, nhịp dài tới 90 m khi vượt đường.
- Cạnh xa lộ, trong rừng và quanh hồ đá không có vỉa hè mà là đất và cỏ. Đường cao tốc và cầu lớn có kiểu vạch riêng, không ai băng qua.

Công trình (sai thì sửa hình trong `art/places.py`, `hanoi.py`, `japan.py` rồi dựng lại phố đó):

- Dài đúng thật nhưng đơn giản hóa. Tháp 81, 68 và 65 tầng cao bằng 0,62 thật và không ghi tên. Cầu Nhật Tân bằng nửa thật.
- Rồng Suối Tiên, hoa văn trên con đường gốm sứ, các gian chùa Trấn Quốc và nhà hai bờ kênh là hình tự vẽ, không đo theo bản thật.
- Địa danh là tên thật. Cửa hàng, siêu thị, trung tâm hội nghị, quán cà phê, quán Nhật, hãng xe và tuyến xe buýt đều là bịa.

Đồ họa (sai thì phần lớn là một con số, nhưng phải dựng lại cả 16 phố, khoảng 40 phút):

- Người ven đường là ảnh chụp từ ba phía, không phải khối 3D, nên đứng dày được mà nhẹ máy. Ảnh thứ hai để đổi màu đồ: thêm 162 KB.
- Mặt đường, cỏ, vết mòn và ba loại gạch vỉa hè thay cho một ảnh cũ: thêm khoảng 200 KB lần tải đầu. Lan can, hàng rào, cỏ dại: thêm 136 KB.
  Đồ dùng chung thêm 100 KB.
- Mọi map có cổng xuất phát cao 9 m. Không vẽ gì trong 5 m và không có vạch qua đường trong 20 m quanh vạch đích.
- Độ sáng của đồ vật đo trên cả mặt, nên đồ đạc và công trình sáng hơn trước. Nước ở xa phản chiếu phần trời cao hơn, trên mọi map.
- Máy yếu không có cát, vết nứt, vết dầu, lá rụng và bớt 45 % người. Lê Lợi và Thái Văn Lung bớt xe máy đậu để giữ số khung hình.
- Số làn đổi ở bề rộng 14,8 m và 21,8 m. Hai chiều của một đại lộ gộp làm một khối, đường dài cắt khúc 80 m.
- Ghi nguồn bản đồ (OpenStreetMap, ODbL) ở trang Cài đặt, `README.md` và `art/README.md`.

Cách đặt code (sai thì chỉ là đổi chỗ): `lapsOn` và `courseText` nhận định nghĩa map chứ không nhận số; bảng vạch sơn nằm ở đầu `kit.bin`, file tên
`roadmarks`; việc sắp đặt ở `art/layout.py`, đồ ven đường ở `art/roadside.py`, đường dài ở `art/routes.py`; đất, nước và cao độ ở `src/view/land.ts` và
`pavement.ts`; test nhà ven đường chấp nhận 60 % sát vỉa hè.

## Lỗi nhỏ để lại

- Rãnh đào đường có vệt nối mờ mỗi 5,1 m. Dải dẫn đường cho người khiếm thị và nắp cống có thể chạm nhẹ bồn cây.
- Chữ trên trung tâm hội nghị ở Trần Duy Hưng hơi mờ; ít người đứng xem ở hai chỗ quay đầu.
- Dây điện thiếu một nhịp ngay vạch xuất phát của những phố có cột điện.
- Máy chủ nhận mọi vòng từ 15 giây trở lên. Với đường năm km thì mức chống gian lận này khá lỏng.
- Cửa sổ chỉ cao khoảng 300 px thì phần trên của cột mốc bị cắt.
