# kira-2sspeed: mười tính năng mới, thiết kế

Chủ repo duyệt trước bằng câu "Tự lập plan làm hết đi" (2026-12-30) sau khi đọc mười đề xuất. Không hỏi lại thiết kế.

## Vì sao

Người chơi mới phải bấm bốn lần mới vào trận, đua xong vài lần là hết mục tiêu, và người lái kém không có cửa thắng. Mười tính
năng dưới đây cho người mới vào nhanh, cho người cũ mục tiêu mới, và cho bạn bè nhiều cách chơi với nhau.

## Không làm

Vật phẩm trả tiền, tải thêm mô hình, ảnh, nhạc, chat chữ, tài khoản, kết hôn, thế giới mở, độ xe chi tiết. Không lấy tên, hình
hay chữ của game khác.

## Khung chung

- `src/sim/modes.ts`: `Mode = 'race' | 'knock' | 'drift' | 'items' | 'stroll'`, bảng `MODES` (tên, một dòng giới thiệu,
  có xe máy không, chọn vòng không). Thứ tự là dạng gửi đi và lưu lại: chỉ thêm ở cuối.
- `RaceSetup` thêm `mode`, `rain`, `tet`. Luật của từng kiểu nằm ở `src/sim`, không biết gì về three.js hay trang.
- Trang chọn map có thêm "Kiểu chơi" và nút "Trời mưa". Bảng tuần, thách đấu, kỷ lục và huy chương chỉ tính kiểu `race`, trời khô.
- Giữ mức vẽ trong `AGENTS.override.md`. Không cấp phát trong mã chạy mỗi khung hình.

## Từng tính năng

1. **Đua ngay.** Nút lớn trên trang chính, phím Enter khi trang vừa mở. Vào thẳng một đường ngắn (nhóm Sài Gòn, Hà Nội) bốc thăm
   sẵn và tải trước, bảy máy, mức "Vừa" ("Dễ" khi chưa đua trận nào). Tay đua là người đã chọn trong hồ sơ. Màn nhảy ≥ 5 giây vẫn giữ.
2. **Huy chương.** `src/sim/medals.ts`: mỗi đường bốn mốc giờ. Kim cương là giờ của người lái thử trong kiểm tra (xe mặc định), nên
   chắc chắn đạt được; vàng +5 %, bạc +12 %, đồng +25 %. Tính từ `profile.best`, không lưu thêm. Đạt huy chương mới được xu
   100/200/400/800, mỗi huy chương một lần. Hiện trên cột cây số, trang chọn map, trang kết quả và tổng trên trang chính.
3. **Đua loại trực tiếp.** Quãng đường chia đều theo số xe: n xe có n−1 mốc, mốc cuối là vạch đích. Khi mọi xe còn lại trừ một đã
   qua mốc thì xe đó bị loại. Bảng trên xe báo còn bao nhiêu mét tới mốc, chữ đỏ khi đang đứng cuối.
4. **Biểu cảm nhanh.** Tám hình mặt cười tự vẽ kèm chữ ngắn. Phím 1–8, nút mặt cười trên màn hình cảm ứng. Hiện trên đầu xe trong
   trận và trên biển tên trong phòng. Một lần mỗi giây, máy chủ kiểm tra và chuyển tiếp. Máy cũng thỉnh thoảng dùng.
5. **Mùa Tết.** Từ 28 ngày trước đến 15 ngày sau mùng Một (bảng ngày 2027–2031 trong mã). Mai vàng, đào hồng trong chậu ven
   đường, dây đèn lồng qua đường, cánh hoa bay, lì xì trên đường (mỗi cái 10 xu, tối đa 20 một trận). Cài đặt: theo mùa, luôn có, tắt.
6. **Đua điểm drift.** Chạy một mình đủ số vòng. Điểm theo số mét tiến lên trong lúc trượt nhân độ trượt; drift tiếp trong 2 giây
   thì nhân thêm, tới ×5; quệt tường mất chuỗi chưa cất. Bảng tuần riêng, máy chủ tính lại mức tối đa từ đường chạy đã ghi.
7. **Mưa Sài Gòn.** Đường bóng, trời xám, mưa rơi, nước bắn sau bánh, tiếng mưa. Bám đường kém khoảng 15 %, phanh kém 20 %, drift dài hơn;
   máy cũng chạy chậm lại. Mọi đường, mọi kiểu trừ `drift`.
8. **Dạo phố và chụp ảnh.** Không đồng hồ, không đối thủ. Nút máy ảnh (và trong bảng tạm dừng của mọi trận một người): xoay, lên
   xuống, gần xa, bốn màu phim, lưu hoặc gửi ảnh.
9. **Chạy xe ôm.** Gộp vào "Gọi xe", chủ repo yêu cầu thêm sau: `2026-12-31-kira-2sspeed-goi-xe-design.md`.
10. **Đua đạo cụ.** Hàng hộp quà trên đường, chạy qua được một món, Ctrl/Space để dùng (thay N2O). Xe sau dễ bốc món mạnh. Món:
    nước mía (tăng tốc), vỏ chuối (thả sau xe), dép lào (đuổi xe trước), nón lá (che một lần), khói bếp (che mắt xe trước),
    kèn hơi (đẩy xe quanh mình).
11. **Trong phòng.** Chủ phòng chọn kiểu `race`, `knock`, `items` và mưa. Máy chủ quyết ai bị loại, chuyển tiếp món đồ; máy ai
    người nấy tự xét mình trúng hay không, như luật va chạm đang có.

## Kiểm tra

Luật ở `src/sim` có kiểm tra riêng, viết trước mã. Người lái thử phải chạy hết mọi đường khi mưa. Mỗi kiểu chơi có một lượt trên
trình duyệt thật (`e2e/modes.mjs`), cả màn hình điện thoại, đo lượt vẽ và số tam giác.
