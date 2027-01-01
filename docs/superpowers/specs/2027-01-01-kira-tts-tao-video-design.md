# kira-tts: trang Tạo video

**Mục đích.** Chủ trang làm video dọc để bán hàng affiliate: chọn ảnh, clip thật của sản phẩm, viết lời thoại, chọn giọng, nhận một MP4
1080x1920 có giọng đọc và phụ đề. Làm video kiếm tiền được: giọng (Apache 2.0) và font (OFL) cho phép, ảnh là của chủ trang.

**Không làm.** Nhạc nền (thêm trong TikTok, khỏi lo bản quyền), khổ khác 9:16, AI vẽ cảnh, tự đăng bài, chỉnh từng cảnh.

**Các cách đã xem.**
1. Ghép bằng ffmpeg ngay trong server trên kira-24gb (chọn): chạy nền, không phải cập nhật máy nào bằng tay.
2. Ghép trong trình duyệt: không tốn máy chủ, nhưng phải mở trang suốt và mỗi trình duyệt ra một kiểu.
3. Thêm loại máy "ghép video" trên cả 3 VPS: nhanh hơn khi nhiều video, nhưng phải cài tay và chép file qua lại.

**Đường đi.**
- Một video là một dòng trong `jobs` có cột `video` (danh sách file, JSON). Máy đọc không biết gì về video và không phải cập nhật.
- Lời thoại cắt theo câu, mỗi câu một đoạn, nên biết chính xác giờ của từng câu. Trong câu, phụ đề chia theo số chữ.
- Ảnh được trang thu nhỏ thành JPEG. File gửi từng khúc dưới 1 MB, vì nginx chỉ nhận chừng đó.
- Đủ tiếng thì một luồng riêng ghép từng cảnh, rồi nối lại. Luồng đẩy lên Hugging Face như cũ không phải chờ.
- Thời lượng chia đều cho các file theo thứ tự; điểm đổi cảnh dời về đầu câu gần nhất.
- Ảnh phóng chậm. Ảnh hay clip không phải khổ dọc thì giữ nguyên, nền là chính nó làm mờ. Clip tắt tiếng, ngắn thì lặp lại.
- Clip HDR của iPhone được đổi về màu thường.

**Giới hạn.** 12 file, mỗi file 200 MB, 2.000 ký tự lời thoại.

**Khi lỗi.** File hỏng bị từ chối ngay lúc tạo, kèm số thứ tự. Ghép lỗi thì hiện Lỗi và nút Thử lại. Server tắt giữa chừng thì ghép lại từ đầu.
File gửi lên mà không dùng bị xoá sau một ngày; ảnh, clip của video bị xoá khỏi máy chủ khi video đã lên Hugging Face.
