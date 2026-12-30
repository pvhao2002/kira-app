# Kira 2S: nhập vai đi bộ trong các map

Yêu cầu của chủ game (30/12/2026): "phần có thể nhập vai nhân vật để điều khiển đi bộ thực hiện đi lại trong các địa điểm đó, tuy nhiên các địa
điểm (map) ở mode nhập vai đó cần phải improve về quang cảnh, con người, cảnh vật xung quanh, phải chân thật hết mức". Chủ game cho làm và merge
thẳng, nên các lựa chọn dưới đây là của người làm, không chờ duyệt.

## Người chơi thấy gì

Nút **Nhập vai** ở trang chính → chọn tay đua → chọn map → đứng trên vỉa hè của map đó, camera sau vai. Đi, chạy, nhảy, băng qua đường, ngắm phố,
chào người ta, nhảy một điệu, chụp ảnh. Không tính giờ, không có đích. Cả 21 map.

| Phím | Làm gì | Trên điện thoại |
|---|---|---|
| `↑ ↓ ← →` hoặc `W A S D` | Đi | Cần ở góc trái |
| `Shift` giữ | Chạy | Đẩy cần hết cỡ |
| `Space` | Nhảy lên | Nút |
| Kéo chuột | Nhìn quanh, cuộn để lại gần hay ra xa | Vuốt nửa phải |
| `E` | Nói chuyện với người đứng gần | Nút hiện ra khi có người |
| `1`–`4` | Vẫy tay, chống hông, nhảy, thôi | Hàng nút |
| `Esc` | Tạm dừng: tới chỗ khác, chụp ảnh, về | Nút |

## Phố khác lúc đua ở đâu

1. Đồ của cuộc đua biến mất: rào khán giả, ụ đỏ trắng, tấm tăng tốc, cổng xuất phát, người cổ vũ cầm bảng. Đường là đường thường.
2. Người là người 3D, có xương, không còn là ảnh phẳng: dựng từ chính những người trong `crowd.py` (sinh viên, dân văn phòng, bà bán hàng, bảo vệ,
   khách du lịch, tài xế công nghệ…), đi lại trên vỉa hè, tránh nhau và tránh đồ đạc, dừng lại đứng chơi, quay sang khi được chào.
3. Năm mẫu người chủ game gửi mà không có xương để lái xe thì đứng, ngồi trong phố: cô hát rong, cô ngồi quán, hai cô đứng, cô ở khu nước Suối Tiên.
4. Xe cộ chạy dưới lòng đường, nhường người băng qua.
5. Mặt tiền nét gấp đôi (ảnh 4096), chỉ tải ở mode này; gạch vỉa hè và nhựa đường có độ gồ ghề; đồ đạc đứng gần dùng bản nhiều chi tiết hơn.
6. Bóng đổ thật dưới chân mọi người đi lại.
7. Tiếng phố, tiếng bước chân.

## Cách làm

Đã cân nhắc:
- Thêm vào `Game` như một `Play`: `Game` xoay quanh xe, đích và thứ hạng, phải bỏ gần hết. Không chọn.
- Dựng map riêng cho đi bộ: 21 map làm lại từ đầu, không kịp và tốn dữ liệu. Không chọn.
- **Lớp `Walk` cạnh `Ride` và `Game`, cùng kế thừa `Road`, cùng file map, thêm một lớp chi tiết chỉ tải ở mode này.** Chọn.

Ràng buộc: khung hình đi trước cái đẹp (≤150 lượt vẽ và ≤450 nghìn tam giác ở mức Vừa); `src/sim` không biết three.js; không cấp phát bộ nhớ mỗi
khung hình; máy yếu dùng ảnh mặt tiền cũ và ít người hơn; mode đua không nặng thêm.

Không làm lần này: đi bộ nhiều người, vào trong nhà, mua bán.
