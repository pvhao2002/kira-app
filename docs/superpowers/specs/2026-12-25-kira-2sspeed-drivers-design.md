# kira-2sspeed: màn chọn tay đua và khung tay đua trong trận

Ngày 2026-12-25. Yêu cầu của chủ dự án, kèm một ảnh đôi 1408 × 704: nửa trái là nam, nửa phải là nữ. Sau đó chủ dự án gửi thêm
một ảnh vẽ nữ tay đua mặc đồ đen, đỏ, trắng: từ đó chân dung và hình 3D của Elena theo ảnh này, Alex giữ nửa trái ảnh đôi.

## Mục tiêu

- Trước khi đua, người chơi chọn **Alex** (cân bằng, chuyên drift) hoặc **Elena** (tốc độ cao, chuyên N2O) trong một gara tối ánh neon.
- Ba thanh chỉ số Tốc độ tối đa, Bám drift, N2O (tên gọi sẵn có trong game của nitro) tác động thật lên xe của người chơi.
- Trong trận, chân dung người đã chọn nằm trong khung kính nhỏ ở góc trái dưới, có lời gọi radio và viền neon nhịp nhẹ khi
  drift, ăn đệm tăng tốc hoặc chạm tốc độ tối đa.
- Luật chơi và vật lý hiện có giữ nguyên.

Ngoài phạm vi: thêm tay đua thứ ba, lồng tiếng, chỉ số cho xe máy lái, thay đổi giao thức online.

## Cách làm đã chọn

| Cách | Được | Mất |
|---|---|---|
| **Dùng lại lựa chọn Nam/Nữ (`look.who`): 0 là Alex, 1 là Elena** (chọn) | Hình 3D, chân dung và chỉ số luôn là một người; đi sẵn trong hồ sơ lưu và giao thức | Tên trong shop đổi theo |
| Thêm một mục "tay đua" riêng | Tách khỏi ngoại hình | Có thể ra "Elena" với hình 3D nam; phải đổi giao thức và bản lưu |

## Quyết định

- **Lối đi:** menu → **chọn tay đua** → phòng chờ → chọn phố → nhảy → đua. Lần chọn trước được chọn sẵn, bấm Enter là đi tiếp.
  Bạn vào bằng link cũng qua màn này. Trong phòng chờ có nút chân dung để đổi. "Đua lại" không hỏi lại.
- **Ảnh:** mỗi người hai file trong `src/art/drivers/`: ảnh lớn cho thẻ chọn, ảnh mặt nhỏ cho khung trong trận và nút ở phòng chờ.
  Cắt sẵn từ hai ảnh nguồn thay vì cắt bằng CSS, vì hai người giờ đến từ hai ảnh khác nhau và khung nhỏ không phải tải ảnh lớn.
  CSS vẫn lo `object-fit: cover`. Trong repo không có `racer_male.png` hay `racer_female.png`. Phần cắt không lấy dấu Gemini ở góc ảnh.
- **Chỉ số:** thang 0 đến 100, 75 là đúng thông số gốc của xe. Hệ số tính thẳng từ con số hiện trên thanh, nên thanh dài hơn
  luôn là khỏe hơn. Chênh lệch chỉ vài phần trăm và hai người chạy ngang nhau trên mười phố.
- **Vật lý:** `sim/car.ts` không đổi một dòng. Tay đua chỉ nhân vào `CarSpec` lúc tạo xe. Xe máy lái không nhận chỉ số.
- **Chữ trong game là tiếng Việt**, như mọi màn khác.
- **Khung trong trận:** ở góc trái dưới; vô lăng lùi sang phải. Trên điện thoại khung nằm trên cụm nút lái, không che nút.
- **Nhẹ:** chỉ động `transform` và `opacity`; trang chỉ bị chạm khi trạng thái đổi. Kính mờ (`backdrop-filter`) chỉ bật trên máy có chuột.
- **Radio:** hai câu cách nhau ít nhất 3,5 giây, cùng một chuyện thì 9 giây mới nói lại.

## Luật của module thay đổi theo yêu cầu này

`AGENTS.override.md`: lối đi qua game, ảnh ngoài duy nhất được dùng trong game, và hai chỗ có giao diện neon.
