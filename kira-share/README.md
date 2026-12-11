# Kira Share

Sổ tay chia sẻ kiến thức: **nấu ăn**, **tiếng Anh** (thành ngữ, câu nói nhanh), **mẹo vặt** và **bài toán Java**.
Trang tĩnh (Vite + TypeScript), không backend, không theo dõi.

Tính năng: tìm kiếm có/không dấu, lọc theo thẻ, lưu bài, chia sẻ bài, luyện flashcard tiếng Anh (`#/luyen-tap`),
trắc nghiệm tiếng Anh (`#/trac-nghiem`), đánh dấu bài Java đã giải, hẹn giờ ngay trong bước nấu, chế độ nấu ăn giữ
màn hình sáng + bản in công thức, link chia sẻ có bản xem trước riêng cho từng bài (`p/<id>/`), bài ngẫu nhiên,
phím `/` để tìm, giao diện sáng/tối. Mọi dữ liệu cá nhân chỉ nằm trong localStorage — không cần đăng nhập.

```powershell
npm install
npm run dev     # http://localhost:4210
npm test        # unit tests + chạy thử mọi lời giải Java (cần JDK 21+ trên PATH)
npm run build   # xuất ra dist/ — deploy lên bất kỳ static host nào
```

## Thêm bài viết

1. Mở file tương ứng trong `src/content/` (`recipes.ts`, `english.ts`, `tips.ts`, `java.ts`).
2. Thêm một object theo kiểu trong `src/types.ts`; `id` là kebab-case không dấu và không đổi sau khi đăng.
3. Bài Java: `code` là file `Main.java` hoàn chỉnh, in ra đúng `output` của từng ví dụ.
   Công thức: ghi thời gian chờ dạng `10 phút`, `2 giờ` — trang sẽ tự biến thành nút hẹn giờ.
4. Chạy `npm test` — test sẽ báo id trùng, thẻ sai định dạng, hoặc lời giải Java in sai kết quả.
