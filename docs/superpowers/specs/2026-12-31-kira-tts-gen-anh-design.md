# kira-tts: tab Tạo ảnh, vẽ trên 3 VPS — thiết kế

Ngày: 2026-12-31 · Trạng thái: đã duyệt 2026-12-31. Bổ sung cho `2026-12-30-kira-tts-design.md`. Mục nào ghi *(tự chọn)* là do người viết.

## Mục đích

Chủ gõ mô tả, 3 VPS chia nhau vẽ, ảnh vào kho Hugging Face riêng tư. Ưu tiên đẹp, chậm cũng được. Chỉ để nghiên cứu, không buôn bán.

## Các cách đã cân nhắc

1. **Thêm tab trong kira-tts (chọn).** Dùng chung đăng nhập, khoá máy, kho Hugging Face, một luồng đẩy.
2. Module riêng: phải làm lại đăng nhập, hàng đợi, deploy, tên miền; và hai app cùng đẩy vào một kho thì Hugging Face từ chối.
3. ComfyUI: có giao diện sẵn, nhưng không tự chia việc cho 3 máy.

## Model và engine

- Qwen-Image-2.1-Turbo, 8 bước, CFG 1, đúng lịch sigma đi kèm model. Giấy phép Qwen Research: chỉ nghiên cứu, đánh giá.
- `stable-diffusion.cpp` ghim commit, build trên từng máy. Model nằm sẵn trong image, có kiểm tra SHA-256.
- Bản `q8` (đẹp hơn, 7 GB) là mặc định; `q4` (4 GB) cho máy ít RAM là Kira VPS *(tự chọn)*.

## Luật chia việc

- Một ảnh là một việc, một máy vẽ một ảnh một lúc. Xin 3 ảnh thì được 3 seed khác nhau.
- Ảnh gửi trước vẽ trước. Máy chậm nhường khi số ảnh chờ không nhiều hơn số máy nhanh hơn đang rảnh; nếu không, một ảnh lẻ có thể rơi vào
  máy 1 nhân *(tự chọn)*. Tốc độ là thời gian vẽ ảnh gần nhất.
- Báo còn sống mỗi 30 giây, kèm số bước. Quá 10 phút không báo thì ảnh về lại hàng đợi. Mất mạng lâu hơn mà chưa ai nhận thì máy cũ được
  giữ việc, vì vẽ lại tốn cả tiếng.
- Máy hỏi việc nghĩa là không còn vẽ gì: việc cũ của nó về hàng đợi ngay, tính là một lần mất kết nối.
- Lỗi 3 lần hoặc mất kết nối 5 lần thì ảnh thành Lỗi, có nút Thử lại. Xoá khi đang vẽ thì máy dừng ngay.

## Trang

`pictures.html`: ô mô tả (tối đa 2.000 ký tự), khổ vuông/ngang/dọc, 1–4 ảnh, danh sách có ảnh nhỏ, bước đang vẽ và thời gian còn lại; Xem, Tải,
Vẽ lại (seed mới), Xoá. Ảnh nhỏ do server giữ, nên CSP của nginx không phải đổi.

## Đưa lên

- `deploy.sh` đưa trang và server lên. Máy vẽ cài tay trên cả 3 máy: build rất lâu, và khởi động lại là mất ảnh đang vẽ.
- Độ ưu tiên CPU thấp hơn cả TTS. Kira VPS cài cuối, chỉ giữ nếu kira-bank không chậm đi.

## Không làm

Sửa ảnh có sẵn, ảnh mẫu, phóng to, chọn model, nhiều người dùng.
