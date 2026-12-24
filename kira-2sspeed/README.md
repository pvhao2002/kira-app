# Kira 2S Speed

Game đua xe 3D chạy ngay trên trình duyệt: drift, N2O, 5 phố Sài Gòn và 5 phố Hà Nội, xe tay ga và xe hơi, đua với máy
hoặc với bạn bè. Gõ tên, chọn Nam hay Nữ là chơi, không cần đăng ký.

![Xuất phát ở phố Nguyễn Huệ](docs/images/xuat-phat.jpg)

| Phòng chờ | Chọn phố | Nhảy trong lúc tải | Shopping |
|---|---|---|---|
| ![Phòng chờ](docs/images/phong-cho.jpg) | ![Chọn phố](docs/images/chon-pho.jpg) | ![Nhảy](docs/images/nhay.jpg) | ![Shopping](docs/images/shopping.jpg) |

| Bùi Viện ban đêm | Hồ Gươm | Phan Đình Phùng mùa lá rụng |
|---|---|---|
| ![Bùi Viện](docs/images/bui-vien.jpg) | ![Hồ Gươm](docs/images/ho-guom.jpg) | ![Phan Đình Phùng](docs/images/phan-dinh-phung.jpg) |

## Đường đua

- **Sài Gòn:** Nguyễn Huệ, Đồng Khởi, Lê Lợi (chợ Bến Thành), Bùi Viện, Bến Bạch Đằng
- **Hà Nội:** Hồ Gươm, Phố cổ, Tràng Tiền, đường Thanh Niên, Phan Đình Phùng

Đường được nối thành vòng để đua nên không khớp bản đồ thật; tên cửa hàng đều là bịa.

## Xe

Xe do game tự thiết kế: tay ga Sen 110, Lốc 155, Hạ Long 160; sedan Thăng Long, limousine Cửu Long, siêu xe mui trần Bão 12.
Xe chỉ hơn kém nhau vài phần trăm, lái giỏi vẫn thắng.

## Vào trận

1. Ở menu chọn **Đua** (hoặc **Shopping** để mua xe, sơn, áo mũ).
2. Vào phòng chờ. Một mình thì máy ngồi 7 chỗ; bấm **Mời bạn** để gửi link phòng, có người vào là máy nhường chỗ.
3. Mọi người sẵn sàng thì chủ phòng chọn phố, hoặc để **Ngẫu nhiên**, rồi **Bắt đầu**.
4. Cả phòng nhảy với nhau khoảng 5 giây trong lúc đường đua tải, xong là ra vạch xuất phát.

## Cách chơi

| Phím | Tác dụng |
|---|---|
| `↑` `↓` `←` `→` | Ga, phanh, lái |
| `Shift` + `←` / `→` | Drift, làm đầy bình N2O (giữ tối đa 2 bình) |
| `Ctrl` (hoặc phím cách) | Xả N2O |
| `↑` ngay sau cú drift | Phun nhỏ |
| `↑` đúng lúc đèn xanh | Xuất phát nhanh |
| `R` | Đưa xe về giữa đường |
| `F5` | Sẵn sàng, chọn map, bắt đầu (trong phòng) |
| `Backspace` / `Esc` | Quay lại / tạm dừng |

### Trên điện thoại

![Trên điện thoại](docs/images/dien-thoai.jpg)

Cầm dọc hay ngang đều được, game tự nằm ngang và mở toàn màn hình. iPhone không cho trang web mở toàn màn hình: trong
Safari bấm **Chia sẻ**, chọn **Thêm vào Màn hình chính**, rồi mở game từ biểu tượng đó.

Xe tự ga và tự xuất phát nhanh, chỉ còn phải lái và drift:

| Nút | Tác dụng |
|---|---|
| `←` `→` | Rẽ, trượt ngón cái qua lại được. Thích vô lăng thì đổi ở Cài đặt, mục Lái bằng |
| Drift | Vừa rẽ vừa giữ: bình N2O đầy dần, thả ra là phun nhỏ |
| Bình | Xả N2O |
| Phanh | Giữ để chậm lại hoặc lùi |

Đua xong có xu để mua xe, sơn, khói drift, lửa N2O, đèn gầm, áo và mũ. Mục Áo mũ cho xem người mặc thử, mục
Nam/Nữ cho nhìn gần khuôn mặt, kéo để xoay. Xu, xe và kỷ lục lưu trong trình duyệt, đổi máy hoặc xóa dữ liệu trang là mất.

## Chạy trên máy

```bash
cd kira-2sspeed-service && mvn spring-boot:run     # cổng 8092, chỉ cần khi chơi online
cd kira-2sspeed-ui && npm install && npm run dev   # http://localhost:4212
```

Muốn thử online một mình: mở hai cửa sổ, một cửa sổ ẩn danh, rồi dán link phòng.

## Tài liệu

- `AGENTS.override.md`: luật của module và lệnh kiểm tra
- `art/README.md`: dựng lại xe, người, phố
- `docs/protocol.md`: giao thức WebSocket giữa trình duyệt và máy chủ
- `docs/deployment.md`: đưa lên VPS
- `docs/superpowers/specs/2026-12-24-kira-2sspeed-design.md` và `…-kira-2sspeed-streets-design.md` (ở gốc repo): thiết kế
