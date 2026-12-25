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

## Việc kế tiếp

- Task 3 của kế hoạch: mặt đường, vạch sơn, vỉa hè (shader `ground` trong `view/materials.ts`, `view/marks.ts`, `art/marks.py`).
- Rồi Task 4 (người), Task 5 (đồ đạc ven đường, `street.py` cho đường dài, dựng lại mười phố), Task 6–8 (ba map), Task 9 (kiểm tra).
- Khi thêm map thứ 11–13: nâng `Rooms.MAPS` lên 13, thêm test phòng chạy map một chiều, thêm nhóm "Đường dài" vào màn chọn map.

## Cần biết

- Lịch tự chạy lại sau khi reset token CHƯA đặt được: chế độ auto chặn lệnh tạo lịch. Chủ repo phải duyệt.
