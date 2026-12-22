# Quy định API callback lưu data trận đấu

Dành cho người hoặc AI viết crawler. Mọi crawler gửi data về hệ thống phải theo đúng file này.
Code tương ứng: `CrawlCallbackController`, `OddsCrawlController` trong `kira-gateway`. Đổi API thì sửa file này cùng lúc.

## 1. Kết nối

Có hai đường vào, cùng một API:

| Crawler chạy ở đâu | `BASE` | Khoá |
|---|---|---|
| Máy trong mạng Tailscale | `http://<IP_TAILSCALE>:6868/gateway` (xem IP bằng `tailscale status`) | Không cần |
| Bất kỳ đâu | `https://crawl.kira.id.vn/gateway` | Header `X-Crawl-Key` |

```bash
export BASE=https://crawl.kira.id.vn/gateway
export CRAWL_KEY=...   # lấy từ biến môi trường hoặc kho mật khẩu
curl -sS -X POST "$BASE/crawl/matches" -H "X-Crawl-Key: $CRAWL_KEY" -H 'Content-Type: application/json' -d '{"events":[]}'
```

```json
{"data":{"eventIds":{},"skipped":[]},"status":"ok"}
```

- Gọi qua domain thì **mọi request** phải có `X-Crawl-Key`, kể cả `GET`. Các curl bên dưới viết cho Tailscale, gọi qua domain thì thêm `-H "X-Crawl-Key: $CRAWL_KEY"`.
- Có khoá là ghi và xoá được data. Không ghi khoá vào code, log hay git. Lộ khoá thì đổi khoá ngay.
- Chỉ dùng `https`. Gọi `http` thì Cloudflare trả 301 và data không được lưu, mà khoá đã gửi đi không mã hoá.
- Đi qua Cloudflare nên mỗi request phải xong trong khoảng 100 giây.
- **Không mở cổng 6868 ra internet**: cổng này không kiểm tra khoá.
- Body là JSON UTF-8, header `Content-Type: application/json`, tối đa 100 MB.
- Đặt timeout 60 giây, dùng lại kết nối (keep-alive).

## 2. Quy tắc bắt buộc

1. **Lưu trận trước, chi tiết sau.** Gọi `POST /crawl/matches` để lấy `eventId`, rồi mới gửi odds và bàn thắng.
2. **`eventId` là số do hệ thống cấp**, không phải id của AiScore. Id của AiScore là `externalId` (chuỗi). Không tự đoán `eventId`: API odds không kiểm tra trận có tồn tại không, gửi sai là tạo ra data rác.
3. **Thời gian phải có múi giờ, dùng `+07:00`**: `2026-12-20T22:00:00+07:00`. Riêng giờ odds (`crawledAt`) không được đổi múi giờ, gửi `Z` là lưu lệch 7 tiếng.
4. **Không có số liệu thì gửi `null` hoặc bỏ field**, không gửi `0`. Số âm được lưu thành "không có".
5. **Gửi lại là an toàn.** Gửi trùng thì cập nhật, không tạo dòng mới.
6. **Mỗi lần gửi odds hoặc bàn thắng là gửi đủ cả trận.** Data cũ của trận bị xoá và thay bằng data mới.
7. **`status: ok` của API odds chưa chắc đủ dòng.** Dòng có `market` lạ hoặc giá không phải số bị bỏ qua mà không báo lỗi. Kiểm tra dữ liệu trước khi gửi.
8. Không gọi API ở mục 6.

### Mã trả về và cách xử lý

| Mã | Nghĩa | Crawler phải làm |
|---|---|---|
| 200 | Đã lưu | Đi tiếp |
| 204 | Không có data (không có body) | Đi tiếp |
| 400 | Sai định dạng hoặc thiếu field bắt buộc | Không gửi lại, sửa data |
| 401 | Thiếu hoặc sai `X-Crawl-Key` (body là HTML) | Dừng crawler, kiểm tra khoá |
| 301 | Gọi domain bằng `http` | Sửa `BASE` thành `https` |
| 403 | Dùng sai method với `/events/...` | Không gửi lại |
| 404 | Trận không tồn tại, hoặc API không được mở (body là HTML) | Không gửi lại |
| 500 | Lỗi khi lưu: giá trị không hợp lệ, hoặc database lỗi | Gửi lại tối đa 3 lần, chờ 2, 5, 15 giây. Vẫn lỗi thì báo bằng API 3.5 |
| 502, 504, timeout | Gateway đang khởi động lại hoặc quá tải | Như 500 |

Body khi lỗi 400, 404, 500:

```json
{"timestamp":"2026-12-22T07:46:12.838+00:00","status":400,"error":"Bad Request","path":"/gateway/crawl/matches"}
```

### Giá trị được phép

| Field | Giá trị |
|---|---|
| `htResult`, `ftResult` | `H` (chủ nhà thắng), `D` (hoà), `A` (khách thắng), `None` (chưa có) |
| `market` | `hdc` (chấp), `ou` (tài xỉu), `corner` (phạt góc) |
| `odds[].type` | `open`, `pre-match`, `half-time` (hoặc `ht`) |
| `incidents[].type` | `goal`, `yellow_card`, `red_card`, `second_yellow` |
| `period` | `1st_half`, `2nd_half`, `extra_time_1`, `extra_time_2` |
| `teamSide` | `home`, `away` |
| `status` của ngày | `pending`, `picked`, `in_progress`, `done`, `failed` |

`statusId` của AiScore. Có `statusId` thì hệ thống tự suy ra `status` theo bảng này:

| Id | Nghĩa | Id | Nghĩa | Id | Nghĩa |
|---|---|---|---|---|---|
| 1 | Chưa đá | 6 | Nghỉ hiệp phụ | 11 | Cắt ngang |
| 2 | Hiệp 1 | 7 | Luân lưu | 12 | Huỷ |
| 3 | Nghỉ giữa trận | 8 | Hết giờ (FT) | 13 | Chờ xác định |
| 4 | Hiệp 2 | 9 | Hoãn | 105 | Xong sau hiệp phụ |
| 5 | Hiệp phụ | 10 | Gián đoạn | 110 | Xong sau luân lưu |

## 3. API dùng để lưu data

### 3.1 Lưu trận, giải, đội, kết quả: `POST /crawl/matches`

Gửi một ngày mỗi request. Response của `kira-crawl-java` `GET /crawl/date/{date}` gửi thẳng vào đây được.

```bash
curl -sS -X POST "$BASE/crawl/matches" -H 'Content-Type: application/json' -d '{
  "events": [{
    "league":   {"externalId": "ZZTEST-L", "leagueName": "V.League 1", "country": "Vietnam", "countryCodeShort": "VNM", "logoUrl": null, "hasStats": 1, "slug": "v-league-1", "sportId": 1, "color": null},
    "homeTeam": {"externalId": "ZZTEST-H", "teamName": "Hà Nội FC", "logoUrl": null, "sportId": 1},
    "awayTeam": {"externalId": "ZZTEST-A", "teamName": "Huế FC", "logoUrl": null, "sportId": 1},
    "event": {"externalId": "ZZTEST-E", "eventName": "Hà Nội FC vs Huế FC", "eventDate": "2026-12-20T22:00:00+07:00", "status": "FT", "statusId": 8, "link": "https://www.aiscore.com/match-ha-noi-hue/zztest", "hasOdds": true, "hasOddsCorner": true},
    "result": {"htResult": "H", "htGoalStr": "1-0", "ftResult": "H", "ftGoalStr": "2-1", "htHomeGoal": 1, "htAwayGoal": 0, "ftHomeGoal": 2, "ftAwayGoal": 1, "ftHomeCorner": 5, "ftAwayCorner": 3}
  }]
}'
```

```json
{"data":{"eventIds":{"ZZTEST-E":6},"skipped":[]},"status":"ok"}
```

- `data.eventIds`: `externalId` → `eventId`. **Giữ lại để gọi các API sau.**
- `data.skipped`: các trận bị bỏ qua vì thiếu `event.externalId`, hoặc `eventDate` thiếu hay không có múi giờ.

| Field | Bắt buộc | Ghi chú |
|---|---|---|
| `events` | có | `[]` là hợp lệ |
| `event.externalId`, `event.eventDate` | có | thiếu thì trận vào `skipped` |
| `event.*` còn lại | nên có | gửi lại mà thiếu field nào thì field đó bị ghi đè thành trống |
| `league`, `homeTeam`, `awayTeam` | nên có | cần đủ `externalId` và tên. Gửi lại mà thiếu thì trận **mất liên kết** với giải hay đội đã lưu. Đã có trong hệ thống thì giữ nguyên, không cập nhật tên hay logo |
| `result` | không | gửi lại mà thiếu field nào thì giá trị cũ của field đó được giữ |

Độ dài tối đa: `externalId` 100, `leagueName` và `eventName` 255, `teamName` 100, `htGoalStr` và `ftGoalStr` 10 ký tự. Số liệu trong `result` tối đa 255.

**Một trận sai giá trị làm hỏng cả request**: trả 500 và không trận nào được lưu. Gặp 500 thì chia nhỏ request để tìm trận lỗi.

Các field của `result`, mỗi field có bản hiệp 1 (`ht`) và cả trận (`ft`), cho `Home` và `Away`:
`htHomeGoal`, `htHomeCorner`, `htHomeYellowCard`, `htHomeFoul`, `htHomeOffside`, `htHomeTotalShot`, `htHomeShotOnTarget`
(tương tự với `htAway...`, `ftHome...`, `ftAway...`), cộng thêm `htResult`, `htGoalStr`, `ftResult`, `ftGoalStr`.

### 3.2 Lưu odds và lịch sử odds: `POST /crawl/odds/events/{eventId}/result`

```bash
curl -sS -X POST "$BASE/crawl/odds/events/$EVENT_ID/result" -H 'Content-Type: application/json' -d '{
  "matchId": "ZZTEST-E",
  "event": {"status": "FT", "statusId": 8},
  "eventResult": {"ftResult": "H", "ftHomeGoal": 2, "ftAwayGoal": 1, "ftHomeYellowCard": 2, "ftAwayYellowCard": 4},
  "odds": [
    {"type": "open",      "market": "hdc", "line": "-0.5", "priceA": "0.95", "priceB": "0.91"},
    {"type": "pre-match", "market": "hdc", "line": "-0.75", "priceA": "0.99", "priceB": "0.87"},
    {"type": "open",      "market": "ou",  "line": "2.5",  "priceA": "0.90", "priceB": "0.96"}
  ],
  "oddsTimeline": {
    "hdc": [
      {"market": "hdc", "line": "-0.5", "priceA": "0.95", "priceB": "0.91", "matchMinute": null, "score": null, "crawledAt": "2026-12-20T20:00:00+07:00"},
      {"market": "hdc", "line": "-0.25", "priceA": "0.88", "priceB": "0.98", "matchMinute": "35", "score": "1-0", "crawledAt": "2026-12-20T22:35:00+07:00"}
    ],
    "ou": [
      {"market": "ou", "line": "2.5", "priceA": "0.90", "priceB": "0.96", "matchMinute": null, "score": null, "crawledAt": "2026-12-20T20:00:00+07:00"}
    ],
    "corner": []
  }
}'
```

```json
{"status":"ok"}
```

| Field | Ghi chú |
|---|---|
| `event` | Cập nhật trạng thái trận. Đã gửi thì gửi đủ `status` và `statusId`. Bỏ hẳn thì trạng thái giữ nguyên |
| `eventResult` | Như `result` ở 3.1. Thiếu field nào thì giữ giá trị cũ |
| `odds` | Odds mở kèo, trước trận, giữa trận. Mỗi `market` + `type` một dòng, gửi trùng thì dòng sau thắng |
| `oddsTimeline` | Lịch sử thay đổi odds, giữ nguyên thứ tự của nguồn. Khi đọc thì sắp theo `crawledAt`. Phần tử nào cũng phải có `market` |
| `line` | Kèo dạng số, theo quy tắc `line` bên dưới. Sai định dạng thì trả 400 và không lưu gì |
| `score` | Tỉ số lúc đó, ví dụ `1-0`, tối đa 25 ký tự |
| `matchMinute` | Chuỗi, tối đa 10 ký tự: `35`, `45+`, `HT`. `null` là trước trận |
| `priceA`, `priceB` | Chuỗi số, dấu chấm thập phân, lưu 2 số lẻ. Giữ đúng thứ tự của AiScore: A là giá đứng trước `line`, B là giá đứng sau |
| `crawledAt` | Thiếu hoặc sai định dạng thì lấy giờ server, nên luôn phải gửi |

**Quy tắc `line`**

- `hdc`: kèo chấp của **đội nhà**, có dấu. Âm là đội nhà chấp, dương là đội nhà được chấp, `0` là đồng banh. Không gửi kèo của đội khách, vì nó luôn ngược dấu.
- `ou`, `corner`: tổng số bàn hoặc tổng số phạt góc, ví dụ `2.5`, `9.5`.
- Kèo đôi gửi số ở giữa: `0.5/1` là `0.75`, `2/2.5` là `2.25`.
- Dấu chấm thập phân, tối đa 2 số lẻ, nhỏ hơn 1000.

| Kèo trên AiScore | Gửi `line` |
|---|---|
| Đội nhà chấp 0.5 | `-0.5` |
| Đội nhà chấp 0.5/1 | `-0.75` |
| Đội nhà được chấp 1.5/2 | `1.75` |
| Đồng banh | `0` |
| Tài xỉu 2.5/3 | `2.75` |

API của AiScore trả kèo chấp với **dấu ngược lại** (số dương là đội nhà chấp), nên lấy số gốc từ đó thì phải đổi dấu.
Dạng cũ `-0.5/1#+0.5/1` vẫn được nhận và tự đổi thành `-0.75`. Crawler mới không dùng dạng này.

- `odds` rỗng hoặc thiếu: hệ thống **xoá odds cũ** và đánh dấu trận không có odds. Crawl lỗi thì **không được** gửi `odds: []`, hãy báo lỗi bằng API 3.5.
- API này không bật lại `hasOdds`. Trận đã bị đánh dấu không có odds mà sau đó có odds thì gửi lại API 3.1 với `hasOdds: true`.
- Dòng có `market` lạ, hoặc giá không phải số, bị bỏ qua mà vẫn trả `ok`.

### 3.3 Lưu bàn thắng, thẻ: `POST /crawl/events/{eventId}/incidents`

```bash
curl -sS -X POST "$BASE/crawl/events/$EVENT_ID/incidents" -H 'Content-Type: application/json' -d '{
  "incidents": [
    {"type": "goal", "minute": 12, "minuteDisplay": "12", "period": "1st_half", "teamSide": "home", "playerName": "Nguyễn Văn A", "penalty": true, "ownGoal": false},
    {"type": "yellow_card", "minute": 45, "minuteDisplay": "45+2", "period": "1st_half", "teamSide": "away", "playerName": null, "penalty": false, "ownGoal": false}
  ]
}'
```

```json
{"status":"ok"}
```

| Field | Bắt buộc | Ghi chú |
|---|---|---|
| `incidents` | có | `[]` là xoá hết bàn thắng và thẻ của trận |
| `type`, `teamSide` | có | theo bảng giá trị ở mục 2 |
| `minute` | có | 0–200. Bù giờ: `minute` 45 và `minuteDisplay` `45+2` |
| `minuteDisplay` | không | tối đa 10 ký tự |
| `period`, `playerName` | không | `playerName` tối đa 100 ký tự |
| `penalty`, `ownGoal` | không | mặc định `false`. Phản lưới: `teamSide` là đội được tính bàn |

Trận không tồn tại trả 404. Sai một phần tử thì trả 400 và không lưu gì.

### 3.4 Đánh dấu trận không có odds hoặc không có thống kê

Chỉ gọi khi **nguồn thật sự không có**, không gọi khi crawl lỗi. Không có body.

```bash
curl -sS -X POST "$BASE/crawl/events/$EVENT_ID/no-odds"
curl -sS -X POST "$BASE/crawl/events/$EVENT_ID/missing-stats"
```

```json
{"status":"ok"}
```

### 3.5 Báo crawl lỗi, xoá báo lỗi: `POST` và `DELETE /crawl/events/{eventId}/fail`

```bash
curl -sS -X POST "$BASE/crawl/events/$EVENT_ID/fail" -H 'Content-Type: application/json' -d '{"type": "odds", "message": "timeout after 3 retries"}'
# Khi crawl lại thành công:
curl -sS -X DELETE "$BASE/crawl/events/$EVENT_ID/fail"
```

```json
{"status":"ok"}
```

- `type` và `message` đều bắt buộc, thiếu là lỗi 500. `type` tối đa 45 ký tự, dùng `odds`, `stats`, `incidents` hoặc `match`.
- Mỗi trận mỗi `type` giữ một dòng, lần sau ghi đè lần trước. `DELETE` xoá mọi lỗi của trận.
- Không đưa token, cookie hay nguyên response của nguồn vào `message`.

### 3.6 Cập nhật tiến độ ngày crawl: `PUT /crawl/dates/{yyyyMMdd}/status`

```bash
curl -sS -X PUT "$BASE/crawl/dates/19990101/status" -H 'Content-Type: application/json' -d '{"status": "done", "totalEvents": 1, "message": null}'
```

```json
{"status":"ok"}
```

- Ngày viết liền `yyyyMMdd`, ví dụ `20261220`. Hệ thống không kiểm tra định dạng, viết khác là thành một ngày khác.
- Gọi `in_progress` khi bắt đầu, `done` khi mọi trận của ngày đã lưu xong, `failed` kèm `message` khi bỏ dở.
- Mỗi lần gọi ghi đè cả ba giá trị. Ngày chưa có thì tự tạo.

## 4. API đọc và xoá

### 4.1 Xem một trận: `GET /events/{eventId}`

```bash
curl -sS "$BASE/events/$EVENT_ID"
```

```json
{"data":{"eventId":6,"link":"https://www.aiscore.com/match-ha-noi-hue/zztest","eventName":"Hà Nội FC vs Huế FC","status":"FT"},"status":"ok"}
```

Không có trận: 204.

### 4.2 Xin một trận chưa có odds: `GET /crawl/odds/claim/next?instanceId=...`

```bash
curl -sS -w '%{http_code}\n' "$BASE/crawl/odds/claim/next?instanceId=crawler-1"
```

```json
{"data":{"eventId":11,"externalId":"ZZTEST-C","leagueId":6,"homeId":12,"awayId":11,"eventName":"Hà Nội FC vs Huế FC","eventDate":"2026-12-20T22:00:00","status":"-","link":"https://www.aiscore.com/match-ha-noi-hue/zztest","hasOddsCorner":true,"claimedBy":"crawler-1","claimedAt":"2026-12-22T07:47:29.005788977"},"status":"ok"}
```

Hết trận: 204. Thiếu tên crawler: 400. `eventDate` là giờ Việt Nam, `claimedAt` là giờ UTC.

- **Không dùng API này để lấy odds của trận đã đá xong.** Nó bỏ qua mọi trận `hasOdds: true` đang đá hoặc đã xong, vì các trận đó trước đây đi qua RabbitMQ. Crawl data cũ thì dùng `eventIds` của API 3.1.
- Nhiều crawler gọi cùng lúc không nhận trùng trận. Nhận rồi mà 15 phút không gửi kết quả thì trận được giao cho crawler khác.

### 4.3 Xoá odds của một trận: `DELETE /crawl/events/{eventId}/odds`

```bash
curl -sS -X DELETE "$BASE/crawl/events/$EVENT_ID/odds"
```

```json
{"status":"ok"}
```

Xoá cả lịch sử odds, **không lấy lại được**. Muốn thay odds thì gọi thẳng API 3.2, không cần xoá trước.

## 5. Luồng chuẩn cho một ngày

1. `PUT /crawl/dates/{ngày}/status` với `in_progress`.
2. `POST /crawl/matches` với mọi trận của ngày. Lưu lại `eventIds`, ghi log `skipped`.
3. Với từng trận trong `eventIds`:
   - có odds: API 3.2. Nguồn không có odds: `no-odds`.
   - có diễn biến: API 3.3. Nguồn không có thống kê: `missing-stats`.
   - lỗi sau 3 lần thử: `fail`, rồi sang trận khác.
4. `PUT /crawl/dates/{ngày}/status` với `done` và `totalEvents` là số trận đã lưu.

Chạy song song nhiều trận được, nhưng **không gửi hai request cùng lúc cho cùng một trận**.

## 6. API cũ, crawler mới không dùng

| API | Vì sao | Dùng thay |
|---|---|---|
| `POST /crawl/events` | Ghép đội và giải theo tên nên dễ lẫn, trận đã có thì không cập nhật | 3.1 |
| `POST /crawl/events/{eventId}/stats` | Số liệu thiếu bị ghi thành `0` | `result` ở 3.1 hoặc `eventResult` ở 3.2 |
| `POST /crawl/events/{eventId}/odds` | Không lưu tỉ số tại thời điểm odds | 3.2 |
