# kira-2sspeed: đường đua thật hơn và sáu map mới, sổ tiến độ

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

## Việc kế tiếp

- Task 10–12: ba map chủ repo xin thêm, đã nối vào CUỐI `MAPS`: 13 `thai-van-lung` (Quận 1, nhóm Sài Gòn), 14 `tran-duy-hung` (Hà Nội), 15
  `ho-tay` (Hà Nội, một vòng quanh hồ, chạy một vòng). Đường, luật, test ở hai phía đã xong. CHƯA có file phố, nên `src/art/unpack.test.ts`
  còn 5 test đỏ và `src/view/roadmarks.test.ts` còn 1 (Trần Duy Hưng chưa có mũi tên rẽ). Mặt tiền quán Nhật, đèn lồng, sân khấu kịch:
  `art/japan.py`. Trung tâm hội nghị, vành đai 3, cầu vượt, Phủ Tây Hồ, chợ hoa, vòng quay, cầu Nhật Tân, nhà nổi, sen: `art/hanoi.py`.
  Bố trí Thái Văn Lung đã viết trong `art/routes.py`; còn phải viết `tran-duy-hung` và `ho-tay`, rồi `street.py <id>` cho từng map, xem từng
  đoạn trong game, sửa, dựng bản đầy đủ.
- Ảnh chọn map `src/art/maps/<id>.webp` cho cả sáu map mới.
- Rồi Task 9: chạy hết test, build, test máy chủ, e2e, đo độ nặng 16 map, README, `AGENTS.override.md`, `art/README.md`, ghi nguồn bản đồ
  (OpenStreetMap, ODbL) vào README và trang cài đặt, tự rà soát, ghi "TRẠNG THÁI: XONG".

## Cần biết

- Lịch tự chạy lại sau khi reset token CHƯA đặt được: chế độ auto chặn lệnh tạo lịch. Chủ repo phải duyệt.
