# kira-2sspeed: giải đấu trong phòng, clip pha hay, giờ tan tầm

Người dùng đã duyệt ba đề xuất này ("Làm cả ba") và giao tự lập kế hoạch từ trước. Các lựa chọn dưới đây là của người làm.

## 1. Giải đấu trong phòng

- Chủ phòng chọn `Một trận`, `3 chặng`, `4 chặng`, `5 chặng` ở bảng Kiểu chơi. Mặc định một trận. Chơi với máy cũng có giải.
- Điểm mỗi chặng theo hạng: 10, 8, 6, 5, 4, 3, 2, 1. Bị loại ở loại trực tiếp vẫn có điểm theo hạng. Chưa về đích: 0.
- Bằng điểm: ai hơn ở chặng vừa xong thì đứng trên.
- Giữa hai chặng về phòng chờ, chủ phòng bấm một nút chạy chặng sau. Đường của chặng sau bốc thăm, chủ phòng vẫn đổi được đường và kiểu chơi.
- Đổi số chặng giữa giải là bỏ giải cũ. Phòng chỉ còn một người thì giải tan. Vào giữa giải thì bắt đầu từ 0 điểm.
- Hết chặng cuối: trang bục trao giải, ba người đầu đứng trên bục nhảy, thưởng xu theo hạng nhân số chặng.
- Máy chủ giữ điểm (phòng có người), máy người chơi giữ điểm khi đua với máy. Cùng một bảng điểm, có test so hai bên.

Phương án bỏ: máy chủ tự chạy chặng sau theo đồng hồ (người đang xem kết quả bị kéo đi); chỉ tính điểm ở máy người chơi (mỗi máy một kết quả khi có người rớt mạng).

## 2. Clip pha hay

- Trong trận, vị trí mọi xe được ghi 20 lần mỗi giây vào một vòng nhớ 10 giây. Pha đáng xem nhất (drift dài, vượt nhiều xe, bay, lách sát, về đích) được chép riêng. Bộ nhớ cố định, không cấp phát trong lúc đua.
- Trang kết quả có nút `Clip`. Bấm thì dựng lại đường, chiếu lại pha đó qua các góc máy quay điện ảnh, có một nhịp chậm ở đúng lúc hay nhất, khung dọc 9:16, chữ tên người chơi, đường, thành tích và `speed.kira.id.vn`. Vừa chiếu vừa quay bằng `MediaRecorder`, tiếng là nhạc và tiếng xe do trò chơi tự tạo.
- Xong thì xem lại, rồi gửi hoặc lưu. Clip không rời máy trước khi người chơi bấm. MP4 nếu trình duyệt quay được, không thì WebM.
- Máy quay luôn nằm trên lòng đường nên không chui vào nhà.
- Trình duyệt không quay được thì không có nút.

Phương án bỏ: quay thẳng màn hình lúc đua (tốn máy, khung ngang, có bảng điều khiển); giữ đường cũ trong bộ nhớ đồ họa sau trận (điện thoại yếu hết bộ nhớ).

## 3. Giờ tan tầm

- Kiểu chơi `rush`, một mình, đường khô, đi hết quãng thường lệ của map. Xe máy, xe con, taxi, xe tải nhỏ, xe buýt, ba gác chạy chậm theo làn. Đường hai chiều thì nửa trái là xe ngược chiều.
- Vượt hoặc gặp một xe mà hở chưa tới 1 m, nhanh hơn nó từ 8 m/s: được `3 × chênh tốc độ × chuỗi` điểm. Chuỗi tăng một bậc mỗi lần, tới ×5, giữ 3 giây. Điểm cộng luôn.
- Tông là hết lượt, điểm đã có vẫn giữ. Chạm tường chỉ mất chuỗi. Về tới đích thưởng 500 điểm.
- Dòng xe tính được từ số của map và giờ đua, nên ai cũng gặp đúng dòng xe đó và clip chiếu lại không cần ghi.
- Bảng tuần riêng cho mỗi map. Máy chủ nhận cả lượt chưa về đích, và từ chối điểm nhiều hơn mức quãng đường đã chạy cho phép.
- Không tính kỷ lục, huy chương, thách đấu. Có `Clip`.

## Ràng buộc

Theo `kira-2sspeed/AGENTS.override.md`: khung hình trước hình ảnh, danh sách chỉ thêm ở cuối, tệp giao kèo đổi cùng lúc, `sim` không đụng three.js. Dòng xe thêm tối đa 12 lần vẽ và 120.000 tam giác trong tầm nhìn.
