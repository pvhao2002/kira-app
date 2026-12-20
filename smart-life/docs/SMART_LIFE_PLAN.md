# Smart Life · Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đưa Smart Life P0 (SL-01 → SL-06, spec §16.1) lên production trên các VPS hiện có. P0 gồm web đọc tiếng Việt có SEO, Back Office biên tập, catalog/offer/link và khoảng giá nhập tay, tìm kiếm từ khóa + synonym có lọc giá, đo click, backup và khôi phục. Nhánh tìm kiếm ngữ nghĩa được xây sẵn sau cờ và bật khi đạt cổng chất lượng.

**Architecture:** `smart-life-api` (Spring Boot modular monolith) là nơi duy nhất thực thi quy tắc. PostgreSQL + pgvector chạy cùng host với API. `smart-life-web` (Next.js) render HTML/ISR và nhận webhook revalidate. `smart-life-admin` (Angular) là Back Office, đặt sau Cloudflare Access. Mọi side-effect sau commit đi qua outbox. Embedding là service Python riêng, chạy trên VPS khác qua WireGuard, chỉ deploy khi bật semantic.

**Tech Stack:** Java 21 + Spring Boot 3.5.16, Flyway, JdbcClient, Spring Security + Spring Session JDBC, Caffeine, Testcontainers; Next.js App Router (pin khi bootstrap) + TypeScript + Vitest + Playwright; Angular 22.2.1 standalone + signals; Python 3.12 + FastAPI + sentence-transformers; Docker Compose, host Nginx, Cloudflare (DNS/CDN/R2/Access), WireGuard, restic.

**Spec:** `smart-life/docs/SMART_LIFE_SPEC.md` **v1.1**. Ký hiệu `§x.y` trỏ về spec. Người thực thi đọc cả hai file.

---

## Phân bổ VPS

Số đo ngày 18/12/2026, lấy qua SSH chỉ đọc. RTT là thời gian TCP connect tới cổng 22, lấy giá trị nhỏ nhất trong 3 lần.

| VPS | Vị trí · cấu hình | Đang chạy | RAM trống · disk trống | RTT từ VN |
|---|---|---|---|---|
| `kira-app` 161.118.217.195 | OCI Singapore · A1 1 OCPU / 20 GB · ARM64 | chỉ agent Alloy | 18,8 GB · 133 GB | 84 ms |
| `kira-queue` 168.107.90.219 | OCI Singapore · A1 1 OCPU / 4 GB · ARM64 · cùng subnet với kira-app (10.0.0.4 và 10.0.0.10) | kira-affilate + MySQL, kira-tool, kira-ui | 2,0 GB · 33 GB | 87 ms |
| `kira-24gb` 129.152.4.85 | OCI Milan · A1 4 OCPU / 24 GB · ARM64 | Grafana/Loki/VictoriaMetrics trung tâm, n8n, Komodo, MatchMind, kira-memory | 19,9 GB · 76 GB | 254 ms |
| `contabo` 169.58.57.21 | EU · x86_64 4 vCPU / 8 GB | kira-bank, MySQL, CloudBeaver, Portainer, rewards | 5,3 GB · 82 GB | 252 ms |

RTT giữa các VPS: Singapore → Milan 174 ms, Singapore → Contabo 162 ms. Hai máy Singapore nói chuyện qua IP private, khoảng 1 ms.

| Vai trò | VPS | Lý do |
|---|---|---|
| **Code và database production**: host Nginx, `smart-life-web`, `smart-life-admin`, `smart-life-api`, `smart-life-db` | `kira-app` | Gần độc giả VN nhất. HTML bypass CDN (§10.2.4), nên TTFB p95 ≤ 500 ms (§14.3) phụ thuộc vào origin. Máy đang trống, 20 GB RAM, 133 GB disk. API và DB cùng host nên cổng DB không rời network Docker (§6.2). |
| **Model** `smart-life-embedding`, chỉ khi bật semantic | `kira-24gb` | Model ăn CPU, nên tách khỏi DB (§14.1). Đây là máy duy nhất có 4 OCPU. Mỗi lượt search chỉ gọi model 1 lần và có cache, nên 174 ms vẫn nằm trong ngân sách hybrid p95 ≤ 800 ms. Model lỗi thì search degrade về lexical. |
| **Staging, benchmark, diễn tập restore** (bật khi cần) | `kira-24gb` | Còn khoảng 20 GB RAM. Đặt `cpus: 1` để mô phỏng prod. Grafana/Loki đã sẵn trên máy. |
| **Backup ngoài site** (restic qua SFTP, mã hóa phía client) | `contabo` | Khác nhà cung cấp với OCI (§14.5). |
| Không deploy gì mới | `kira-queue` | Chỉ còn 2 GB RAM, không swap. Ở P1, adapter gọi `kira-affilate` qua IP private 10.0.0.4. |

**Điểm nghẽn:** kira-app chỉ có 1 OCPU. Tenancy Singapore đang dùng 2 OCPU / 24 GB A1. Nếu là gói Always Free (4 OCPU / 24 GB), nâng kira-app lên 3 OCPU / 20 GB không tốn phí, chỉ cần stop/start máy một lần.

```text
Độc giả VN ─ Cloudflare (proxied, Full strict) ─▶ kira-app (Singapore)
Quản trị ─ Cloudflare Access ───────────────────▶ host Nginx :443, chỉ nhận dải IP Cloudflare
                                                   ├─ <public host> → web   127.0.0.1:3100
                                                   └─ <admin host>  → admin 127.0.0.1:4310
                                                                      /api/v1/admin/ → api 127.0.0.1:8090
                                                  network smart-life: web ─▶ api:8080 ─▶ db:5432
                                                  api ─ WireGuard 10.88.0.2 ─▶ 10.88.0.1:8000 ─┐ (khi bật semantic)
<media host> ─ R2 custom domain                                                                │
kira-24gb (Milan): smart-life-embedding ◀──────────────────────────────────────────────────────┘
                   + staging khi cần + Grafana/Loki/VictoriaMetrics (đã có)
contabo:           restic repo (SFTP, user slbackup)
```

## Việc chủ dự án cần làm (agent không làm thay)

1. **Tên thương hiệu và domain: chặn SL-05 và go-live** (§16.2). “Smart Life” trùng tên app của Tuya. Trong lúc chờ, plan dùng placeholder `smartlife.kira.id.vn`, `admin.smartlife.kira.id.vn`, `media.smartlife.kira.id.vn`. Code chỉ khai báo tên ở `lib/site.ts` và biến `SL_*_ORIGIN`, nên đổi tên chỉ đụng hai chỗ này. Khi đã chốt: tạo DNS proxied và Cloudflare Origin Certificate.
2. **Cloudflare Access** cho host admin: tạo một application, policy cho phép email của bạn.
3. **OCI security list.** Singapore: kiểm tra TCP 80/443 đã mở cho subnet chưa. Milan: mở UDP 51820 chỉ cho nguồn 161.118.217.195/32. Việc này chỉ cần khi bật semantic.
4. **R2:** bucket `smart-life-media`, token chỉ có quyền trên bucket đó, gắn custom domain cho media. Kiểm tra phí trước khi bật (§11.1).
5. **CI:** Docker Hub token và GitHub secrets cho Task 6.2. Key SSH deploy riêng cho từng VPS.
6. **Restic:** giữ bản offline của mật khẩu (§14.5).
7. **Bộ truy vấn:** gắn nhãn 100 truy vấn tiếng Việt (§8.4). Phần lexical dùng làm cổng go-live, phần hybrid dùng làm cổng bật semantic.
8. **Link và pháp lý:** tạo link affiliate bằng công cụ được phép. Kiểm tra pháp lý §13.7 và §13.9 trước go-live, trong đó có quyết định đồng ý đo lường ở §12.
9. **Tùy chọn:** nâng kira-app lên 3 OCPU. Chọn Java 21 hay 25 (§16.2, mặc định giữ 21).

## Global Constraints

- **Cấu trúc module.** Gốc là `smart-life/`, gồm `smart-life-api/`, `smart-life-web/`, `smart-life-admin/`, `infra/`, `docker-compose.yml`, `.env.example` (§6.1). Không sửa root compose, gateway, `kira-schema` hay `kira-affilate`. Container, volume, network, job, cache key và secret đều có prefix `smart-life`.
- **Java.** Java 21 + Spring Boot 3.5.16, package `com.kira.smartlife`. Image dùng Corretto **21.0.13.1.2** pin URL + SHA-256 cho AMD64/ARM64, có `-XX:-UseBASE64Intrinsics`, và phải qua `python3 scripts/check_java_image.py IMAGE`.
- **Frontend.** Angular **22.2.1**. Next.js và Node pin khi bootstrap. Mỗi frontend có lockfile riêng. TypeScript thụt 2 dấu cách.
- **PostgreSQL.** Bản 17, image `pgvector/pgvector` pin theo digest multi-arch. Extension: `vector`, `pg_trgm`, `unaccent`, `btree_gist`. Role: `sl_migrator`, `sl_app`, `sl_backup`.
- **Test.** Testcontainers với **cùng image đã pin**, không dùng H2. Đồng hồ cố định `2026-12-18T03:00:00Z`. Fixture lấy đúng §15.1, gồm cả sản phẩm 105 (chỉ có khoảng giá) và 106 (“Bàn gấp gỗ mini”).
- **Tiền.** DB lưu `bigint` VND, ≥ 0, giá không rõ là NULL. Java dùng `BigDecimal` scale 0 (CLAUDE.md), không float/double. JSON trả số nguyên.
- **Giá còn mới và khoảng giá.** Giá còn mới khi `checked_at ≥ asOf − SL_PRICE_MAX_AGE` (mặc định `PT24H`). Khoảng giá còn hạn khi `price_band_verified_at ≥ asOf − SL_PRICE_BAND_MAX_AGE` (mặc định `P30D`). Khoảng giá chỉ dùng khi không có giá còn mới, phải nằm trọn trong ngân sách, và không bao giờ chứng minh tình trạng còn hàng (§5.2.3).
- **`placement_key`.** Có đúng ba dạng: `article:{revisionId}:{blockId}:{position}`, `collection:{collectionId}:{rank}`, `product:{productId}` (§5.1). Hai dạng sau dùng campaign `DEFAULT`.
- **Quyền ở P0.** Ghi catalog/offer/link/khoảng giá/bộ sưu tập/CSV cần REVIEWER+. EDITOR chỉ soạn bài và upload media. Chưa có pending change.
- **Giá trên trang có cache.** Trang ISR không chứa số tiền hay khoảng giá. Trang sản phẩm và search là dynamic. Thẻ trong bài chỉ trỏ thẳng tới link affiliate khi link không có `ends_at` hoặc còn ≥ 24 giờ (§3.2, §10.1).
- **Thời gian.** Lưu `timestamptz`, xử lý UTC. Nhập và hiển thị theo `Asia/Ho_Chi_Minh`. Ngày báo cáo là khoảng nửa mở `[00:00, 00:00 ngày kế)`.
- **Lỗi.** Body luôn là `{status, code, message, fieldErrors, traceId}`. Mã: 428 / 412 / 409 / 422 / 410 / 429 kèm Retry-After / 503 theo §9.1.
- **Giới hạn.** Idempotency-Key giữ 24 giờ. Danh sách: `page` bắt đầu từ 0, `size` mặc định 20, tối đa 100. Search: mặc định 20, tối đa 50, mỗi nhóm ≤ 200 ứng viên. Cursor không trạng thái, hết hạn sau 15 phút (§8.3 F). Query dài tối đa 200 ký tự. Suggest cần ≥ 2 ký tự, `limit ≤ 8`.
- **Chuẩn hóa tiếng Việt.** NFC. Index cả `*_norm` (giữ dấu) lẫn `*_fold` (bỏ dấu, đ → d). Khớp theo từng token: token có dấu chỉ khớp token có dấu (§8.3 B).
- **Embedding.** `intfloat/multilingual-e5-small` pin revision, `model_key = e5-small-v1`, 384 chiều, prefix `query: ` / `passage: `, chuẩn hóa L2. RRF dùng `k = 60`. `SL_SEMANTIC_ENABLED=false` cho tới khi đạt cổng ở Task 4.6.
- **Webhook revalidate.** HMAC-SHA256, lệch đồng hồ tối đa 5 phút (§9.4).
- **Biến môi trường.** Đúng tên `SL_*` ở §14.1, cộng 4 biến plan bổ sung: `SL_EMBEDDING_QUERY_TIMEOUT`, `SL_AFFILIATE_ALLOWED_HOSTS`, `SL_BOOTSTRAP_EMAIL`, `SL_BOOTSTRAP_PASSWORD_FILE`. Secret đọc từ `*_FILE`. `SL_AFFILIATE_MODE=MANUAL`. Không truy cập MySQL của kira-affilate.
- **Câu công khai affiliate** dùng đúng văn bản: “Smart Life có thể nhận hoa hồng khi bạn mua qua liên kết trên trang này.” (đổi khi chốt tên thương hiệu). CTA có `rel="sponsored noopener"`.
- **UI.** Toàn bộ chữ trên UI là tiếng Việt. WCAG 2.2 AA, kiểm từ khổ 360 px.
- **Log.** Không log token, mật khẩu, cookie, Authorization, query thô hay URL affiliate đầy đủ.
- **Quy trình.** Chỉ verify module này. Không commit, push hay merge khi chủ dự án chưa cho phép.

## Review Focus

1. **Dấu tiếng Việt: NFD và các từ trùng khi bỏ dấu.** Input NFD (`bàn`) phải giống hệt NFC. Query có dấu “bạn gái” không được ra “Bàn gấp gỗ mini” (106). Query không dấu “ban gai” vẫn phải ra “bạn gái”. Test ở Task 4.1 và 4.3.
2. **Cách viết giá kiểu Việt.** `1,5 triệu`, `1.500.000đ`, `1tr5`, `1.5tr`, `500 nghìn/ngàn` parse đúng. “Trên” khác “từ”. `1m2` là kích thước. Test ở Task 4.1.
3. **Model chậm chứ không chết** (khi bật semantic). Search phải trả kết quả lexical trong < 600 ms với `degraded = true`. Test ở Task 4.6.
4. **Nửa đêm giờ VN.** Hẹn giờ 00:00 ngày 19/12 VN lưu thành `2026-12-18T17:00:00Z`. Báo cáo ngày 18/12 lấy `[17/12 17:00Z, 18/12 17:00Z)`. Test ở Task 3.3 và 6.1.
5. **Bão revalidate trên 1 OCPU.** Import 500 offer cùng thuộc một bài thì chỉ được bắn một webhook cho tag đó. Test ở Task 5.1.

---

## Thứ tự và phụ thuộc

```text
Phase 0  0.1 ; 0.3                          (xong trước 6.2)   ·  0.2 (trước 4.5)
SL-01    1.1 → 1.2 → 1.3 → 1.4 → 1.5
SL-02    2.1 → 2.2 → 2.3 → 2.4 ; 2.5 (sau 1.5)
SL-03    3.1 → 3.2 → 3.3 ; 3.4 (sau 2.2) → 3.6 ; 3.5a (sau 3.2) → 3.5b (sau 2.3–2.5)
SL-04    4.1 → 4.2 (sau 1.5, 3.4) → 4.3 → 4.4
SL-05    5.1 (sau 1.5, 3.6) → 5.2 → 5.3
SL-06    6.1 ; 6.2 (sau 0.1, 0.3) → 6.3 → 6.4 → 6.5 → 6.6 (go-live)
Sau go-live · Bật semantic:  0.2 → 4.5 → 4.6 (cổng §8.4)
```

**Lát demo đầu tiên (§16.1)** chỉ cần 1.1–1.5, 2.1–2.3, 3.1–3.4, 3.6, 4.1–4.3 và 5.1, thao tác bằng gọi API. Kịch bản: sản phẩm 2 biến thể → gắn vào bài → duyệt → bài có trong HTML → tìm không dấu “dưới 500k” → click đúng link → tắt offer → kiểm tra lại bài và kết quả search.

**Lệnh verify** (ghi vào `smart-life/AGENTS.override.md` ở Task 1.1):
- API: `cd smart-life/smart-life-api && ./mvnw.cmd test -Dtest=<Class>` (cần Docker cho Testcontainers)
- Web: `cd smart-life/smart-life-web && npx vitest run <file>`; E2E chạy `npx playwright test <spec>` trên stack compose dev
- Admin: `cd smart-life/smart-life-admin && npx ng test --watch=false --include=<spec>`
- Embedding: `cd smart-life/infra/embedding && python -m pytest -q`

---

## Phase 0 · Hạ tầng

### Task 0.1: Chuẩn bị kira-app (host, firewall, Nginx, TLS)

**Files:**
- Create: `smart-life/infra/host/prepare-kira-app.sh`, `smart-life/infra/nginx/smart-life.conf`

**Interfaces:**
- Produces: Nginx proxy tới `127.0.0.1:3100` (web), `127.0.0.1:4310` (admin), `127.0.0.1:8090` (api, chỉ cho `/api/v1/admin/`). `/internal/` luôn trả 404 ở mọi host.

- [ ] Viết `prepare-kira-app.sh` (chạy lại nhiều lần vẫn an toàn): tạo user `deploy` thuộc group docker, swapfile 4 GB với `vm.swappiness=10`, `apt install nginx restic rclone`, chạy script có sẵn `scripts/cloudflare-real-ip.sh`. iptables: 80/443 chỉ mở cho dải IP Cloudflare, chèn trước rule REJECT mặc định của image OCI.
- [ ] Viết `smart-life.conf`: server public và server admin dùng Origin CA cert, bật HSTS, `client_max_body_size 2m`, `location /internal/ { return 404; }`.
- [ ] Cloudflare Access chỉ là lớp ngoài, đăng nhập ứng dụng vẫn là lớp bảo vệ chính. Vì vậy origin không verify JWT của Access.
- [ ] Verify:
  - `nginx -t` pass.
  - Từ máy ngoài Cloudflare, `curl --resolve <public host>:443:161.118.217.195 https://<public host>/` bị từ chối hoặc timeout.
  - Đi qua Cloudflare thì nhận 502 (upstream chưa chạy). Host admin hiện trang đăng nhập của Access.
  - `ss -ltn` chỉ thấy 22/80/443 lắng nghe trên địa chỉ public.

### Task 0.2: WireGuard giữa kira-app và kira-24gb (trước khi bật semantic)

**Files:**
- Create: `smart-life/infra/wireguard/README.md` (template `wg0.conf` dùng placeholder, không chứa key)

**Interfaces:**
- Produces: `10.88.0.1` (kira-24gb) và `10.88.0.2` (kira-app). Task 4.5 bind embedding vào `10.88.0.1:8000`.

- [ ] Sinh key ngay trên từng host, private key không rời máy.
  - kira-24gb: `ListenPort 51820`, `AllowedIPs 10.88.0.2/32`.
  - kira-app: `Endpoint 129.152.4.85:51820`, `PersistentKeepalive 25`, `AllowedIPs 10.88.0.1/32`.
  - Bật `systemctl enable --now wg-quick@wg0` trên cả hai.
- [ ] iptables trên kira-24gb: UDP 51820 chỉ nhận từ 161.118.217.195, TCP 8000 chỉ nhận trên `wg0`.
- [ ] Verify: `sudo wg show` ở cả hai đầu có latest handshake < 2 phút. Từ kira-app, `ping -c3 10.88.0.1` thành công.

### Task 0.3: Kho backup trên contabo

**Files:**
- Create: `smart-life/infra/backup/README.md`

- [ ] Trên contabo: tạo user `slbackup` không có shell, cấu hình `Match User slbackup` với `ForceCommand internal-sftp` và `ChrootDirectory /srv/slbackup`, chỉ cho đăng nhập bằng key. Chạy `sshd -t` trước khi reload. Không đụng container kira-bank.
- [ ] Trên kira-app: `restic -r sftp:slbackup@169.58.57.21:/repo init`, mật khẩu để ở `/etc/smart-life/restic.pass` (quyền 0600).
- [ ] Verify: `restic -r … snapshots` trả exit 0. `ssh slbackup@169.58.57.21` không mở được shell.

---

## SL-01 · Nền tảng

### Task 1.1: Khung module, compose dev và quy tắc module

**Files:**
- Create: `smart-life/AGENTS.override.md`, `smart-life/.env.example`, `smart-life/.gitignore`, `smart-life/infra/db/init.sql`
- Modify: `smart-life/docker-compose.yml` (đang rỗng), `CLAUDE.md` (thêm một đoạn mô tả `smart-life`)

**Interfaces:**
- Produces: service `smart-life-db:5432` (database `smartlife`), `smart-life-api:8080`, `smart-life-web:3000`, `smart-life-admin:80`, và `smart-life-embedding:8000` (profile `semantic`); network `smart-life`; volume `smart-life-pgdata`, `smart-life-media`.

- [ ] Pin `pgvector/pgvector:<0.8.x>-pg17@sha256:<digest>`. `init.sql` tạo `sl_migrator`, `sl_app` (chỉ DML), `sl_backup` (chỉ đọc).
- [ ] `AGENTS.override.md` ghi phạm vi, lệnh verify ở trên, cấm truy cập DB của kira-affilate, cấm chạy test module khác.
- [ ] `.env.example` liệt kê đủ biến §14.1 và các biến plan bổ sung, giá trị là placeholder.
- [ ] Verify: `docker compose -f smart-life/docker-compose.yml up -d smart-life-db`, rồi `docker exec smart-life-db psql -U sl_migrator -d smartlife -c "select 1"` trả `1`.

### Task 1.2: API skeleton (config, readiness, định dạng lỗi, migration nền)

**Files:**
- Create: `smart-life/smart-life-api/pom.xml`, `mvnw`, `mvnw.cmd`, `.mvn/`, `Dockerfile`
- Create: `src/main/java/com/kira/smartlife/SmartLifeApplication.java`, `config/SlProperties.java`, `common/ApiError.java`, `common/DomainException.java`, `common/GlobalExceptionHandler.java`, `common/TraceIdFilter.java`, `health/EmbeddingHealthIndicator.java`
- Create: `src/main/resources/application.yml`, `db/migration/V1__foundation.sql`
- Test: `src/test/java/com/kira/smartlife/support/PostgresTestBase.java`, `config/SlPropertiesTest.java`, `health/ReadinessTest.java`, `common/ApiErrorTest.java`

**Interfaces:**
- Produces:
  - `record SlProperties(...)` bind từ `sl.*` (env `SL_*`), `@Validated`. Các trường: `publicOrigin`, `adminOrigin`, `mediaOrigin`, `apiInternalUrl`, `webInternalUrl`, `embeddingUrl`, `embeddingQueryTimeout` (mặc định `400ms`), `modelKey`, `modelDim`, `semanticEnabled` (mặc định false), `affiliateMode` (`MANUAL|ADAPTER`), `affiliateAllowedHosts`, `trackingEnabled`, `priceMaxAge` (`PT24H`), `priceBandMaxAge` (`P30D`), `jobConcurrency`, `revalidationSecretFile`.
  - `record ApiError(int status, String code, String message, List<FieldError> fieldErrors, String traceId)`; `DomainException(HttpStatus status, String code, String message)`.
  - `PostgresTestBase`: Testcontainers dùng image đã pin, chạy Flyway, cung cấp bean `Clock` cố định.
- `V1__foundation.sql`: tạo extension; các bảng `admin_user`, `spring_session` và `spring_session_attributes`, `audit_log`, `outbox_event`, `event_delivery`, `idempotency_record` (§7.2).

- [ ] Test `SlPropertiesTest`: `missingDbUrlFailsWithReadableMessage` (message chứa `SL_DB_URL`), `adapterSecretsNotRequiredInManualMode`, `embeddingUrlNotRequiredWhenSemanticDisabled`.
- [ ] Test `ReadinessTest.embeddingDownKeepsReadinessUp`: readiness trả 200 khi embedding chết, trả 503 khi DB chết.
- [ ] Test `ApiErrorTest.unexpectedErrorLeaksNothing`: body 500 có `code = "INTERNAL_ERROR"` và `traceId`, không chứa `Exception` hay `com.kira`.
- [ ] Viết code đến khi pass. Readiness chỉ gồm `db`. Actuator chạy ở port `8091`, bind 127.0.0.1.
- [ ] Verify: `./mvnw.cmd test` → BUILD SUCCESS. `docker build -t smart-life-api:local . && python3 ../../scripts/check_java_image.py smart-life-api:local` pass.

### Task 1.3: Identity (bootstrap, session, CSRF, RBAC)

**Files:**
- Create: `identity/SecurityConfig.java`, `identity/AuthController.java`, `identity/AdminUserRepository.java`, `identity/BootstrapAdminRunner.java`, `identity/LoginRateLimiter.java`, `identity/CurrentActor.java`, `identity/AdminUserController.java`
- Test: `identity/AuthFlowTest.java`, `identity/RbacTest.java`

**Interfaces:**
- Produces: role phân cấp `EDITOR < REVIEWER < ADMIN`; `@PreAuthorize("hasRole('REVIEWER')")`; `CurrentActor(long id, Role role)`; các endpoint `/api/v1/admin/auth/{csrf,login,logout,me}` và `PATCH /api/v1/admin/users/{id}`.
- Giá trị pin:
  - BCrypt cost 12.
  - Cookie `SL_ADMIN` host-only, Secure, HttpOnly, SameSite=Strict. Session hết hạn khi idle 30 phút, tối đa 12 giờ.
  - Bootstrap chỉ chạy khi `admin_user` rỗng, dùng `SL_BOOTSTRAP_EMAIL` và `SL_BOOTSTRAP_PASSWORD_FILE`.
  - Sai quá 5 lần trong 15 phút theo cặp (email, IP) thì trả 429. Thông báo chung: “Email hoặc mật khẩu không đúng.”

- [ ] Test `AuthFlowTest`: `loginWithoutCsrfIs403`, `loginRotatesSessionId`, `logoutRevokesServerSide`, `sixthFailedLoginIs429WithRetryAfter`, `wrongEmailAndWrongPasswordSameMessage`, `logsContainNoPasswordOrCookie`.
- [ ] Test `RbacTest`: `editorCannotCallReviewerEndpoint` (403), `roleChangeRevokesSessions` (AC19).
- [ ] Viết code đến khi pass. Rate limiter dùng Caffeine, ghi chú `// ponytail: bộ đếm trong process, chỉ đúng khi chạy 1 instance API`.
- [ ] Verify: `./mvnw.cmd test -Dtest='AuthFlowTest,RbacTest'`.

### Task 1.4: Optimistic lock và idempotency dùng chung

**Files:**
- Create: `common/ETags.java`, `common/IdempotencyService.java`
- Test: `common/IdempotencyServiceTest.java`, `common/IfMatchTest.java`

**Interfaces:**
- Produces:
  - `String ETags.of(long version)` trả `"\"7\""`. `long ETags.requireIfMatch(HttpServletRequest)` ném 428 `PRECONDITION_REQUIRED` khi thiếu header. Update `… WHERE id = ? AND version = ?` ảnh hưởng 0 dòng thì trả 412 `VERSION_CONFLICT`, body kèm bản hiện tại.
  - `<T> T IdempotencyService.run(String key, long actorId, String route, byte[] canonicalPayload, Supplier<T> action)`: TTL 24 giờ. Cùng key khác fingerprint trả 409 `IDEMPOTENCY_KEY_REUSED`. Kiểm tra key đã hoàn tất **trước** khi so If-Match.

- [ ] Test: `sameKeySamePayloadRunsActionOnce`, `sameKeyDifferentPayloadIs409`, `completedKeyReturnsFirstResultEvenAfterVersionMoved`, `missingIfMatchIs428`, `staleIfMatchIs412`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='IdempotencyServiceTest,IfMatchTest'`.

### Task 1.5: Outbox và delivery worker

**Files:**
- Create: `jobs/OutboxWriter.java`, `jobs/Consumer.java`, `jobs/DeliveryWorker.java`, `jobs/JobsAdminController.java`, `smart-life/infra/runbooks/jobs.md` (lệnh curl để xem và retry job, vì P0 chưa có màn Vận hành)
- Test: `jobs/DeliveryWorkerTest.java`

**Interfaces:**
- Produces:
  - `void OutboxWriter.append(String type, long aggregateId, long aggregateVersion, Object payload)` với `@Transactional(propagation = MANDATORY)`. Mỗi consumer đã đăng ký có một dòng `event_delivery`. Payload chỉ chứa ID và version.
  - `interface Consumer { String name(); Set<String> types(); void handle(OutboxEvent e) throws RetryableException, PermanentException; }`
  - Backoff `[10s, 1m, 5m, 30m, 2h]`, jitter ±20%, hết lượt thì `DEAD`. `PermanentException` chuyển `DEAD` ngay. Tôn trọng `retryAfter`.
  - `GET /api/v1/admin/jobs?state=`, `POST /api/v1/admin/jobs/{id}/retry` (ADMIN, cần Idempotency-Key).
- Claim: `FOR UPDATE SKIP LOCKED LIMIT :batch`, ghi `lease_token`, `lease_until = now() + 60s`, `attempts + 1`, rồi commit. Gọi consumer ở ngoài transaction. Ack bằng `WHERE id = ? AND lease_token = ?`.

- [ ] Test (AC18): `appendOutsideTransactionFails`, `twoWorkersNeverHandleSameDeliveryTwice`, `expiredLeaseIsReclaimed`, `staleLeaseAckIsIgnored`, `permanentErrorGoesDeadWithoutRetry`, `retryAfterIsRespected`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=DeliveryWorkerTest`.

---

## SL-02 · Catalog và affiliate

### Task 2.1: Schema catalog và affiliate

**Files:**
- Create: `db/migration/V2__catalog.sql`
- Test: `catalog/CatalogSchemaTest.java`

**Interfaces:**
- Produces: các bảng `category`, `product`, `variant`, `product_category`, `shop`, `offer`, `campaign` (seed `DEFAULT`), `affiliate_link`, `import_batch` theo §7.2. **Không** tạo `price_snapshot` (P2) và `pending_change` (P1).
- Ràng buộc pin:
  - `variant`:
    - unique `(id, product_id)` để làm composite FK; partial unique `(product_id) WHERE is_default`.
    - `price_band_min_vnd bigint`, `price_band_max_vnd bigint`, `price_band_verified_at timestamptz`.
    - CHECK cả ba cùng NULL hoặc cùng có; CHECK `0 ≤ min ≤ max`.
  - `offer.price_vnd bigint NULL CHECK (price_vnd >= 0)`; `price_basis` ∈ `STANDARD|VOUCHER|MEMBER|BUNDLE`.
  - `affiliate_link`:
    - `CHECK (url LIKE 'https://%')`.
    - `EXCLUDE USING gist (offer_id WITH =, campaign_id WITH =, tstzrange(starts_at, coalesce(ends_at, 'infinity')) WITH &&) WHERE (state = 'ACTIVE')`.
  - `campaign`: `CHECK (ends_at IS NULL OR ends_at > starts_at)`.

- [ ] Test: `overlappingActiveLinksForSameOfferCampaignRejected`, `adjacentIntervalsAllowed`, `secondDefaultVariantRejected`, `negativePriceRejected`, `nullPriceAllowed`, `httpLinkRejected`, `modelCodeMayRepeatAcrossBrands`, `partialPriceBandRejected`, `bandMinAboveMaxRejected`.
- [ ] Viết migration đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=CatalogSchemaTest`.

### Task 2.2: Chính sách chọn offer duy nhất, gồm cả khoảng giá (§5.2)

**Files:**
- Create: `catalog/OfferEligibility.java`, `catalog/EligibilityFilter.java`, `catalog/BestOffer.java`
- Test: `catalog/OfferEligibilityTest.java`, `src/test/resources/fixtures/core.sql` (§15.1: sản phẩm 101–106, G304, G3040, một link hết hạn)

**Interfaces:**
- Produces:
  - `record EligibilityFilter(Long lockedVariantId, Map<String,String> variantAttrs, BigDecimal minPrice, boolean minExclusive, BigDecimal maxPrice, boolean maxExclusive, boolean inStock, Instant asOf, long campaignId)`
  - `record PriceBand(BigDecimal minVnd, BigDecimal maxVnd, Instant verifiedAt)`
  - `record BestOffer(long productId, long variantId, Long offerId, BigDecimal priceVnd, Instant priceCheckedAt, PriceBand priceBand, MatchedBy matchedBy, Long linkId, String affiliateUrl, Instant linkEndsAt, CtaMode ctaMode)`
    - `enum MatchedBy { PRICE, BAND, NONE }`, `enum CtaMode { BUY, VIEW_PRICE, NONE }`.
    - `priceVnd` là null khi giá stale hoặc không rõ.
    - `priceBand` chỉ có giá trị khi còn hạn.
  - `SqlFragment OfferEligibility.lateral(EligibilityFilter f)`: **nguồn duy nhất** cho thẻ sản phẩm, trang sản phẩm và search.
  - `Optional<BestOffer> OfferEligibility.best(long productId, EligibilityFilter f)`
- Luật:
  - Ràng buộc giá được thỏa khi **(a)** variant có offer với giá còn mới, `price_basis = 'STANDARD'`, thỏa khoảng; **hoặc (b)** variant không có giá còn mới nào và khoảng giá còn hạn **nằm trọn** trong ngân sách. Ví dụ “dưới X” cần `band_max < X`; “trên X” cần `band_min > X`.
  - `inStock` luôn đòi stock còn mới trên chính variant đó.
  - Thứ tự ưu tiên: giá → `checked_at DESC` → `offer.id`.

- [ ] Test (AC07, AC08):
  - `underFiveHundredKExclusiveInStock` → `{101}`; `atMostFiveHundredKInStock` → `{101, 102}`; `product103And104NeverMatchInStockFilters`
  - `under500kWithoutStockIncludes105ByBand` → 105 có `matchedBy = BAND`, `priceVnd = null`
  - `bandNotUsedWhenFreshPriceExists`, `bandPartlyAboveBudgetRejected` (khoảng 450–550k không thỏa “dưới 500k”), `expiredBandIgnored` (kiểm hơn 30 ngày trước)
  - `bandNeverSatisfiesInStock`
  - `whiteInStockUnder500kExcludes103`, `bandOfOneVariantNeverCombinedWithLinkOfAnother`
  - `staleOfferWithoutPriceFilterShowsViewPrice` (104), `expiredLinkGivesCtaNone`, `voucherPriceIgnoredForPriceFilter`, `lockedVariantNeverSwapped`, `tieBreakPriceThenFreshnessThenId`
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=OfferEligibilityTest`.

### Task 2.3: Admin catalog, link, kích hoạt/vô hiệu hóa

**Files:**
- Create: `catalog/admin/CategoryAdminController.java`, `ProductAdminController.java`, `VariantAdminController.java`, `OfferAdminController.java`, `affiliate/LinkService.java`, `affiliate/LinkAdminController.java`, `audit/AuditLog.java`
- Test: `catalog/CatalogAdminTest.java`, `affiliate/LinkReplaceTest.java`, `catalog/CategoryTreeTest.java`

**Interfaces:**
- Consumes: `IdempotencyService`, `ETags` (1.4); `OutboxWriter` (1.5)
- Produces:
  - `/api/v1/admin/{categories,products,variants,offers,links,campaigns}`: EDITOR+ được đọc, **REVIEWER+ mới được ghi**. Mỗi resource có DTO riêng, ghi cần If-Match.
  - `POST …/{id}/activate` và `…/deactivate` (REVIEWER).
  - Variant DTO có `priceBand {minVnd, maxVnd, verifiedAt}`. Khi gửi band mà không gửi `verifiedAt`, server đặt `verifiedAt = now`.
  - Outbox: `PRODUCT_CHANGED`, `OFFER_CHANGED`, `LINK_CHANGED`, `CAMPAIGN_CHANGED`, payload `{aggregateId, version}`.
  - `AffiliateLink LinkService.replace(long offerId, long campaignId, String newUrl, Instant startsAt, long actorId)`: khóa dòng cha, đặt `ends_at = startsAt` cho link cũ, chèn `seq + 1`. Audit và outbox nằm trong cùng transaction.

- [ ] Test: `editorCatalogWriteIs403` (AC05), `staleIfMatchIs412`, `dtoCannotSetApprovedByOrState` (400), `bandUpdateIsAudited`, `replaceLinkClosesOldOpensNewAtomically` (AC11: audit giữ cả URL cũ và mới, `outbound_event` không bị đổi), `deactivateEmitsOutboxEvent`, `CategoryTreeTest.cycleRejected`, `CategoryTreeTest.depthOverThreeRejected`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='CatalogAdminTest,LinkReplaceTest,CategoryTreeTest'`.

### Task 2.4: Nhập CSV (dry-run rồi commit)

**Files:**
- Create: `affiliate/csv/CsvImportService.java`, `affiliate/csv/ImportController.java`, `common/CsvExport.java`
- Test: `affiliate/csv/CsvImportTest.java`, `src/test/resources/fixtures/import-ok.csv`, `import-bad.csv`

**Interfaces:**
- Produces:
  - `POST /api/v1/admin/imports/preview` (EDITOR+, multipart ≤ 2 MB) trả `{batchId, fileHash, diff: [{line, action: CREATE|UPDATE|NOOP}], errors: [{line, field, code}]}`.
  - `POST /api/v1/admin/imports/{id}/commit` (REVIEWER, cần Idempotency-Key).
  - `CsvExport.cell(String)`: thêm tiền tố `'` cho ô bắt đầu bằng `= + - @ \t \r`. Task 6.1 dùng lại hàm này.
- Giá trị pin (§5.3):
  - Header đúng nguyên văn: `external_ref,product_slug,variant_code,shop_ref,offer_ref,price_vnd,checked_at,stock,affiliate_url,campaign_code,expires_at`.
  - UTF-8, chấp nhận BOM. Cột định danh là chuỗi. Ngày ISO-8601 bắt buộc có offset. Giá là số nguyên.
  - Host trong `SL_AFFILIATE_ALLOWED_HOSTS`, mặc định `shopee.vn,s.shopee.vn` (xác minh bằng link thật trước go-live).
  - Có dòng lỗi thì không ghi dòng nào. Import lại cùng `(source, external_ref)` thì cập nhật, không tạo bản trùng.

- [ ] Test (AC16): `reimportSameFileCreatesNoDuplicates`, `nonAllowlistedHostIsLineError`, `httpUrlIsLineError`, `missingOffsetIsLineError`, `oneBadLineRejectsWholeBatch`, `leadingZeroRefsPreserved`, `exportNeutralizesFormulas`, `commitTwiceSameKeyAppliesOnce`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=CsvImportTest`.

### Task 2.5: Media (dev dùng local, prod dùng R2)

**Files:**
- Create: `db/migration/V3__media.sql` (`media_asset`, `media_usage`), `media/MediaStore.java` (interface), `media/LocalMediaStore.java`, `media/R2MediaStore.java`, `media/ImageProcessor.java`, `media/MediaService.java`, `media/MediaController.java`
- Modify: `smart-life-api/Dockerfile` (thêm `libvips-tools`)
- Test: `media/MediaServiceTest.java`, `src/test/resources/fixtures/media/`

**Interfaces:**
- Produces:
  - `POST /api/v1/admin/media/uploads` trả `{assetId, uploadUrl, objectKey}`. `uploadUrl` là presigned PUT có hạn 10 phút, trỏ vào `tmp/`.
  - `POST /api/v1/admin/media/{id}/complete`: kiểm tra, re-encode, chuyển sang `READY`.
  - Key public `public/{yyyy}/{MM}/{sha256}-{width}.webp`, các chiều rộng 480/768/1200 (chỉ sinh khi ≤ ảnh gốc). Bản gốc lưu ở `originals/`.
  - Xóa asset đang được dùng trả 409 `MEDIA_IN_USE`. ADMIN có `POST …/{id}/revoke` cho gỡ khẩn.
- Giới hạn: ≤ 15 MB, ≤ 40 MP. Magic bytes ∈ jpeg/png/webp. Bắt buộc khai báo quyền sử dụng. Re-encode bằng vips, bỏ toàn bộ metadata. **Không** quét virus (§11.1).

- [ ] Test: `textFileRenamedJpgRejected` (AC16), `svgRejected`, `gpsExifRemovedAfterProcessing`, `smallOriginalProducesOnlyFittingWidths`, `deleteWhileReferencedIs409`, `assetWithoutRightsCannotBecomeReady`.
- [ ] Viết code đến khi pass. Ghi chú `// ponytail: gọi CLI vips ngay trong process API; tách sang worker nếu tranh CPU với request`.
- [ ] Verify: `./mvnw.cmd test -Dtest=MediaServiceTest`.

---

## SL-03 · Nội dung

### Task 3.1: Schema biên tập, tác giả, block schema và slug

**Files:**
- Create: `db/migration/V4__editorial.sql` (`author_profile`, `article`, `article_revision` có cột `review_checklist jsonb`, `content_category`, `placement`, `collection`, `collection_item`, `slug_redirect`), `editorial/blocks/Block.java` và các record con, `editorial/blocks/BlockValidator.java`, `editorial/SlugService.java`
- Test: `editorial/blocks/BlockValidatorTest.java`, `editorial/SlugServiceTest.java`, `editorial/EditorialSchemaTest.java`

**Interfaces:**
- Produces:
  - `sealed interface Block permits Paragraph, Heading, ListBlock, Table, Image, Video, Faq, Citation, ProductRef, CollectionRef, Checklist`
  - `record ProductRef(String blockId, long productId, Long variantId, Selection selection /*BEST_ELIGIBLE|LOCKED*/, String note)`
  - `List<Block> BlockValidator.parse(JsonNode blocksJson)`: lỗi trả 422 với `fieldErrors` dạng `blocks[i].<field>`.
  - `String SlugService.slugify(String title)`, `String SlugService.uniqueSlug(String entityType, String title)`
  - `author_profile(id, admin_user_id NULL UNIQUE, slug UNIQUE, display_name, bio, avatar_media_id NULL)`; `article.author_id` trỏ tới `author_profile`.
- Paragraph chỉ cho inline `bold`, `italic` và `link` (https hoặc path nội bộ). Video chỉ nhận `youtube`, ID khớp `^[A-Za-z0-9_-]{11}$`.

- [ ] Test `BlockValidatorTest`: `scriptOrIframeContentRejected`, `unknownBlockTypeRejected`, `productRefVariantMustBelongToProduct`, `videoNonAllowlistedProviderRejected`.
- [ ] Test `SlugServiceTest`: `"Đèn bàn LED chống cận"` → `"den-ban-led-chong-can"`, `"Bàn phím   cơ!!"` → `"ban-phim-co"`, slug trùng sinh `"den-ban-2"`, tiêu đề NFD ra cùng slug với bản NFC.
- [ ] Test `EditorialSchemaTest.placementVariantMustBelongToProduct` (composite FK).
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='BlockValidatorTest,SlugServiceTest,EditorialSchemaTest'`.

### Task 3.2: Workflow, checklist duyệt, transaction xuất bản, bộ sưu tập

**Files:**
- Create: `editorial/ArticleWorkflow.java`, `editorial/ArticleService.java`, `editorial/admin/ArticleAdminController.java`, `editorial/admin/CollectionAdminController.java`, `editorial/admin/AuthorAdminController.java`
- Test: `editorial/ArticleWorkflowTest.java`, `editorial/PublishTest.java`, `editorial/CollectionAdminTest.java`

**Interfaces:**
- Consumes: `IdempotencyService`, `ETags`, `OutboxWriter`, `BlockValidator`
- Produces:
  - Trạng thái `DRAFT, IN_REVIEW, APPROVED, SCHEDULED, PUBLISHED, UNPUBLISHED, ARCHIVED`, chuyển theo sơ đồ §4.2.
  - `POST /api/v1/admin/articles/{id}/{action}`, action ∈ `approve|reject|schedule|cancel-schedule|publish|unpublish|restore|archive`. Body `{revisionId, reason?, checklist?}` kèm If-Match.
    - `approve` bắt buộc `checklist` chứa đủ 5 mã `INTENT_SOURCES`, `EXPERIENCE_RIGHTS`, `SEO_PRICE`, `DISCLOSURE_LINK`, `USEFUL_WITHOUT_CTA` (§4.3). Thiếu mã nào trả 409 `REVIEW_CHECKLIST_INCOMPLETE`.
    - `unpublish` bắt buộc `reason`.
  - `PublishResult ArticleService.publish(long articleId, long revisionId, long expectedVersion, CurrentActor actor)` trả `{articleId, revisionId, version, publishedAt, propagationStatus}`. Controller và scheduler đều gọi hàm này.
  - Outbox: `ARTICLE_PUBLISHED`, `ARTICLE_UNPUBLISHED`, `ARTICLE_ARCHIVED`, `COLLECTION_CHANGED`.
  - `/api/v1/admin/collections` (REVIEWER+ ghi): mỗi item bắt buộc có `reason`, `rank` unique trong collection. `/api/v1/admin/authors` (ADMIN).
  - PATCH lên bài PUBLISHED sinh revision DRAFT mới. Nội dung revision APPROVED không bao giờ đổi.

- [ ] Test (AC03: `concurrentSaveSecondGets412`; AC04: `publishSameKeyTwiceOnePublishOneEventSet`, `sameKeyDifferentPayloadIs409`; AC05: các test còn lại): `publishUnapprovedIs409RevisionNotApproved` (body khớp §9.3), `editorPublishIs403`, `approveWithoutFullChecklistIs409`, `checklistStoredWithReviewerAndTime`.
- [ ] Test: `approvedRevisionContentImmutable`, `patchOnPublishedCreatesNewDraftRevision`, `publishWithoutPrimaryCategoryIs409`, `unpublishedArticleGoneFromPublicBeforeOutboxRuns`.
- [ ] Test `CollectionAdminTest`: `itemWithoutReasonRejected`, `duplicateRankRejected`, `editorWriteIs403`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='ArticleWorkflowTest,PublishTest,CollectionAdminTest'`.

### Task 3.3: Scheduler

**Files:**
- Create: `editorial/PublishScheduler.java`
- Test: `editorial/PublishSchedulerTest.java`

**Interfaces:**
- Consumes: `ArticleService.publish(...)` (3.2)
- Produces: job chạy mỗi phút, claim theo khóa `(article_id, revision_id, scheduled_at)`. `scheduledAt` nhận dạng ISO có offset, lưu UTC. Hủy lịch hoặc có revision mới thì lịch cũ mất hiệu lực.

- [ ] Test: `twoSchedulerInstancesPublishOnce` (AC18), `cancelledScheduleDoesNotPublish`, `newRevisionInvalidatesOldSchedule`, `vnMidnightStoredAsPreviousDay1700Z` (Review Focus 4).
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=PublishSchedulerTest`.

### Task 3.4: Public read API

**Files:**
- Create: `publishing/PublicController.java`, `publishing/ArticlePageAssembler.java`, `publishing/IndexPolicy.java`, `publishing/dto/*.java`, `editorial/admin/PreviewController.java`
- Test: `publishing/PublicApiTest.java`, `publishing/IndexPolicyTest.java`

**Interfaces:**
- Consumes: `OfferEligibility.best` (2.2), các kiểu `Block` (3.1)
- Produces (base `/api/v1/public`): `home`, `categories/{slug}?page&size`, `articles/{slug}`, `products/{slug}?variant`, `collections/{slug}`, `authors`.
  - Article DTO: `{id, slug, revisionId, title, summary, author{slug, displayName, bio}, publishedAt, updatedAt, seo{title, description, canonicalPath, ogImage}, breadcrumb[], blocks[], related[], cacheTags[]}`.
    - Block `ProductRef` được resolve thành `card{productId, slug, name, variantLabel, image, reason, limitation, ctaMode, affiliateUrl, linkEndsAt, placementKey}`. Card **không có** trường giá.
    - Product DTO thì có `priceVnd`, `priceCheckedAt`, `priceBand`.
  - `boolean IndexPolicy.categoryIndexable(long categoryId)`: ≥ 3 bài đã xuất bản.
  - `boolean IndexPolicy.productIndexable(long productId)`: phần viết riêng ≥ 150 từ, thông số đã xác minh, và ≥ 1 bài đã xuất bản tham chiếu (§10.3). Category DTO và product DTO có trường `indexable`.
  - Trạng thái HTTP: slug cũ trả **308** với `{redirectPath}`; bài `UNPUBLISHED` trả 404; bài `ARCHIVED` trả **410**.
  - Response public có `Cache-Control: no-store`.
  - Preview admin trả `private, no-store` và `X-Robots-Tag: noindex`.
- Nạp theo lô bằng `WHERE id = ANY(:ids)`. Lỗi phần related thì vẫn trả nội dung chính.

- [ ] Test `PublicApiTest`: `draftArticle303Is404`, `previewRequiresSessionAndIsNoStoreNoindex` (AC02), `archivedIs410UnpublishedIs404` (AC13), `articleCardHasNoPriceFields`, `productDtoShowsBandWhenNoFreshPrice` (105), `relatedFailureStillReturnsMainContent`, `publicDtoHasNoInternalFields` (không có `commission`, `notes`, `embedding`, `approvedBy`, email tác giả), `oldSlugReturns308WithRedirectPath`.
- [ ] Test `IndexPolicyTest`: `categoryWithTwoArticlesNotIndexable`, `productWithoutArticleReferenceNotIndexable`, `productWithShortEditorialTextNotIndexable`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='PublicApiTest,IndexPolicyTest'`.

### Task 3.5a: Back Office, phần khung, đăng nhập, nội dung, danh mục và bộ sưu tập

Trước khi làm UI, chạy `ui-consistency:finding-patterns` trên `kira-memory-ui` và `kira-affilate-ui` (Angular 22.2.1), rồi đi theo chuỗi `ui-consistency:planning → implementing → verifying`.

**Files:**
- Create: `smart-life/smart-life-admin/` (Angular 22.2.1, standalone, signals), `src/app/core/api.ts`, `src/app/core/auth.ts`, `src/app/pages/login/`, `src/app/pages/articles/` (danh sách, block editor, preview 360/1280, nút workflow, hộp checklist khi approve), `src/app/pages/categories/`, `src/app/pages/collections/`, `src/app/shared/conflict-dialog/`, `nginx.conf` (file tĩnh, SPA fallback), `Dockerfile`
- Test: `core/api.spec.ts`, `shared/conflict-dialog/conflict-dialog.spec.ts`, `pages/articles/schedule.spec.ts`, `pages/articles/approve.spec.ts`

**Interfaces:**
- Consumes: route auth (1.3), article/collection/preview (3.2, 3.4), category (2.3)
- Produces: `ApiClient` dùng `withCredentials`, gửi `X-XSRF-TOKEN`, gắn If-Match từ ETag lần đọc gần nhất, sinh Idempotency-Key một lần cho mỗi cú bấm và giữ nguyên khi retry.
- Không làm màn Tổng quan, Báo cáo, Vận hành (§4.1, P1).

- [ ] Test: `sendsIfMatchFromLastEtag`, `reusesIdempotencyKeyOnRetryOfSameClick`, `conflict412ShowsServerVersion` (“Bài đã được người khác sửa”), `scheduleVnMidnightSendsUtc`, `approveDisabledUntilAllChecklistItemsTicked`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `npx ng test --watch=false`. Kiểm runtime bằng `ui-consistency:verifying`, chụp màn hình ở 360 px và 1280 px.

### Task 3.5b: Back Office, phần catalog, affiliate, import, media và synonym

**Files:**
- Create: `src/app/pages/catalog/` (sản phẩm, biến thể có ô khoảng giá, offer, link), `src/app/pages/imports/` (bảng diff preview → commit), `src/app/pages/media/` (presigned PUT → complete), `src/app/pages/synonyms/` (danh sách, đổi trạng thái)
- Test: `pages/imports/imports.spec.ts`, `pages/media/upload.spec.ts`, `pages/catalog/variant-band.spec.ts`

**Interfaces:**
- Consumes: route ở Task 2.3, 2.4, 2.5, 4.4

- [ ] Test: `previewErrorsBlockCommitButton`, `commitSendsIdempotencyKey`, `uploadCallsCompleteAfterPut`, `bandMinAboveMaxShowsError`, `bandShowsVerifiedDateInVnTime`, `secretFieldsNeverRenderedAfterSave`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `npx ng test --watch=false`, rồi chạy `ui-consistency:verifying`.

### Task 3.6: Web public (Next.js)

Hướng giao diện: chạy `frontend-design` trước, rồi đi theo chuỗi ui-consistency như Task 3.5a.

**Files:**
- Create: `smart-life/smart-life-web/` (output `standalone`, `images.unoptimized: true`)
- Create:
  - Cấu hình: `lib/site.ts` (tên thương hiệu, câu công khai affiliate, email liên hệ: chỉ khai báo ở đây), `next.config.ts` (CSP §13.4; frame chỉ cho `youtube-nocookie.com`), `app/robots.ts`
  - Route: `app/page.tsx`, `app/chu-de/[slug]/page.tsx`, `app/bai-viet/[slug]/page.tsx`, `app/san-pham/[slug]/page.tsx` (dynamic), `app/bo-suu-tap/[slug]/page.tsx`, `app/(static)/{gioi-thieu,bien-tap,tiep-thi-lien-ket,quyen-rieng-tu,lien-he}/page.tsx`
  - Thư viện và component: `lib/api.ts`, `lib/seo.ts`, `components/ProductCard.tsx`, `components/PriceBox.tsx`, `components/blocks/*`, `Dockerfile`
- Test: `lib/seo.test.ts`, `components/ProductCard.test.tsx`, `components/PriceBox.test.tsx`, `e2e/ac01-no-js.spec.ts`, `e2e/ac14-api-down.spec.ts`, `e2e/ac21-mobile.spec.ts`

**Interfaces:**
- Consumes: Public API (3.4)
- Produces:
  - Cache tag `sl:home`, `sl:category-slug:{slug}`, `sl:article-slug:{slug}`, `sl:collection-slug:{slug}` (tag của `fetch` phải biết trước khi gọi API, lúc đó web mới có slug, chưa có id; Task 5.1 gửi tag theo slug, kể cả slug cũ khi đổi slug). Revalidate: home 600 s, category 1800 s, article 86400 s, collection 3600 s. Trang sản phẩm `dynamic = 'force-dynamic'`.
  - `<meta name="sl-revision" content="{revisionId}">` trên trang bài (Task 5.1 dùng).
  - `robots`: `noindex, follow` khi DTO có `indexable = false`.
- Hiển thị:
  - `ProductCard` không bao giờ hiện số tiền. CTA trỏ thẳng affiliate khi `linkEndsAt` null hoặc ≥ lúc render + 24 giờ; nếu không, trỏ `/san-pham/{slug}`.
  - `PriceBox` (chỉ trên trang sản phẩm):
    - Có giá còn mới: “459.000đ · cập nhật HH:mm dd/MM”.
    - Không có giá nhưng có khoảng giá: “Tầm giá 350.000–420.000đ · kiểm dd/MM”.
    - Không có cả hai: “Xem giá trên Shopee”.
  - JSON-LD: Article, BreadcrumbList, Organization. Product/Offer **chỉ** trên trang sản phẩm, chỉ khi có giá còn mới; không bao giờ lấy giá từ khoảng giá.
  - `/bien-tap` liệt kê hồ sơ tác giả (anchor `#{authorSlug}`). Bài viết link tới đó. `/lien-he` dùng `mailto:`, không có form.
- Trạng thái HTTP: API 404 thì `notFound()`; API 410 thì trả 410; API timeout hoặc 5xx mà không có cache thì 503 kèm `Retry-After`; API 308 thì `permanentRedirect(redirectPath)`.
- Canonical tuyệt đối, bỏ `utm_*`. JSON-LD escape `<`. Câu công khai affiliate đứng trước link thương mại đầu tiên. Video là facade, chỉ nạp player sau khi bấm.

- [ ] Test `seo.test.ts`: `canonicalStripsUtm`, `jsonLdEscapesScriptClose`, `noOfferJsonLdFromBand`.
- [ ] Test `ProductCard.test.tsx`: `cardNeverRendersPriceDigits`, `linkEndingWithin24hFallsBackToProductPage`, `sponsoredRelOnAffiliateCta`, `outOfStockHidesCta`.
- [ ] Test `PriceBox.test.tsx`: `freshPriceWithVnTime`, `bandLabelWhenNoFreshPrice`, `viewPriceWhenNeither`.
- [ ] Test `ac01-no-js.spec.ts` (AC01): tắt JS, bài 301 có H1, câu công khai, canonical tuyệt đối, `a[rel~=sponsored]` đúng URL, không có chuỗi `đ` dạng giá trong thẻ. Trang sản phẩm không đủ điều kiện có `noindex, follow`.
- [ ] Test `ac14-api-down.spec.ts` (AC14): API 5xx khi chưa có cache thì trả 503. Giá hết hạn trên trang sản phẩm không hiện “459.000đ”.
- [ ] Test `ac21-mobile.spec.ts` (AC21): ở 360 px, `scrollWidth ≤ 360`; Tab tới được CTA và có focus nhìn thấy.
- [ ] Viết code đến khi pass.
- [ ] Verify: `npx vitest run && npx playwright test e2e/ac01-no-js.spec.ts e2e/ac14-api-down.spec.ts e2e/ac21-mobile.spec.ts`, rồi chạy `ui-consistency:verifying`.

---

## SL-04 · Discovery (go-live: từ khóa + synonym)

### Task 4.1: Chuẩn hóa tiếng Việt và parser truy vấn

**Files:**
- Create: `discovery/VnNormalizer.java`, `discovery/QueryParser.java`, `discovery/ParsedQuery.java`
- Test: `discovery/VnNormalizerTest.java`, `discovery/QueryParserTest.java` (parameterized)

**Interfaces:**
- Produces:
  - `VnNormalizer.VERSION = "vn-norm-1"`.
  - `String normalize(String)`: NFC, lowercase, gộp khoảng trắng, giữ token như `usb-c`, `g304`.
  - `String fold(String)`: bỏ dấu, `đ` → `d`.
  - `boolean hasDiacritics(String token)`.
  - `String toLexicalToken(String token)`: trả `token` nếu có dấu, ngược lại trả `fold(token)`.
  - `record ParsedQuery(String rawTrimmed, List<String> lexicalTokens, String semanticText, BigDecimal minPrice, boolean minExclusive, BigDecimal maxPrice, boolean maxExclusive, BigDecimal softPrice, List<String> modelCodes, Set<Intent> intents, List<String> notes)`
  - `ParsedQuery QueryParser.parse(String q)`: dài hơn 200 ký tự trả 400 `QUERY_TOO_LONG`; `min > max` trả 422 `INVALID_PRICE_RANGE`.

- [ ] Test `VnNormalizerTest`: `fold("bàn phím cơ") == "ban phim co"`, `fold("Đèn") == "den"`, NFD `"bàn phím"` ra đúng chuỗi NFC, `toLexicalToken("bạn") == "bạn"`, `toLexicalToken("ban") == "ban"`.
- [ ] Test `QueryParserTest`, lấy từ §8.1:
  - `"quà cho bạn gái thích công nghệ dưới 500k"` → `maxPrice = 500000`, `maxExclusive = true`, `intents ∋ GIFT`, `lexicalTokens` không còn “dưới 500k”
  - `"tai nghe từ 300k đến 1,5 triệu"` → `300000..1500000`, cả hai mốc đều tính
  - `"tai nghe trên 300k"` → `minPrice = 300000`, `minExclusive = true`
  - `"quạt không quá 500.000đ"` → `maxPrice = 500000`, `maxExclusive = false`
  - `"khoảng 500k"` → `softPrice = 500000`, không có `maxPrice`
  - `"Logitech G304"` → `modelCodes = ["g304"]`; `"bàn dài 1m2 sâu 60 cm"` → không có giá, `notes ∋ "DIMENSION_HINT"`
  - `"1.5tr"`, `"1,5tr"`, `"1tr5"`, `"1.500.000"` → 1500000; `"500 nghìn"` và `"500 ngàn"` → 500000
  - `"từ 2 triệu đến 1 triệu"` → 422; chuỗi 201 ký tự → 400
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='VnNormalizerTest,QueryParserTest'`.

### Task 4.2: Index từ khóa (search_document)

**Files:**
- Create: `db/migration/V6__search.sql` (`search_document` theo DDL §7.3 v1.1 với `*_norm`/`*_fold`). `synonym_rule` đã có ở `V5__synonym.sql` (làm sớm trong 3.5b); đổi `term_norm` sang bộ chuẩn hóa của 4.1., `discovery/index/SearchDocumentProjector.java`, `discovery/index/LexicalIndexConsumer.java`, `discovery/index/ReconciliationJob.java`
- Test: `discovery/index/IndexingTest.java`

**Interfaces:**
- Consumes: `OutboxWriter`/`Consumer` (1.5), `VnNormalizer` (4.1)
- Produces:
  - Projection cho PRODUCT, ARTICLE, COLLECTION đang công khai. `title_norm = normalize(title)`, `title_fold = fold(title_norm)`, tương tự cho body.
  - `content_hash = sha256(VnNormalizer.VERSION + "|" + semantic_text)`.
  - Chỉ ghi khi `source_version` mới hơn.
  - Reconciliation chạy hằng đêm, tìm document thiếu và document mồ côi.
- Không index giá, URL hay hoa hồng.

- [ ] Test: `projectionStoresAccentedAndFolded`, `outOfOrderEventsKeepNewestVersion`, `priceChangeDoesNotTouchDocument`, `unpublishSetsIsPublicFalse`, `reconciliationFindsMissingAndOrphanDocs`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest=IndexingTest`.

### Task 4.3: API search và suggest (lexical)

**Files:**
- Create: `discovery/search/SearchService.java`, `discovery/search/LexicalRetriever.java`, `discovery/search/CursorCodec.java`, `discovery/search/SearchController.java`
- Test: `discovery/search/CursorCodecTest.java`, `discovery/search/SearchApiTest.java`

**Interfaces:**
- Consumes: `QueryParser` (4.1); `OfferEligibility.lateral` (2.2); `search_document`, `synonym_rule` (4.2)
- Produces:
  - `GET /api/v1/public/search`: tham số và response đúng §9.1/§9.2 v1.1, gồm `minExclusive`, item có `priceBand` khi khớp bằng khoảng giá. `reasonCodes` ⊂ `{EXACT_MODEL, TITLE_MATCH, WITHIN_BUDGET, WITHIN_BUDGET_BAND, IN_STOCK, SEMANTIC_MATCH}`.
  - `GET /api/v1/public/suggest?q&limit`: prefix trên `title_fold`, mã và brand của nội dung công khai, cộng synonym ACTIVE. Không đọc log, không gọi embedding.
  - Thứ tự lexical: exact mã/brand → FTS `ts_rank` (tsquery dựng từ `lexicalTokens` qua `to_tsquery('simple', :q)` với input đã bind, thêm synonym ACTIVE mở rộng một bước) → trigram trên `title_fold` khi FTS thiếu.
  - Sort giá: giá còn mới, nếu không có thì `price_band_min`, NULL xếp cuối, tie-break ID.
  - `CursorCodec`: base64url của `queryHash|filterHash|sort|offset|issuedAt` + HMAC-SHA256. Sai query/filter trả 400 `CURSOR_MISMATCH`. Quá 15 phút trả 410 `CURSOR_EXPIRED`. Không có snapshot phía server.
  - `SearchService` để sẵn chỗ gộp danh sách ứng viên, Task 4.6 cắm nhánh semantic + RRF vào đó.

- [ ] Test `SearchApiTest`:
  - (AC06) `noAccentFindsAccented`, `exactG304BeatsG3040`, `typoFallsBackToTrigram`
  - (AC06, Review Focus 1) `accentedBanGaiDoesNotMatch106`, `unaccentedBanGaiStillFindsBanGai`
  - (AC07, AC08) `under500kVsAtMost500kInStock`, `under500kWithoutStockIncludes105WithBandReason`, `whiteInStockUnder500k`, `articlesNeverInPriceFilteredGroup`
  - `above300kIsExclusive`, `priceSortUsesBandMinWhenNoFreshPrice`
  - (AC10) `cursorFromOtherQueryIs400`, `cursorAfter15MinIs410`, `stableDataNoDuplicateNoGapAcrossPages`, `pageTwoRechecksOffers`
  - (AC02) `draftNeverInSearchOrSuggest`; `suggestUsesOnlyPublicTitles`; `minGreaterThanMaxIs422`
- [ ] Test `CursorCodecTest`: `tamperedCursorRejected`, `roundTrip`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='CursorCodecTest,SearchApiTest'`.

### Task 4.4: UI search, synonym và bộ chấm điểm

**Files:**
- Create: web `app/tim-kiem/page.tsx` (dynamic, `noindex`), `components/SearchBox.tsx`, `components/FiltersApplied.tsx`, `components/SearchResults.tsx` (“Xem thêm” bỏ ID đã hiện)
- Đã làm ở 3.5b: api `discovery/SynonymAdminController.java` (có phiên bản, `DRAFT|ACTIVE`, chặn mở rộng vòng tròn) và `SynonymAdminTest.cycleRejected`., `src/test/java/com/kira/smartlife/eval/SearchEvalRunner.java` (chạy tay, không chạy trong CI)
- Create: `smart-life/infra/search-eval/queries.example.jsonl` (`{query, group, constraints, labels: {entityId: 0..3}}`)
- Test: `components/SearchBox.test.tsx`, `components/SearchResults.test.tsx`, `discovery/SynonymAdminTest.java`, `eval/MetricsTest.java`

**Interfaces:**
- Consumes: search và suggest (4.3)
- Produces: `SearchEvalRunner` đọc file `.jsonl` và in Recall@20, NDCG@10, số vi phạm hard filter, tỷ lệ top-1 đúng mã và p95 theo chế độ (`lexical` bây giờ; `semantic` và `hybrid` sau Task 4.6).

- [ ] Test `SearchBox.test.tsx`: `enterSubmitsImmediately`, `escClosesSuggestions`, `arrowKeysMoveSelection`, `staleResponseIgnoredAfterNewKeystroke`, `queryRenderedAsText`.
- [ ] Test `SearchResults.test.tsx`: `loadMoreSkipsAlreadyShownIds`, `bandResultShowsTamGiaLabel`.
- [ ] Test: `SynonymAdminTest.cycleRejected`; `MetricsTest.ndcgMatchesHandComputedExample`.
- [ ] Viết code đến khi pass.
- [ ] Cổng go-live (AC22 phần lexical): 0 vi phạm hard filter, 100% top-1 với mã duy nhất.
- [ ] Verify: `npx vitest run components/SearchBox.test.tsx components/SearchResults.test.tsx` và `./mvnw.cmd test -Dtest='SynonymAdminTest,MetricsTest'`.

---

## SL-05 · Phát hành

### Task 5.1: Webhook revalidate và theo dõi phụ thuộc

**Files:**
- Create: api `publishing/DependencyResolver.java`, `publishing/RevalidateConsumer.java`, `publishing/PropagationCheckConsumer.java`, `common/Hmac.java`
  - Also revalidate the page *path* on publish (not only tags): a request made before publish can leave an ISR-cached 404 for the article TTL (spec §10.2.2, negative caches). Web review, Task 3.6.
- Create: web `app/internal/revalidate/route.ts`, `lib/hmac.ts`
- Test: api `publishing/DependencyResolverTest.java`, `publishing/RevalidateConsumerTest.java`; web `app/internal/revalidate/route.test.ts`

**Interfaces:**
- Wire format (đóng băng ở cả hai đầu):
  - Header `X-SL-Timestamp` (unix giây), `X-SL-Event-Id` (uuid), `X-SL-Signature: v1=<hex>`, với `<hex> = HMAC-SHA256(secret, ts + "." + eventId + "." + sha256hex(body))`. Body theo JSON §9.4.
  - Body > 64 KB trả 413. Lệch giờ > 300 s trả 401. Sai chữ ký trả 401. Event đã xử lý trả 200 `{"status": "duplicate"}`.
  - File secret có 1–2 dòng để hỗ trợ xoay khóa.
- Produces:
  - `Set<String> DependencyResolver.tags(OutboxEvent e)`: lấy từ `placement`, `collection_item`, category, gồm **cả tập cũ lẫn mới**. Thêm `sl:home` khi entity đang nổi bật. Không nhận path hay wildcard từ request. Tag bài, danh mục, bộ sưu tập theo slug như web đã gắn ở Task 3.6 (`sl:article-slug:{slug}`…), gồm cả slug cũ.
  - `RevalidateConsumer` gom delivery theo cửa sổ 2 s và bỏ tag trùng.
  - `PropagationCheckConsumer` GET trang bài qua `SL_WEB_INTERNAL_URL`, so `sl-revision`, rồi đặt `propagationStatus = DONE`.

- [ ] Test web: `badSignature401`, `skewOver5Min401`, `bodyOver64KB413`, `wildcardOrPathIgnored`, `validEventRevalidatesEachMappedTag`.
- [ ] Test api: `offerChangeHitsArticles301And302AndCollection501` (AC11), `replayAndOutOfOrderEndWithNewLink` (AC11), `webhookFailingRetriesThenDeadAndMetric` (AC12), `fiveHundredOfferEventsSameArticleOneRevalidateCall` (Review Focus 5), `relationChangeIncludesOldAndNewSets`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='DependencyResolverTest,RevalidateConsumerTest'` và `npx vitest run app/internal/revalidate`.

### Task 5.2: Redirect, sitemap và job hết hạn

Cần tên và domain đã chốt (việc chủ dự án #1).

**Files:**
- Create: api `publishing/SlugRedirectService.java`, `publishing/SitemapController.java`, `catalog/ExpiryJob.java`
- Create: web `app/sitemap.xml/route.ts` (index), `app/sitemaps/[kind]/[page]/route.ts`
- Test: api `publishing/SlugRedirectTest.java`, `publishing/SitemapTest.java`, `catalog/ExpiryJobTest.java`

**Interfaces:**
- Produces:
  - Đổi slug thì tạo redirect cũ → mới, đồng thời trỏ lại các redirect đang trỏ vào slug cũ. Từ chối vòng lặp.
  - `GET /api/v1/public/sitemap/{kind}?afterId&limit`, `kind ∈ article|product|collection|category`, mỗi file tối đa 10.000 URL. Chỉ gồm trang PUBLISHED, có canonical, có `indexable = true` (3.4).
  - `ExpiryJob`:
    - Mỗi 5 phút quét offer/link/campaign vừa vượt `valid_until`/`ends_at`, phát `OFFER_CHANGED`.
    - Hạn cứng được hẹn bằng outbox `next_run_at`.
    - Phát thêm event lúc `ends_at − 24h` để thẻ trong bài chuyển sang link nội bộ.

- [ ] Test: `changeSlugTwiceAllRedirectsOneHop` (AC13), `redirectLoopRejected`, `categoryMoveKeepsArticleUrl` (AC13), `sitemapExcludesDraftArchivedRedirectedAndNonIndexable`, `linkExpiryEmitsEventAtEndsAt`, `eventEmitted24hBeforeLinkEnds`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='SlugRedirectTest,SitemapTest,ExpiryJobTest'`.

### Task 5.3: Gỡ khẩn

**Files:**
- Create: `smart-life/infra/nginx/emergency-block.conf` (`map $uri` → 503 + `Retry-After: 300`), `smart-life/infra/scripts/block-path.sh`, `unblock-path.sh`, `smart-life/infra/runbooks/emergency-takedown.md`

- [ ] Kiểm chứng trên staging (AC12):
  1. Tắt link, dừng web cho webhook lỗi. Jobs API phải thấy `attempts ≥ 2`, cảnh báo lag xuất hiện.
  2. Chạy `block-path.sh /bai-viet/<slug>`. Trang phải trả `503` kèm `Retry-After`.
  3. Bật lại web, chạy `unblock-path.sh`. Trang trả 200 với link mới.

---

## SL-06 · Đo lường và vận hành

### Task 6.1: Event và báo cáo

**Files:**
- Create: api `db/migration/V6__analytics.sql` (`outbound_event` theo §7.2; `site_event(event_id pk, kind, occurred_at, page_key, page_view_id, request_id, entity_type, entity_id, rank, placement_key, source_group)`), `analytics/PlacementKey.java`, `analytics/EventsController.java`, `analytics/ReportService.java`, `analytics/ReportController.java`, `analytics/RetentionJob.java`
- Create: web `lib/track.ts`, `components/ImpressionTracker.tsx`
- Test: api `analytics/PlacementKeyTest.java`, `analytics/EventsTest.java`, `analytics/ReportServiceTest.java`; web `lib/track.test.ts`

**Interfaces:**
- Produces:
  - `sealed interface PlacementKey permits ArticleKey, CollectionKey, ProductKey` với `static PlacementKey parse(String)`. Ba dạng theo §5.1. Chuỗi sai dạng trả 400.
  - `POST /api/v1/public/events`:
    - Tối đa 20 event, trả 202. Dedupe `ON CONFLICT (event_id) DO NOTHING`. Rate limit 60 request/phút/IP. Không nhận URL đích.
    - Click được nhận khi offer/link thuộc đúng sản phẩm/dòng mà key trỏ tới. Với `article:`/`collection:`, dòng phải thuộc revision/collection đang công khai.
  - `GET /api/v1/admin/reports/{click|search|content}?from&to&category&campaign&format=json|csv` (REVIEWER). CSV dùng `CsvExport.cell` (2.4). P0 không có màn hình.
  - Retention: event thô 30 ngày, tổng hợp 12 tháng, audit 180 ngày.
  - Web:
    - `track(event)`: `sendBeacon`, fallback `fetch keepalive`, nuốt mọi lỗi. Không cookie, không GA4 (§12). `pageViewId` ngẫu nhiên cho mỗi lượt xem.
    - `ImpressionTracker`: IntersectionObserver ≥ 50% trong ≥ 1 giây, mỗi placement một lần cho mỗi page view.

- [ ] Test `PlacementKeyTest`: `parsesThreeForms`, `rejectsUnknownForm`.
- [ ] Test `EventsTest`: `duplicateEventIdCountedOnce` (AC15), `clicksFromArticleCollectionAndProductAccepted` (AC15), `clickWithOfferNotInPlacementRejected`, `moreThan20EventsIs400`, `noFreeDestinationUrlField`.
- [ ] Test `ReportServiceTest`: `vnDayRangeIsHalfOpenUtc` (Review Focus 4), `ctrWithZeroImpressionsIsNull`, `attributionWithoutSourceShowsNoData` (AC17), `csvNeutralizesFormulas`.
- [ ] Test web: `ctaNavigatesEvenIfBeaconThrows` (AC15), `impressionNeedsOneSecondAtHalfVisible`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='PlacementKeyTest,EventsTest,ReportServiceTest'` và `npx vitest run lib/track.test.ts`.

### Task 6.2: CI/CD và deploy production

**Files:**
- Create: `.github/workflows/deploy-smart-life.yml`, `smart-life/docker-compose.vps.yml`, `smart-life/infra/scripts/deploy.sh`

**Interfaces:**
- Consumes: các Dockerfile ở Task 1.2, 3.5a, 3.6; Phase 0 (0.1, 0.3)
- Produces: image `kira2308/smart-life-{api,web,admin}:<git sha>` cho `linux/arm64`. Image embedding thuộc Task 4.5.
- Workflow:
  - Chỉ chạy khi có thay đổi trong `smart-life/**` hoặc chính file workflow.
  - Job test: api `./mvnw -B verify` (Temurin 21), web `npm ci && npx vitest run && npx next build`, admin `npx ng test --watch=false && npx ng build`.
  - Build artifact trên runner amd64. Dockerfile chỉ `COPY`, nên QEMU+buildx (giống `deploy-kira-ui.yml`) chỉ chạy layer nhẹ.
  - Image api phải qua `check_java_image.py`. Concurrency không hủy deploy đang chạy.
  - Secrets trong environment `production`: `SMARTLIFE_VPS_HOST`, `SMARTLIFE_VPS_USER`, `SMARTLIFE_VPS_SSH_KEY`, `SMARTLIFE_VPS_KNOWN_HOSTS`, `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`.
- `docker-compose.vps.yml` (kira-app):
  - `smart-life-db`: `mem_limit 6g`, `shared_buffers=1536MB`, `effective_cache_size=4GB`, `max_connections=40`
  - `smart-life-api`: `mem_limit 1536m`, `-Xmx1g`, Hikari `maximumPoolSize=10`, `SL_SEMANTIC_ENABLED=false`
  - `smart-life-web`: `768m`; `smart-life-admin`: `64m`
  - Port chỉ bind 127.0.0.1. `.env` và file secret nằm sẵn trên VPS, không bao giờ được ship theo deploy.
- `deploy.sh`: backup (6.3) → `pull` → Flyway one-shot bằng `sl_migrator` → `up -d` → readiness → warm home và 3 bài nổi bật → smoke. Lỗi thì quay về SHA trong `~/smart-life/.last-good`. Không drop volume.

- [ ] Viết workflow, compose và script.
- [ ] Verify sau lần deploy đầu:
  - `curl -fsS https://<public host>/` trả 200
  - `curl -sI https://<public host>/internal/revalidate` trả 404
  - Host admin bị Access chặn khi chưa đăng nhập Cloudflare
  - Trên kira-app, `curl -fsS localhost:8091/actuator/health/readiness` trả 200
  - `docker stats --no-stream` cho thấy mọi container nằm trong giới hạn

### Task 6.3: Backup và diễn tập restore

**Files:**
- Create: `smart-life/infra/backup/backup.sh`, `smart-life/infra/backup/restore-drill.sh`, `smart-life/infra/runbooks/restore.md`

**Interfaces:**
- Consumes: kho restic (0.3), staging (6.5)
- Produces:
  - `backup.sh` chạy bằng cron trên kira-app lúc 02:30 giờ VN: `pg_dump -Fc` bằng `sl_backup` → `restic backup` → `restic forget --keep-daily 7 --keep-weekly 4 --prune` → `rclone sync` thư mục `originals/` từ R2 → `restic backup`. Cuối cùng ghi `smart_life_backup_last_success_timestamp` vào file `.prom` trong thư mục textfile.
  - `restore-drill.sh` (kira-24gb): restore vào DB staging với outbound tắt, kiểm số dòng, FK, revision, link mẫu, rebuild search, in `RTO=<phút>`.
- Ngoài repo: thêm thư mục textfile vào cấu hình Alloy trên kira-app (`infra-monitor/agent`).

- [ ] Verify (AC20):
  1. Chạy `backup.sh`, `restic snapshots` có snapshot mới.
  2. Chạy `restore-drill.sh`, số dòng khớp, `RTO < 240`.
  3. Ghi timestamp cũ hơn 24 giờ vào file `.prom` trên staging, cảnh báo phải bắn.

### Task 6.4: Quan sát và cảnh báo

**Files:**
- Modify: api `application.yml` (`logging.structured.format.console=ecs`, Prometheus ở port 8091)
- Create: `smart-life/infra/monitoring/smart-life-dashboard.json`, `smart-life/infra/monitoring/alerts.yml`
- Test: api `observability/MetricsLabelTest.java`, `observability/LogRedactionTest.java`

**Interfaces:**
- Produces:
  - Metric: `sl_search_requests_total{mode,degraded,matched_by}`, `sl_outbox_lag_seconds{consumer}`, `sl_outbox_dead_total{consumer}`, `sl_embedding_errors_total`, `sl_revalidate_failures_total`, `sl_affiliate_clicks_total{source}` (`source` ∈ article/collection/product).
  - Alert:
    - outbox lag > 5 phút
    - dead > 0
    - degraded > 20% trong 15 phút (khi bật semantic)
    - backup cũ hơn 24 giờ
    - disk `/` > 80%
    - API 5xx > 1% trong 15 phút
- Alloy trên kira-app scrape `127.0.0.1:8091` và gửi về kira-24gb (cấu hình Alloy nằm ngoài repo). Dashboard này thay cho màn Tổng quan/Vận hành ở P0.

- [ ] Test: `MetricsLabelTest.labelKeysWithinAllowlist`, `LogRedactionTest.authorizationAndCookieNeverLogged`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `./mvnw.cmd test -Dtest='MetricsLabelTest,LogRedactionTest'`. Import dashboard và thấy dữ liệu của kira-app.

### Task 6.5: Staging và benchmark (lexical)

**Files:**
- Create: `smart-life/docker-compose.staging.yml` (override: `cpus: 1.0` cho api/db/web, host staging có basic auth và `X-Robots-Tag: noindex`, outbound tắt), `smart-life/infra/bench/SeedGenerator.java` (10.000 sản phẩm, 30.000 offer, 1.000 bài giả lập, khoảng 30% variant chỉ có khoảng giá), `smart-life/infra/bench/k6.js`

**Interfaces:**
- Produces: compose project `smart-life-staging` trên kira-24gb. Kịch bản k6 theo §14.3: warm 5 phút, 15 phút ở 10 request/giây, tỷ lệ 60% trang / 25% search / 10% suggest / 5% event. Thêm cold start và batch update.

- [ ] Chạy benchmark, ghi vào `smart-life/docs/bench/<ngày>-lexical.md`: p50/p95/p99, CPU/RAM/GC, `EXPLAIN (ANALYZE, BUFFERS)` của câu SQL search, so với mục tiêu §14.3 (AC22 phần hiệu năng lexical).

### Task 6.6: Go-live

- [ ] Tên và domain đã chốt và áp dụng (`lib/site.ts`, `SL_*_ORIGIN`, câu công khai).
- [ ] Có bằng chứng cho AC01–AC22, **trừ AC09 và phần hybrid của AC22** (§15.3).
- [ ] Chủ dự án hoàn tất §13.7 và §13.9. Xác minh Search Console, nộp sitemap, chạy Rich Results Test trên 1 bài. Staging có auth và noindex.
- [ ] Đã chạy backup và drill. Cảnh báo đã được thử bắn. `SL_SEMANTIC_ENABLED=false`.

---

## Sau go-live · Bật semantic

### Task 4.5: Service embedding (Python, chạy trên kira-24gb)

Cần Task 0.2.

**Files:**
- Create: `smart-life/infra/embedding/app.py`, `requirements.txt` (pin version), `Dockerfile` (`python:3.12-slim` pin digest, arm64, nạp sẵn model với revision đã pin lúc build), `docker-compose.yml` (bind `10.88.0.1:8000`, `cpus: 2`, `mem_limit: 2g`), `test_app.py`
- Modify: `.github/workflows/deploy-smart-life.yml` (job build và deploy embedding lên kira-24gb, secrets `SMARTLIFE_MODEL_HOST`, `SMARTLIFE_MODEL_USER`, `SMARTLIFE_MODEL_SSH_KEY`, `SMARTLIFE_MODEL_KNOWN_HOSTS`)

**Interfaces:**
- Produces:
  - `POST /embed`, body `{"kind": "query"|"passage", "inputs": [str]}` (1–64 chuỗi, mỗi chuỗi ≤ 2000 ký tự). Response: `{"model_key": "e5-small-v1", "dim": 384, "vectors": [[float × 384]]}`. Prefix thêm ở server, cắt ở 512 token, chuẩn hóa L2.
  - `GET /health` trả `{"status": "ok", "model_key": "e5-small-v1", "dim": 384, "revision": "<sha>"}`
- Không có auth token: service chỉ lắng nghe trên interface WireGuard, đã firewall ở Task 0.2.

- [ ] Test: `test_dim_and_norm`, `test_query_and_passage_prefix_differ`, `test_deterministic`, `test_rejects_empty_and_oversize`.
- [ ] Viết code đến khi pass.
- [ ] Verify: `python -m pytest -q`. Từ kira-app, `curl -s http://10.88.0.1:8000/health` thấy `e5-small-v1`. Một query `curl -w '%{time_total}'` < 0,35 s.

### Task 4.6: Index vector, nhánh semantic, RRF và cổng bật

**Files:**
- Create: `db/migration/V7__search_embedding.sql` (`search_embedding` theo §7.3), `discovery/EmbeddingClient.java`, `discovery/index/EmbeddingConsumer.java`, `discovery/search/SemanticRetriever.java`, `discovery/search/Rrf.java`
- Modify: `discovery/search/SearchService.java` (gộp hai nhánh bằng RRF khi `semanticActive()`), `discovery/index/ReconciliationJob.java` (thêm kiểm tra hash vector lệch)
- Test: `discovery/EmbeddingClientTest.java`, `discovery/index/EmbeddingIndexTest.java`, `discovery/search/RrfTest.java`, `discovery/search/HybridSearchTest.java`

**Interfaces:**
- Consumes: `/embed` (4.5), `SearchService` (4.3), `content_hash` (4.2)
- Produces:
  - `float[] EmbeddingClient.embedQuery(String)`: timeout `SL_EMBEDDING_QUERY_TIMEOUT`, mặc định 400 ms. `List<float[]> embedPassages(List<String>)`: timeout 30 s. Kiểm `dim`, giá trị hữu hạn, `norm > 0`.
  - `boolean EmbeddingClient.semanticActive()` trả false khi tắt cờ, khi dimension không khớp lúc startup, hoặc khi lỗi 5 lần liên tiếp (nghỉ 30 s). Ghi chú `// ponytail: bộ đếm lỗi đơn giản`.
  - Vector chỉ ghi khi `input_hash` khớp `content_hash` hiện tại. Cùng hash thì không embed lại.
  - `List<Long> Rrf.fuse(List<List<Long>> rankedLists, int k /*60*/)`, tie-break theo độ đầy đủ dữ liệu rồi ID.
  - Semantic quét exact, mỗi nhánh 50 ứng viên, hai nhánh chạy song song trên virtual thread. Quá timeout thì `degraded = true`, lý do `EMBEDDING_TIMEOUT`.

- [ ] Test (AC09): `wrongDimensionRejectedAndSemanticDisabled`, `staleVectorIgnoredAfterContentChange`, `sameHashSkipsEmbedding`, `embeddingDownStillAppliesFilters`, `embeddingSlowReturnsLexicalUnder600ms` (stub ngủ 2 s, Review Focus 3).
- [ ] Test `RrfTest`: rank bắt đầu từ 1; vắng mặt ở nhánh nào thì đóng góp 0; `1/61 + 1/63` xếp trên `1/62`; tie-break ổn định.
- [ ] Test `HybridSearchTest`: `bandAndStockRulesSameInSemanticBranch`, `semanticNeverReturnsDraft`.
- [ ] Viết code đến khi pass.
- [ ] Cổng bật (§8.4, AC22 phần hybrid): chạy `SearchEvalRunner` ở 3 chế độ. Chỉ đặt `SL_SEMANTIC_ENABLED=true` khi có 0 vi phạm hard filter, exact không giảm, và NDCG@10 nhóm truy vấn theo nhu cầu tăng so với lexical. Benchmark lại theo Task 6.5 với `tc netem delay 170ms` trên interface của container api, ghi vào `docs/bench/<ngày>-hybrid.md`.
- [ ] Verify: `./mvnw.cmd test -Dtest='EmbeddingClientTest,EmbeddingIndexTest,RrfTest,HybridSearchTest'`.

---

## SL-07 · Mở rộng (P1/P2, chưa lập chi tiết)

Mỗi mục có plan riêng khi bắt đầu (§1.3):

- Compare, Gift Finder, Desk Setup Planner, Travel Checklist (AC23). Đánh giá dùng lại checklist của `kira-gateway`/`kira-travel` trước (§3.3).
- Pending change cho Editor sửa catalog (§7.2), khi có người thứ hai.
- Màn Tổng quan, Báo cáo, Vận hành và Search & SEO đầy đủ (§4.1). Gộp sản phẩm trùng. MFA nếu bỏ Cloudflare Access.
- Adapter `kira-affilate` qua IP private 10.0.0.4, sau khi có ủy quyền machine-to-machine và Shopee cấp quyền Open API (§5.3, §16.2).
- Import attribution, đối soát, refund (AC24). Phát hiện link lỗi. Đề xuất liên kết nội bộ.
- P2: lịch sử giá (`price_snapshot`), deal, wishlist, cá nhân hóa có đồng ý, bản nháp video chạy trên kira-24gb (§11.2).
