# Trang đăng nhập kira-tts — kế hoạch

**Spec:** `docs/superpowers/specs/2026-12-31-kira-tts-login-design.md`. Làm trong một phiên, test trước, kiểm tra bằng `uv run pytest -q`.

- [x] **1. `login.py`** — `Login(password, clock)`: `enter(password) -> str` (cookie; `WrongPassword`, `TooMany`), `valid(cookie) -> bool`.
  Test (`tests/test_login.py`): đúng/sai, hết hạn 30 ngày, sửa cookie, đổi mật khẩu, khoá sau 10 lần sai và mở sau 15 phút, mật khẩu ngắn.
- [x] **2. `app.py`** — cổng ASGI `Gate`, `POST /api/login`, `POST /api/logout`, `GET /login`; `create_app(..., password, ...)`.
  Test: chưa vào thì trang chuyển sang `/login`, API trả 401, giọng mẫu và `/worker/../app.js` bị chặn; `/worker/` như cũ; thuộc tính cookie.
- [x] **3. Trang** — `login.html`, `login.css`, `login.js`; nút Đăng xuất và xử lý 401 trong `app.js`. Xem thật bằng `tests/demo.py`.
- [x] **4. Đưa lên** — `deploy.sh`, `nginx.conf`, `compose.server.yml`, `README.md`, `AGENTS.override.md`.

Dễ hỏng nhất: mật khẩu có dấu tiếng Việt; phiên hết hạn khi đang gõ dở; nút Back sau khi đăng xuất; cookie rác; nhiều lần thử cùng lúc.
