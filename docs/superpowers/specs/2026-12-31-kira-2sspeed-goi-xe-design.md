# kira-2sspeed: Gọi xe, thiết kế

Yêu cầu của chủ repo (nguyên văn, 2026-12-30):

> Lập thêm plan làm thêm tính năng trải nghiệm đặt xe công nghệ.
> * được chọn user / driver
>   * Nếu là user thì chọn điểm đi là 1 trong các map có sẵn, sau đó đợi driver tới đón và đội nón leo xe và tài xế chở đi và trả tiền xong
>   * Nếu là driver đợi có cuốc thì chấp nhận hoặc từ chối, sau đó chạy tới điểm của user, rồi đón user đi tới nơi và đợi cuốc.
>   * App tự phân phối cuốc tới các driver

Chủ repo đã trả lời: (1) người thật trước, khoảng 15 giây không ai nhận thì tài xế máy, tài xế không có khách thật thì khách máy;
(2) điểm đón và điểm đến là hai chỗ có tên trên cùng một map; (3) làm sau năm món đầu, gộp mục "Chạy xe ôm".

## Không làm

Tiền thật, bản đồ thật, định vị, chat chữ, tên, màu hay hình của hãng xe công nghệ nào. Tiền trong trò này là xu.

## Khách

1. Trang "Gọi xe" → "Khách". Chọn map, điểm đón, điểm đến, xe máy hoặc ô tô. Thấy ngay quãng đường và giá.
2. "Đặt xe": app tìm tài xế. Thấy tên, xe và số mét còn lại của tài xế đã nhận. Hủy được tới lúc lên xe.
3. Cảnh chuyển ra đường: khách đứng ở điểm đón, xe chạy tới. Xe dừng đúng chỗ thì đội nón (xe máy) hoặc thắt dây (ô tô) và lên xe.
4. Ngồi sau: nhìn quanh được, bấm "Nhanh lên", "Từ từ thôi" và biểu cảm; tài xế thấy.
5. Tới nơi: trả xu, chấm 1–5 sao. Thiếu xu thì trả hết số đang có, app bù phần còn lại.

## Tài xế

1. "Tài xế": chọn map, bật nhận cuốc, chạy chơi trên đường đó.
2. Có cuốc: thẻ hiện điểm đón, điểm đến, quãng đường, tiền, 15 giây để Nhận (Enter) hoặc Từ chối (Backspace).
3. Nhận: chạy tới điểm đón. Đường nào cũng một chiều, nên khi điểm đón ở sau lưng hoặc xa quá 500 m, màn hình tối đi một nhịp và
   xe được đặt cách điểm đón 300 m.
4. Dừng trong vòng sáng (dưới 3 m/s) để đón, rồi chạy tới vòng sáng ở điểm đến và dừng để trả.
5. Nhận xu và sao, quay lại đợi cuốc. Tiền thưởng khi êm (không quệt tường) và nhanh.

## Phân phối cuốc

Máy chủ giữ hai hàng: tài xế đang rảnh và khách đang đợi, theo map và loại xe. Cuốc đưa cho tài xế rảnh lâu nhất; từ chối hoặc quá
15 giây thì đưa người kế, không đưa lại cho người đã từ chối. Sau 15 giây chưa ai nhận, máy của khách tự dựng tài xế máy và rút
cuốc về. Máy của tài xế tự sinh khách máy sau 6–12 giây rảnh; cuốc của người thật luôn được ưu tiên.
Trong chuyến, máy chủ chuyển trạng thái xe của tài xế (đúng gói 36 byte đang dùng) cho khách, và chuyển các bước
`đã nhận → đã tới → đã lên → xong` theo đúng thứ tự. Một bên rời đi thì bên kia được báo: khách được tài xế máy chở nốt, tài xế
quay lại đợi cuốc. Không lưu gì xuống đĩa.

## Chỗ có tên

`src/sim/places.ts`: mỗi map 3–8 điểm `[tên, mét từ vạch xuất phát]`, lấy theo công trình đã dựng sẵn dọc đường. Chuyến dài
300 m tới 3 km, điểm đến luôn ở phía trước điểm đón; đường vòng được chạy qua vạch.
