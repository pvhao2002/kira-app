# Kira 2S Speed: tối ưu logic, kịch bản, trải nghiệm

Yêu cầu: "Làm xong merge lên master rồi sau đó optimize logic, kịch bản, trải nghiệm người dùng".

## Đo được gì trước khi sửa

Đi lại game như người chơi mới, và cho ba kiểu người chơi (giỏi, vừa, mới) đua 5 đường với từng mức máy.

| Vấn đề | Số đo |
|---|---|
| Trang gõ tên vỡ vì 11 tên xếp một hàng | nút và ô tên nằm ngoài màn hình, điện thoại gần như không thấy gì |
| Trận đua một màu: đầu cả trận hoặc chót cả trận | bảy máy về đích cách nhau 1 đến 2 giây; người mới hạng 8 ở mức Dễ trên 4 trong 5 đường |
| Đua một mình | có xe trong vòng 30 m chỉ 0 đến 30 % thời gian ở phần lớn trận |
| Đua lại phải xem nhảy 5 giây | 6,5 giây từ lúc bấm tới vạch |
| Bỏ qua màn nhảy chỉ được bằng chuột | game chơi bằng bàn phím |
| Đua ngay xong thì đường ra là phòng chờ chưa từng vào | thiếu lối sang đường khác |
| Radio chỉ khen drift, đệm, tốc độ | không biết trận đang ra sao |

## Đã làm

1. Trang tên: từng tay đua một, nút trước và kế (`namePage`). `e2e/phone.mjs` giờ kiểm tra cả trang nằm trong màn hình.
2. Máy vừa sức: `sim/form.ts` (`fieldOf`, `nextForm`), `profile.form`, `settings.rivals`; bám đuổi trong `Bot.step`. Sau khi sửa: có xe trong
   vòng 40 m suốt 73 đến 91 % trận, hạng trung bình 2,3 đến 3,0 cho cả ba kiểu người, trận đầu của người mới về hạng 2 hoặc 3.
3. Kịch bản: `sim/story.ts` theo dõi thứ hạng, 11 tay đua mỗi người thêm 9 câu cho 6 tình huống (dẫn đầu, vượt, bị vượt, đoạn cuối, thắng, về sau).
4. Khoảng cách với xe trước hoặc xe thứ hai, tính bằng giây (`gapOf`, `Hud.gap`).
5. Đua lại vào thẳng vạch (`again`), Enter bỏ qua màn nhảy, **Đường khác**, Đua ngay ra trang chính, phòng sẵn sàng sau 1,3 giây.
6. Mẹo chơi lúc tải (`ui/tips.ts`). Nút đi tiếp ở trang kết quả luôn nằm trong màn hình.

## Quyết định

- Màn nhảy 5 giây giữ nguyên khi ra một đường mới vì chủ game đã yêu cầu; chỉ bỏ khi đua lại cùng đường.
- `form` chỉ đổi sau trận đua thường với máy ở mức Vừa sức. Đấu bạn bè, thách đấu và các kiểu chơi khác không đụng tới.
- Trong giải đấu, sức của từng máy giữ nguyên qua các chặng (`Cup.seed`).

## Kiểm tra tìm ra thêm

- Bốn mức máy làm hàng chọn ở trang map xuống dòng trên điện thoại nhỏ (640 x 360, 667 x 375) và thẻ đường che nút chọn thành phố. Đã gom về
  một dòng; `e2e/phone.mjs` bắt được lỗi này.
- Giữ phím Enter khi chọn đường không còn bỏ qua luôn màn nhảy.
