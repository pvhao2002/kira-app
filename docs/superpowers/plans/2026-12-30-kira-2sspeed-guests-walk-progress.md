# Sổ tiến độ: nhân vật từ file GLB, rồi mode nhập vai đi bộ

TRẠNG THÁI: ĐANG LÀM

Nhánh `claude/eloquent-volta-vug9h9`. Ngày 30/12/2026 người dùng cho phép merge vào master (merge là deploy) hai lần: sau phần A và sau phần B.

Việc kế tiếp: B5 (PR thứ hai, merge lần cuối được phép, theo dõi deploy), rồi tắt lịch.

## A. Thay nhân vật bằng các mẫu người dùng đưa (`kira-2sspeed/glb`, Git LFS, mọi mẫu CC BY 4.0)

`art/guests.py` đọc một mẫu GLB, làm nhẹ, nướng ảnh, gắn vào 20 khớp của `art/dancers.py`, ghi `src/art/people/<who>.*`.
Chạy: `cd kira-2sspeed/art && KIRA_ART_TOOLS=… python guests.py <who> [--again] [--quick]`.

| Việc | Trạng thái |
|---|---|
| A1 Alex (`nam`) = Young Boy của Sunny; Elena (`nu`) = Girl Cartoon Cyber của OSCAR CREATIVO | xong; hình dán nhân vật hoạt hình trên giáp đã xóa |
| A2 Khoa = Boy của sherry_arian | xong |
| A3 Akari = samurai_girl (bỏ kiếm) | xong; 36, 38, character_people_girl_001, 35 pantai, girl on a chair là người đứng/ngồi trong mode đi bộ (B), không có xương nên không làm tay đua |
| A4 Người ngồi trên xe theo từng người, 4 người x 6 xe | xong |
| A5 `ITEMS.who`, `DRIVERS`, chân dung, máy tự lái, ghi công tác giả (README, `art/README.md`, trang cài đặt), test, độ nặng, e2e | xong; e2e đạt hết; nặng nhất lúc xuất phát 89 lệnh vẽ, 325 nghìn tam giác |
| A6 PR, merge, theo dõi deploy | xong: PR 79, đã deploy |

Không dùng được: girl on a chair (mặt và áo rách khi làm nhẹ), 36 yu i nem (lớp trong lòi ra như vết rách), japan-women (mẫu bị cắt ngang đùi, không có cẳng chân), red-sexy-girl (một khối liền đang ngồi chống tay), beautiful_girl_sitting (dính liền ghế). Không đưa vào: 15__dancer (tạo dáng gợi dục). Đồ bơi bình thường thì đưa vào như mọi mẫu khác, người dùng đã nói rõ.

## B. Mode nhập vai: đi bộ trong các map

Người dùng: "phần có thể nhập vai nhân vật để điều khiển đi bộ thực hiện đi lại trong các địa điểm đó, tuy nhiên các địa điểm (map) ở mode nhập vai đó cần phải improve về quang cảnh, con người, cảnh vật xung quanh, phải chân thật hết mức".

| Việc | Trạng thái |
|---|---|
| B1 Thiết kế và kế hoạch (dựa trên mode Dạo phố và chụp ảnh đang có) | xong |
| B2 Đi, chạy, va chạm, máy quay sau lưng; phím, cần gạt trên điện thoại | xong (`src/afoot.ts`, `sim/foot.ts`, `sim/solid.ts`, `ui/walk.ts`, `ui/walkhud.ts`) |
| B3 Cảnh vật, con người gần tầm mắt chân thật hơn, chỉ tải trong mode này | 16 người đi đường 3D (`walkers.py`), ba mẫu của người dùng đứng trong phố (`still.py`: 38 singing, 35 pantai, character_people_girl_001), tầng trệt nét gấp ba (`near.py`), cỏ, vách đá, nền đất. Vẽ xong các phố thì xong: đủ 21 tệp `src/art/streets/*.near.webp` |
| B4 Test, độ nặng, e2e, tài liệu | `e2e/walk.mjs` đạt; còn chạy lại toàn bộ test, build, mọi e2e |
| B5 PR, merge, theo dõi deploy | chưa |
