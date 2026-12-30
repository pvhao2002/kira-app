# kira-tts: trang tạo audio từ chữ, chạy trên 3 VPS — thiết kế

Ngày: 2026-12-30 · Trạng thái: đã duyệt 2026-12-30, sửa sau khi chạy thử (chỗ ghi *sau khi đo*)

Quy ước: "chủ" là người dùng duy nhất của trang. Mục nào ghi *(tự chọn)* là do người viết thiết kế quyết định, chủ chưa
nói tới.

## Mục đích

Chủ dán chữ vào một trang web, chọn giọng rồi bấm tạo. Yêu cầu vào hàng đợi, 3 VPS chia nhau đọc thành audio, file hoàn
chỉnh tự được đẩy lên Hugging Face. Chủ không phải ngồi chờ trên trang.

Chủ chưa nói audio dùng để làm gì. Thiết kế giả định: tiếng Việt, một người dùng, nghe hoặc tải về dùng riêng.

## Mục tiêu

- Dán tới 10.000 ký tự *(tự chọn)*, chọn một trong các giọng có sẵn của VieNeu-TTS v3 Turbo, nhận một file MP3.
- Một bài dài cũng được cả 3 máy cùng đọc, không chỉ khi có nhiều bài.
- Tắt ngang bất kỳ máy nào, kể cả máy chính: bài vẫn hoàn thành sau khi còn hoặc có lại ít nhất một worker và máy chính.
- Đẩy lên Hugging Face bị lỗi thì chỉ đẩy lại, không đọc lại.

## Không làm ở bản đầu

- Bắt chước giọng từ file ghi âm, thẻ cảm xúc `[cười]`, nhiều giọng trong một bài.
- Tài khoản nhiều người, app điện thoại, API cho bên thứ ba, phát trực tiếp khi đang đọc.
- Tự động deploy bằng GitHub Actions. Deploy bằng tay theo README.

## Coi là hỏng, dù về kỹ thuật vẫn chạy

- Nghe rõ chỗ ghép giữa hai đoạn, hoặc giọng đổi tông giữa các đoạn.
- kira-bank, kira-ui, kira-affilate hoặc DB crawl chậm thấy rõ khi đang đọc.
- Bài kẹt mãi ở một trạng thái mà trang không nói lý do.

## Ràng buộc

| Máy | CPU / RAM trống | Đang chạy | Giới hạn cho worker *(tự chọn, chỉnh sau khi đo)* |
|---|---|---|---|
| kira-24gb `129.152.4.85` | 4 nhân ARM (Neoverse-N1) / 17 GB | MySQL crawl, nhiều app | 3 nhân, 3 GB |
| Kira VPS `169.58.57.21` | 4 nhân AMD, có AVX2, không có VNNI / 5,4 GB | kira-bank | 3 nhân, 3 GB |
| kira-app `161.118.217.195` | 1 nhân ARM / 17 GB | kira-ui, kira-affilate | 1 nhân, 3 GB |

- Mọi worker chạy với độ ưu tiên CPU thấp (`cpu_shares` thấp hơn các container khác).
- Không máy nào có VNNI nên dùng bản `fp32`, không dùng `int8`.
- Kira VPS không nằm trong Tailscale. Worker phải đi qua Internet bằng HTTPS và không được mở thêm cổng nào.
- Hugging Face từ chối khi hai commit vào cùng một kho chạy song song, và chậm dần sau vài nghìn commit.
- VieNeu: ghim đúng một phiên bản SDK (mới nhất lúc viết: `vieneu` 3.9.2, Python 3.12) và một revision của model, giống nhau
  trên cả 3 máy. Giấy phép Apache 2.0, giọng có sẵn dùng thương mại được.

## Các cách đã cân nhắc

1. **App nhỏ riêng, hàng đợi trong SQLite, worker tự hỏi việc qua HTTPS (chủ chọn, chạy trên 3 máy).** Ít thứ phải trông
   nhất, không mở cổng. Phải tự viết phần giao việc và hết hạn.
2. n8n đang chạy sẵn: kéo thả nhanh, nhưng khó hiện tiến độ, khó cắt và ghép đoạn, đẩy file lớn lên Hugging Face rắc rối.
3. RabbitMQ: giao việc chắc chắn, nhưng thêm một dịch vụ phải trông và phải mở đường cho Kira VPS vào. Không đáng với 3 máy.

## Kiến trúc

```
Trình duyệt ─ Cloudflare ─ nginx (mật khẩu) ─▶ server (kira-24gb): trang, API, SQLite, ghép MP3, đẩy Hugging Face
                                                ▲
worker kira-24gb ── mạng Docker nội bộ ─────────┤   hỏi việc, báo còn sống, trả audio
worker Kira VPS, kira-app ── HTTPS + khoá riêng ┘
```

Code ở `kira-tts/`, một package Python 3.12 với hai chương trình:

- **server** (FastAPI): không cài VieNeu. Là nơi duy nhất ghi SQLite và giữ token Hugging Face.
- **worker**: chỉ có VieNeu và vòng lặp hỏi việc. Không giữ dữ liệu, xoá đi cài lại không mất gì.

Cả 3 worker là cùng một image (build cho ARM64 và x86-64), chỉ khác biến môi trường: tên máy, khoá, địa chỉ server, số nhân.

## Một bài đi qua những bước nào

| Trạng thái trên trang | Nghĩa |
|---|---|
| Đang chờ | Đã cắt đoạn, chưa đoạn nào được nhận |
| Đang đọc 4/12 | Có đoạn đã được nhận; số là đoạn đã xong |
| Đang đẩy lên | Đủ đoạn, server đang ghép và đẩy |
| Xong | File đã ở Hugging Face |
| Lỗi | Kèm lý do và nút Thử lại, chạy tiếp từ đúng bước bị lỗi |

### Cắt đoạn

- Theo đoạn văn. Đoạn ngắn liền nhau gộp lại, đoạn dài cắt ở cuối câu; mục tiêu 500–800 ký tự *(tự chọn)*. Không cắt giữa
  câu, trừ khi một câu dài hơn 800 ký tự thì cắt ở dấu phẩy, rồi ở khoảng trắng.
- Giữ lại thông tin ranh giới (hết đoạn văn hay chỉ hết câu) để chọn khoảng lặng khi ghép.

### Giao việc

- Worker hỏi việc mỗi 3 giây. Server giao đoạn chờ lâu nhất: bài gửi trước làm trước, trong bài theo thứ tự đoạn.
- Mỗi nhân CPU của worker đọc một đoạn riêng, chung một model trong RAM *(sau khi đo: nhanh hơn hẳn dồn mọi nhân cho một đoạn)*. Nhận việc xong có hạn 2 phút, worker báo còn sống mỗi 30 giây để gia hạn. Quá hạn thì đoạn trở
  lại hàng đợi.
- Đọc lỗi thì trả lại hàng đợi; một đoạn đọc lỗi 3 lần thì cả bài thành Lỗi.
- Quá hạn đếm riêng, vì máy tắt không có nghĩa là bài hỏng *(tự chọn)*: một đoạn quá hạn 10 lần mới thành Lỗi, lý do ghi là máy đọc
  liên tục mất kết nối. Server vừa khởi động lại thì gia hạn mọi đoạn đang được đọc thêm 2 phút và không tính là quá hạn.
- Trả kết quả là việc lặp lại được: kết quả hợp lệ tới trước được giữ, bản tới sau bị bỏ qua mà không báo lỗi.
- Bài bị xoá khi đang đọc: server trả lời "không còn việc này" ở lần báo sống kế tiếp, worker bỏ đoạn đó.

### Ghép

- Worker trả FLAC 48 kHz một kênh. Server ghép bằng thư viện Python, không cần ffmpeg *(sau khi đo)*: lặng 0,25 giây giữa hai câu, 0,6 giây giữa hai đoạn văn
  *(tự chọn, chỉnh bằng tai)*, xuất MP3 128 kbps một kênh.

### Đẩy lên Hugging Face

- Một kho dataset **riêng tư** *(tự chọn)*. Mỗi bài hai file: `audio/2026/12/<mã>-<tiêu-đề-không-dấu>.mp3` và `.txt` cùng tên chứa
  chữ gốc.
- Chỉ một luồng đẩy. Mỗi lần commit gom mọi bài đang chờ đẩy.
- Lỗi thì tự thử lại sau 1, 5, 30 phút, sau đó thành Lỗi. MP3 vẫn nằm trên máy cho tới khi đẩy được.
- Đẩy xong: xoá MP3 và các đoạn trên máy, chỉ giữ thông tin bài trong SQLite.

## Trang web

Một trang tiếng Việt, HTML/CSS/JS thuần như trang xem data, dùng được trên điện thoại.

```
Tạo audio
┌────────────────────────────────────────────┐
│ Dán chữ vào đây                            │
└────────────────────────────────────────────┘
2.340 / 10.000 ký tự, khoảng 3 phút
Tiêu đề [ tự lấy từ câu đầu ]   Giọng [ Mai Anh, Bắc, đọc tin ▾ ] [Nghe thử]   [Tạo audio]

Bài gần đây
Giới thiệu sản phẩm    Mai Anh     Xong          [Nghe] [Tải] [Xoá]
Chương 1               Anh Khôi    Đang đọc 4/12          [Xoá]
Bài thử                Adam        Lỗi: ...      [Thử lại] [Xoá]

Máy đang chạy: kira-24gb, Kira VPS. Mất kết nối: kira-app (từ 14:20)
```

- Danh sách tự cập nhật vài giây một lần, có phân trang.
- Nghe thử dùng mẫu đọc sẵn một lần cho mỗi giọng, không đọc lại mỗi lần bấm.
- Nghe và Tải: server lấy đường dẫn tạm của Hugging Face rồi chuyển trình duyệt sang. Token không bao giờ ra trình duyệt.
- Xoá có hỏi lại, và xoá cả file trên Hugging Face. Lịch sử git của kho vẫn có thể còn giữ bản cũ.

## Bảo mật

- `tts.kira.id.vn`, sau Cloudflare, cùng kiểu nginx với `scripts/nginx-data.conf`: hỏi tên và mật khẩu.
- Đường dẫn dành cho worker không hỏi mật khẩu trang mà dùng khoá bí mật, **mỗi máy một khoá**, thu hồi riêng được. Khoá này
  chỉ gọi được các việc của worker.
- Giới hạn kích thước file gửi lên 30 MB. Tên file do server đặt, không lấy từ worker hay từ tiêu đề nguyên văn.
- Token Hugging Face chỉ có quyền ghi vào đúng kho audio, chỉ nằm trên kira-24gb.
- Log không ghi nội dung bài, khoá hay token. Mọi chữ hiện trên trang được đặt dạng văn bản, không phải HTML.

## Thứ tự làm

1. **Chạy thử (bản nháp, xoá sau khi đo).** Trên từng máy: một đoạn khoảng 100 từ bằng vài giọng; một đoạn khoảng 700 ký tự để đo thời
   gian và RAM; và một bài cắt đoạn do hai máy khác nhau đọc rồi ghép lại, để nghe giọng có đều không.
   Dừng lại hỏi chủ nếu: chủ không ưng giọng; giọng lệch giữa các đoạn; hoặc cả 3 máy cộng lại vẫn mất hơn 1 phút để tạo
   1 phút audio; hoặc có máy chậm hơn máy nhanh nhất quá 4 lần. Trường hợp cuối, chủ chọn giữa bỏ máy đó và giữ nó nhưng không
   giao cho nó những đoạn cuối bài, vì cả bài sẽ phải chờ đoạn đó.
2. Server, trang và một worker trên kira-24gb, chạy trọn từ dán chữ tới Hugging Face.
3. Thêm worker ở Kira VPS và kira-app.
4. Thử hỏng (dưới đây), rồi bàn giao.

## Khi nào coi là xong

- Bài 10.000 ký tự tạo xong, có mặt trên Hugging Face, nghe và tải được từ trang trên điện thoại.
- Tắt một worker giữa chừng: đoạn của nó được máy khác làm, bài vẫn đủ và đúng thứ tự.
- Khởi động lại server khi đang đọc và khi đang đẩy: bài tiếp tục, không có hai bản trên Hugging Face.
- Token sai: bài báo Lỗi có lý do; sửa token rồi bấm Thử lại thì chỉ đẩy lại.
- Không có mật khẩu thì không vào được trang; không có khoá thì không nhận được việc.
- Khi đang đọc, kira-bank và kira-ui vẫn trả lời bình thường.

Phần có test tự động: cắt đoạn, giao việc và hết hạn, trả kết quả hai lần, thứ tự ghép, đẩy lại khi lỗi. Test dùng máy đọc giả và
Hugging Face giả, không cần tải model.

## Ai làm gì

Người làm (Claude) có sẵn SSH bằng key vào cả 3 máy, nên tự chạy thử, cài đặt, cấu hình nginx và thử hỏng. Duyệt thiết kế này là đồng
ý cho chạy thử có tải trên cả 3 máy, gồm Kira VPS đang chạy kira-bank, trong giới hạn CPU và RAM ở bảng trên.

Chủ cần làm:

- Thêm DNS `tts` trỏ `129.152.4.85` trên Cloudflare, bật Proxied.
- Tạo kho dataset riêng tư và token chỉ ghi được vào kho đó.

## Để người làm quyết định

Cấu trúc bảng, đường dẫn API, cách chia Dockerfile, cách tạo mẫu nghe thử, giao diện chi tiết. Module mới cần
`AGENTS.override.md` và một dòng trong `AGENTS.md` / `CLAUDE.md` theo cách các module khác đang làm.
