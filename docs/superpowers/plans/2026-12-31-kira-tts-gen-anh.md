# Tab Tạo ảnh của kira-tts — kế hoạch

**Spec:** `docs/superpowers/specs/2026-12-31-kira-tts-gen-anh-design.md`. Làm trong một phiên, test trước, kiểm tra bằng `uv run pytest -q`.

- [x] **1. `store.py`** — tách `Table` (kết nối, đẩy, xoá, máy đã thấy) khỏi `Store`; test cũ giữ nguyên và phải xanh.
- [x] **2. `pictures.py`** — `Pictures(Table)`: `create`, `items`, `again`, `retry`, `claim`, `heartbeat`, `wanted`, `complete`, `fail`,
  `expire_leases`, `extend_leases`, `to_push`, `paint_again`. Test từng luật chia việc trong spec.
- [x] **3. `image.py`, `publisher.py`** — kiểm tra PNG, ảnh nhỏ; `PicturePublisher`; một luồng cho cả hai.
- [x] **4. `app.py`** — `/api/pictures…`, `/worker/pictures/…`; khoá máy dùng chung nhưng "đã thấy" riêng.
- [x] **5. `painter.py`** — hỏi việc, chạy `sd-cli`, đọc số bước, báo sống, dừng khi bị xoá, gửi ảnh.
- [x] **6. Trang** — `common.js`, `pictures.html`, `pictures.js`; xem thật bằng `tests/demo.py`.
- [x] **7. Đưa lên** — `Dockerfile`, `compose.painter.yml`, `deploy.sh`, `README.md`, `AGENTS.override.md`; chạy engine thật một lần.

Dễ hỏng nhất: worker TTS cũ phải chạy tiếp với server mới; mô tả bắt đầu bằng `-`; engine bị hết RAM; mất mạng giữa lúc vẽ; ảnh gửi hai lần.
