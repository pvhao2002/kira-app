# Kira 2S Speed

Game đua xe 3D chạy ngay trên trình duyệt: drift, N2O, 5 đường đua, gara mua xe, đua với máy hoặc với bạn bè.
Gõ tên là chơi, không cần đăng ký.

![Drift ở Phố Lồng Đèn](docs/images/dua.jpg)

| Gara | Chọn đường đua |
|---|---|
| ![Gara](docs/images/gara.jpg) | ![Chọn đường đua](docs/images/duong-dua.jpg) |

## Cách chơi

| Phím | Tác dụng |
|---|---|
| `↑` `↓` `←` `→` | Ga, phanh, lái |
| `Shift` + `←` / `→` | Drift, làm đầy bình N2O (giữ tối đa 2 bình) |
| `Ctrl` (hoặc phím cách) | Xả N2O |
| `↑` ngay sau cú drift | Phun nhỏ |
| `↑` đúng lúc đèn xanh | Xuất phát nhanh |
| `R` | Đưa xe về giữa đường |
| `F5` | Sẵn sàng, khi đang trong phòng |
| `Backspace` / `Esc` | Quay lại / tạm dừng |

Trên điện thoại có nút bấm; xe tự giữ ga và tự phun nhỏ.

Đua xong có xu để mua xe, sơn, khói drift, lửa N2O, đèn gầm và đồ gắn nóc. Xu, xe và kỷ lục lưu trong trình duyệt, đổi
máy hoặc xóa dữ liệu trang là mất.

## Chạy trên máy

```bash
cd kira-2sspeed-service && mvn spring-boot:run     # cổng 8092, chỉ cần khi chơi online
cd kira-2sspeed-ui && npm install && npm run dev   # http://localhost:4212
```

Muốn thử online một mình: mở hai cửa sổ, một cửa sổ ẩn danh, rồi dán link phòng.

## Tài liệu

- `AGENTS.override.md`: luật của module và lệnh kiểm tra
- `docs/protocol.md`: giao thức WebSocket giữa trình duyệt và máy chủ
- `docs/deployment.md`: đưa lên VPS
- `docs/superpowers/specs/2026-12-24-kira-2sspeed-design.md` (ở gốc repo): thiết kế
