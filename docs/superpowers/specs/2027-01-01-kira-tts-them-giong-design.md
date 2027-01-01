# kira-tts: thêm giọng từ đoạn ghi âm

Chủ đã chọn: tự thêm giọng bằng đoạn ghi âm ngắn, rồi dùng như giọng có sẵn. Không làm giọng CapCut hay người nổi tiếng.

## Dùng thế nào

- Cạnh ô Giọng có nút **Thêm giọng**: đặt tên, chọn file (audio hoặc video), đánh dấu là giọng của mình hoặc chủ giọng đã đồng ý.
- Giọng mới nằm trong nhóm "Giọng của tôi" ở đầu ô Giọng. Nghe thử phát lại đoạn ghi âm. Cùng chỗ đó xoá được giọng.

## Cách làm

- **Trang** giải mã file, bỏ khoảng lặng đầu, lấy 8 giây đầu có tiếng, gộp một kênh, gửi WAV (dưới 1 MB, vừa giới hạn nginx). Server
  không cần ffmpeg và không bao giờ nhận cả file.
- **Server** kiểm tra WAV một kênh, 3 đến 9 giây, không im lặng; giữ trong `data/voices/`, bảng `voices` trong `tts.db`. Bài dùng giọng
  riêng có cột `clip`. Không đẩy đoạn ghi âm lên Hugging Face.
- **Máy đọc** hỏi việc bằng `/worker/claim?clips=1`, lấy đoạn ghi âm ở `/worker/voices/{id}`, trích giọng một lần rồi nhớ lại.
  Máy đọc cũ không gửi `clips=1` nên không bao giờ nhận bài loại này. Image máy đọc thêm `speaker_encoder.onnx`.
- Không xoá được giọng khi còn bài đang đọc dở bằng giọng đó.

## Cách khác đã bỏ

- Gửi cả file lên server và dùng ffmpeg: phải thêm phần mềm đọc file lạ vào server, và nâng giới hạn nginx.
- Trích giọng một lần ở một máy rồi chia cho máy khác: nhất quán hơn một chút nhưng thêm một loại việc trong hàng đợi.
