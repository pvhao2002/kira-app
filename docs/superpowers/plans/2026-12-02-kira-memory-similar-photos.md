# kira-memory Similar Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fingerprint every photo, group look-alikes, fold each group into one gallery tile with a count, and let the
admin delete or split ("Không giống") members from a popup.

**Architecture:** A new `SimilarPhotos` service computes a 64-bit dHash from the stored thumbnail, assigns a
`similar_group` label under one lock (on upload and from a scheduled backfill), and `MediaService.list` folds groups
in SQL. The UI shows folded tiles, a popup component, and re-places tiles locally after changes.

**Tech Stack:** Java 25, Spring Boot 3.5, MySQL 8, Flyway, JdbcClient, JDK ImageIO; Angular 22 (signals, zoneless),
Vitest; Testcontainers ITs.

**Spec:** `docs/superpowers/specs/2026-12-02-kira-memory-similar-photos-design.md`

## Global Constraints
- Module rules: `kira-memory/AGENTS.override.md`. Service, `kira-memory-ui/src/app/core/api.ts` and
  `kira-memory/docs/api.md` change together.
- Verify service: `cd kira-memory/kira-memory-service && JAVA_HOME=$(/usr/libexec/java_home -v 25) mvn -q verify`
  (Docker running). Verify UI: `cd kira-memory/kira-memory-ui && npx ng test --watch=false && npx ng build`.
- No new dependency. Schema change is a new `V4__similar_photos.sql`, never an edit of V1–V3.
- Writes only under `/api/admin/**` (ADMIN). `/m/...` URLs and `PublicMediaController` / `MediaUrls` untouched.
- Never log thumbnail bytes, tokens or provider response bodies; log ids and exception class names only.
- Thresholds (constants, not config): `SAME_ANY_DATE = 5`, `SAME_BURST = 10` bits, burst window 2 minutes, aspect
  ratio within 2 %, flat range `< 10`, max decoded side `4096`, popup/selection member fetch limit `100`.
- Copy: pill `"{n} ảnh tương tự"`; chip and heading `"Ảnh tương tự"`; delete confirm
  `"Xoá ảnh này? Ảnh sẽ bị xoá khỏi nơi lưu trữ và không khôi phục được."`; split button `"Không giống"` (no confirm).
- Mark deliberate limits with `// shortcut: <limit>, <when to upgrade>`.
- Before editing a symbol, run GitNexus `impact` upstream (CLI fallback:
  `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .`); `UNKNOWN`/not found → confirm callers
  with a text search. Known so far (text search): `MediaService.store` (1 caller: `UploadSessions.complete`),
  `list`, `row`, `view`, `MediaRow`, `MediaView`, `MediaController.list`, `GalleryPage.open/changed/deleted/more`,
  `Api.media` — all LOW.
- No commits: the user authorizes commits at the end (repo rule). Run `detect_changes({scope:"all"})` before any.

## Review Focus
- Two near-identical photos stored at the same moment (two parallel stores) must end in one group, not two labels →
  Task 2 test `parallelUploadsOfOneShotShareAGroup`.
- Paging across a fold: the cover is on page 1, its hidden members must never surface on page 2 → Task 3 test
  `foldHoldsAcrossPages`.
- HEIC-from-Chrome placeholders (no width) are identical images and must never group → Task 2 test
  `photosWithoutWidthAreNeverFingerprinted`.
- The `love` account must not split or delete → Task 4 test `viewerCannotSplit`.
- After the cover is deleted and its next member re-placed, loading the next page must not show that member twice →
  Task 6 test `appendPage drops ids already listed`.

---

### Task 1: Fingerprint

**Files:**
- Create: `kira-memory-service/src/main/java/com/kira/memory/media/SimilarPhotos.java`
- Create: `kira-memory-service/src/test/java/com/kira/memory/media/TestImages.java`
- Test: `kira-memory-service/src/test/java/com/kira/memory/media/SimilarPhotosTest.java`

**Interfaces:**
- Produces: `public static long SimilarPhotos.fingerprint(InputStream jpeg)` — 0 means nothing to compare; never
  throws. `public final class TestImages { public static byte[] scene(int seed, int width, int height, int brighten,
  float quality) }` (test helper, reused by the IT).

- [ ] **Step 1: Write `TestImages.scene`** — draws ~12 filled ellipses of random gray/colour from `new Random(seed)` on
  a mid-gray background, adds `brighten` to every channel (clamped), writes a JPEG at `quality` via an
  `ImageWriter` with `ImageWriteParam.MODE_EXPLICIT`.
- [ ] **Step 2: Write the failing tests**

```java
@Test void reEncodedOrBrightenedCopyStaysClose() {
    long a = fp(TestImages.scene(1, 480, 360, 0, 0.9f));
    assertTrue(Long.bitCount(a ^ fp(TestImages.scene(1, 400, 300, 0, 0.5f))) <= 5);
    assertTrue(Long.bitCount(a ^ fp(TestImages.scene(1, 480, 360, 12, 0.9f))) <= 5);
}
@Test void differentSceneIsFar() {
    assertTrue(Long.bitCount(fp(TestImages.scene(1, 480, 360, 0, 0.9f)) ^ fp(TestImages.scene(2, 480, 360, 0, 0.9f))) > 12);
}
@Test void flatImageHasNothingToCompare()  { assertEquals(0, fp(solid(480, 360, 0x202020))); }
@Test void oversizedImageIsSkipped()       { assertEquals(0, fp(solid(5000, 8, 0x808080))); }
@Test void notAnImageGivesZero()           { assertEquals(0, fp("not a jpeg".getBytes())); }
// fp(bytes) = SimilarPhotos.fingerprint(new ByteArrayInputStream(bytes)); solid(...) = a one-colour JPEG
```

- [ ] **Step 3: Run** `JAVA_HOME=$(/usr/libexec/java_home -v 25) mvn -q test -Dtest=SimilarPhotosTest` — Expected: FAIL
  (class missing).
- [ ] **Step 4: Implement `fingerprint`** — `ImageIO.createImageInputStream` → first `ImageReader`; if
  `getWidth(0)` or `getHeight(0)` > 4096 return 0; `read(0)`; catch `IOException | RuntimeException | LinkageError` →
  0; always `dispose()` the reader. Then:

```text
cell[cy][cx] (cx 0..8, cy 0..7) = mean gray over x in [cx*W/9, (cx+1)*W/9), y in [cy*H/8, (cy+1)*H/8)
gray = (r*299 + g*587 + b*114) / 1000
if max(cell) - min(cell) < 10 → return 0
bit (cy*8 + cx) = cell[cy][cx] > cell[cy][cx+1]   for cx 0..7
```

- [ ] **Step 5: Run** the same command — Expected: PASS. If a synthetic pair misses its bound, adjust the scene (more
  shapes), never the constants.

### Task 2: Store fingerprints and assign groups

**Files:**
- Create: `kira-memory-service/src/main/resources/db/migration/V4__similar_photos.sql`
- Modify: `SimilarPhotos.java`, `MediaService.java` (`COLUMNS`, `store`, `row`, `view`, `MediaView`), `MediaRow.java`
- Test: `kira-memory-service/src/test/java/com/kira/memory/it/MemoryFlowIT.java`

**Interfaces:**
- Consumes: `SimilarPhotos.fingerprint`.
- Produces: `@Service SimilarPhotos(JdbcClient, BlobStores, TransactionTemplate)`;
  `public void assign(long id, long dhash)`; `void fingerprintAndAssign(long id, Path thumb)`.
  `MediaRow` gains `Long similarGroup, int similarCount` (last). `MediaView` gains `Long similarGroup, int
  similarCount` (last). `COLUMNS` prefixed `m.` plus `m.similar_group`; `row(id)` selects
  `COLUMNS + ", 1 AS similar_count FROM media m WHERE m.id = ?"`.

- [ ] **Step 1: IT helpers** — `complete()` takes `o.get("thumb")` (bytes, default `"thumb".getBytes()`) and forwards
  `width`, `height` too. Add `long rowAt(long takenAtMs, int w, int h)` inserting an IMAGE row by JDBC (provider
  `HUGGING_FACE`, keys `x/<n>.jpg`, `created_by` = admin's id) and `Long label(long id)` reading `similar_group`.
  Autowire `SimilarPhotos similar`. Constant `BASE = 0x0F0F_0F0F_0F0F_0F0FL`.
- [ ] **Step 2: Write the failing tests**

```java
@Test void similarRulesGroupBurstsAndCopies() {
    long a = rowAt(0, 4000, 3000), b = rowAt(60_000, 4000, 3000), c = rowAt(86_400_000, 4000, 3000),
         d = rowAt(5_000, 3000, 4000), e = rowAt(90_000_000, 2000, 1500);
    similar.assign(a, BASE);
    similar.assign(b, BASE ^ 0x7FL);            // 7 bits, 1 min apart → burst
    similar.assign(c, BASE ^ (0x7FL << 20));    // 7 bits from a, a day apart → alone
    similar.assign(d, BASE);                    // portrait → alone
    similar.assign(e, BASE ^ 0b111L);           // 3 bits from a, any date, same ratio → joins
    assertEquals(b, label(a)); assertEquals(b, label(b)); assertEquals(b, label(e));
    assertNull(label(c)); assertNull(label(d));
}
@Test void negativeHashesMatch() {
    long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
    similar.assign(a, Long.MIN_VALUE | 0x55L); similar.assign(b, Long.MIN_VALUE | 0x54L);
    assertEquals(b, label(a));
}
@Test void zeroNeverMatches() {
    long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
    similar.assign(a, 0); similar.assign(b, 0);
    assertNull(label(a)); assertNull(label(b));
}
@Test void uploadFingerprintsTheThumbnail() throws Exception {   // end-to-end through store
    long a = body(upload(admin, Map.of("thumb", TestImages.scene(7, 480, 360, 0, .9f), "width", "4000", "height", "3000", "takenAt", "1000"))).path("id").asLong();
    JsonNode b = body(upload(admin, Map.of("thumb", TestImages.scene(7, 480, 360, 0, .6f), "width", "4000", "height", "3000", "takenAt", "2000")));
    assertEquals(b.path("id").asLong(), b.path("similarGroup").asLong());
    assertEquals(label(a), b.path("similarGroup").asLong());
}
@Test void photosWithoutWidthAreNeverFingerprinted() throws Exception { /* two identical thumbs, no width → dhash and label null */ }
@Test void parallelUploadsOfOneShotShareAGroup() { /* sendOnly-style ×2 with the same scene, width/height, then awaitStored both → equal non-null labels */ }
```

- [ ] **Step 3: Run** `mvn -q verify -Dit.test='MemoryFlowIT#similar*+negative*+zero*+upload*+photos*+parallel*'`
  (add `-Dtest=none -Dsurefire.failIfNoSpecifiedTests=false`) — Expected: FAIL.
- [ ] **Step 4: Migration**

```sql
-- dhash: 64-bit difference hash of the thumbnail. NULL = not computed yet, 0 = nothing to compare.
-- similar_group: label shared by look-alike photos (id of the photo whose fingerprint created the group, no FK).
ALTER TABLE media ADD COLUMN dhash BIGINT NULL, ADD COLUMN similar_group BIGINT NULL,
  ADD INDEX ix_media_similar (similar_group, taken_at, id);
```

- [ ] **Step 5: Implement `assign`** — under a `ReentrantLock`, inside `TransactionTemplate`. If `dhash == 0` only
  `UPDATE media SET dhash = 0`. Otherwise find the match with:

```sql
SELECT id, similar_group FROM media
WHERE id <> :id AND dhash IS NOT NULL AND dhash <> 0 AND width IS NOT NULL AND height IS NOT NULL
  AND ABS(width * :h - :w * height) <= 0.02 * :w * height
  AND (BIT_COUNT(dhash ^ :hash) <= 5
       OR (BIT_COUNT(dhash ^ :hash) <= 10 AND taken_at BETWEEN :t - INTERVAL 2 MINUTE AND :t + INTERVAL 2 MINUTE))
ORDER BY BIT_COUNT(dhash ^ :hash), ABS(TIMESTAMPDIFF(MICROSECOND, taken_at, :t)) LIMIT 1
```

  (`:w :h :t` from the photo's own row). No match → set `dhash`; match in a group → set `dhash` and that label;
  match without a group → set `dhash`, and `similar_group = :id` on both rows. Comment the full scan:
  `// shortcut: scans every fingerprint per photo, fine to ~100k photos; switch to multi-index hashing beyond`.
- [ ] **Step 6: Wire `store`** — after the insert, when `contentType` starts with `image/` and width and height are
  non-null, call `similar.fingerprintAndAssign(id, thumb)` inside `try/catch (RuntimeException e)` →
  `log.warn("Fingerprint of {} failed: {}", id, e.getClass().getSimpleName())`; then `return view(row(id))`.
- [ ] **Step 7: Run** the Step 3 command, then the whole IT class — Expected: PASS (old tests unchanged: no width).

### Task 3: Fold the feed

**Files:**
- Modify: `MediaService.list`, `MediaController.list`, `kira-memory/docs/api.md`
- Test: `MemoryFlowIT.java`

**Interfaces:**
- Produces: `Page list(Long groupId, boolean ungrouped, Long similarGroup, boolean similar, String cursor, int limit)`;
  `GET /api/media?...&similarGroup=K&similar=true`.

- [ ] **Step 1: Write the failing tests** (rows via `rowAt` + `assign`, so no storage is needed)

```java
@Test void feedFoldsGroupsAndListsMembers() { // a(t1), b(t2) grouped, c(t3) alone, all ungrouped album
    assertEquals(List.of(c, b), ids(feed("")));                    // b is the newest member
    assertEquals(2, item(feed(""), b).path("similarCount").asInt());
    assertEquals(List.of(b, a), ids(feed("similarGroup=" + label(b))));
    assertEquals(List.of(b), ids(feed("similar=true")));
}
@Test void foldIsPerList() { // a in album g, b (newer) not: album g shows a with count 1; "all" shows b with count 2
}
@Test void foldHoldsAcrossPages() { // a(t1), c(t2), b(t3); a,b grouped: limit=1 pages, cursor followed to the end
    assertEquals(List.of(b, c), allPages("limit=1"));                // a never surfaces
}
```

- [ ] **Step 2: Run** them — Expected: FAIL.
- [ ] **Step 3: Implement** — `F(x)` = the album filter on alias `x` (`x.group_id = :groupId` / `x.group_id IS NULL` /
  nothing). Select `COLUMNS`, plus
  `CASE WHEN m.similar_group IS NULL THEN 1 ELSE (SELECT COUNT(*) FROM media c WHERE c.similar_group = m.similar_group F(c)) END AS similar_count`
  `FROM media m WHERE F(m)` + cursor on `m.`. Then: `similarGroup != null` → `AND m.similar_group = :sg` (no fold);
  else fold `AND (m.similar_group IS NULL OR NOT EXISTS (SELECT 1 FROM media n WHERE n.similar_group = m.similar_group F(n) AND (n.taken_at > m.taken_at OR (n.taken_at = m.taken_at AND n.id > m.id))))`;
  `similar` → `AND m.similar_group IS NOT NULL AND EXISTS (SELECT 1 FROM media o WHERE o.similar_group = m.similar_group AND o.id <> m.id F(o))`.
- [ ] **Step 4: docs/api.md** — `Media` adds `similarGroup, similarCount`; the GET row documents folding, `similarGroup`
  and `similar=true`; note `similarCount` is 1 in single-item responses.
- [ ] **Step 5: Run** the IT class — Expected: PASS (`feedPagesByTakenDateAndFiltersByGroup` unchanged).

### Task 4: "Không giống"

**Files:**
- Modify: `SimilarPhotos.java`, `MediaService.java`, `MediaController.java`, `kira-memory/docs/api.md`
- Test: `MemoryFlowIT.java`

**Interfaces:**
- Produces: `boolean SimilarPhotos.split(long id)` (under the lock; false when no row);
  `MediaView MediaService.notSimilar(long id)` (404 when missing);
  `POST /api/admin/media/{id}/not-similar` → `Media`.

- [ ] **Step 1: Write the failing tests**

```java
@Test void notSimilarSplitsAndLabelsNeverRepeat() {
    long a = rowAt(0, 100, 100), b = rowAt(1, 100, 100);
    similar.assign(a, BASE); similar.assign(b, BASE ^ 1);          // label b
    JsonNode r = body(call(HttpMethod.POST, "/api/admin/media/" + b + "/not-similar", admin, null));
    assertTrue(r.path("similarGroup").isNull());
    assertEquals(b, label(a));
    long c = rowAt(2, 100, 100);
    similar.assign(c, BASE ^ 1);                                     // closest is b, alone → new label c
    assertEquals(c, label(b)); assertEquals(c, label(c)); assertEquals(b, label(a));
}
@Test void viewerCannotSplit() { /* love → 403; unknown id as admin → 404 */ }
```

- [ ] **Step 2: Run** them — Expected: FAIL. **Step 3: Implement.** **Step 4: docs/api.md** row for the endpoint.
- [ ] **Step 5: Run** the IT class — Expected: PASS.

### Task 5: Backfill job

**Files:**
- Modify: `SimilarPhotos.java`, `kira-memory/docs/deployment.md`
- Test: `MemoryFlowIT.java`

**Interfaces:**
- Produces: `@Scheduled(initialDelay = 60_000, fixedDelay = 600_000) void backfill()` → `int backfillRound()`
  (public; returns photos fingerprinted).

- [ ] **Step 1: Write the failing test** `backfillGroupsOldPhotos` — upload two near-identical real thumbnails (as in
  Task 2), `UPDATE media SET dhash = NULL, similar_group = NULL`, insert a `rowAt` row whose thumb key is not in the
  Hub; call `similar.backfillRound()`; assert the two share a label and the missing one has `dhash = 0`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** — field `long from`. Batches of 100:
  `SELECT id, provider, thumb_key FROM media WHERE kind = 'IMAGE' AND width IS NOT NULL AND height IS NOT NULL AND dhash IS NULL AND id > :from ORDER BY id LIMIT 100`.
  Per row: provider not `configured()` → skip; open the thumb (`try`-with-resources on `Blob`), `fingerprint`,
  `assign`; `StorageNotFoundException` → `assign(id, 0)`; other `StorageException` → skip, 3 in a row end the round
  (keep `from`); `from = id` after each row. Empty batch → `from = 0`, end. Log one line with the count.
- [ ] **Step 4: deployment.md** — the reset (`UPDATE media SET dhash = NULL, similar_group = NULL`), what it costs
  (re-reads every thumbnail) and that it undoes "Không giống".
- [ ] **Step 5: Run** the full service verify — Expected: PASS.

### Task 6: UI API and pure helpers

**Files:**
- Modify: `kira-memory-ui/src/app/core/api.ts`
- Create: `kira-memory-ui/src/app/features/gallery/similar.ts`
- Test: `kira-memory-ui/src/app/features/gallery/similar.spec.ts`

**Interfaces:**
- Produces: `Media` adds `similarGroup: number | null; similarCount: number`; `Filter = 'all' | 'ungrouped' |
  'similar' | number`; `media(filter, cursor, limit = 60, similarGroup?: number)` (`'similar'` sends `similar=true`;
  with `similarGroup`, `'similar'` sends no album filter); `notSimilar(id): Observable<Media>`.
  In `similar.ts`: `appendPage(list: Media[], page: Media[]): Media[]`;
  `placeByDate(list: Media[], items: Media[], complete: boolean): Media[]`;
  `refold(list: Media[], tileId: number, members: Media[], splitOff: Media[], onlyGroups: boolean, complete: boolean): Media[]`;
  `toggleIds(selected: Set<number>, ids: number[]): Set<number>`.

- [ ] **Step 1: Write the failing tests** (`describe` per function, `Media` built by a local `m(id, takenAt, count = 1)`)
  - `appendPage drops ids already listed`: `[1,2] + [2,3] → [1,2,3]`.
  - `placeByDate` inserts by `takenAt` desc then id desc (compare with `Date.parse`); drops an item older than the last
    loaded one unless `complete`; skips ids already present.
  - `refold` removes the tile, places `members[0]`; with `onlyGroups` places nothing when fewer than 2 members and
    never the `splitOff`; with no members just removes.
  - `toggleIds` adds all when any is missing, removes all when all are present.
- [ ] **Step 2: Run** `npx ng test --watch=false --include src/app/features/gallery/similar.spec.ts` — FAIL.
- [ ] **Step 3: Implement**; **Step 4: Run** — PASS.

### Task 7: Similar popup

**Files:**
- Create: `kira-memory-ui/src/app/features/gallery/similar-dialog.ts`

**Interfaces:**
- Consumes: `Api.media`, `Api.deleteMedia`, `Api.notSimilar`, `AuthStore.isAdmin`.
- Produces: `<app-similar-dialog [tile]="Media" [filter]="Filter" (closed)="SimilarResult">`,
  `export interface SimilarResult { changed: boolean; splitOff: Media[] }`.

- [ ] **Step 1: Implement** — inline template/styles in the `UploadDialog` frame (backdrop click, `role="dialog"`,
  `cdkTrapFocus`, `document:keydown.escape`, bottom sheet ≤ 560 px). On init loads
  `media(filter, null, 100, tile.similarGroup)`. Each member: `<img [src]="url" loading="lazy">` with the thumb as
  background, date + time (`vi-VN`, `Asia/Ho_Chi_Minh`), `width×height`, caption. Admin buttons "Không giống" (calls
  `notSimilar`, removes the member, pushes the response to `splitOff`) and "Xoá" (confirm copy, `deleteMedia`,
  removes). Errors inline via `errorMessage`. Close emits `{changed, splitOff}`.
- [ ] **Step 2: Run** `npx ng build` — Expected: success.

### Task 8: Gallery wiring

**Files:**
- Modify: `features/gallery/gallery.page.ts`, `gallery.page.html`, `gallery.page.css`

**Interfaces:**
- Consumes: Task 6 helpers and API, Task 7 dialog.

- [ ] **Step 1: Implement**
  - `more()` uses `appendPage`. New signal `similarOpen = signal<Media | null>(null)`.
  - `open(m)`: selecting and `m.similarCount > 1` → fetch members (limit 100) and `selected.update(s => toggleIds(s, ids))`;
    not selecting and `m.similarCount > 1` → `similarOpen.set(m)`; otherwise as today.
  - `refoldTile(tile, splitOff = [])`: fetch members of `tile.similarGroup` in the current filter, then
    `items.update(l => refold(l, tile.id, page.items, splitOff, filter() === 'similar', done()))`.
  - Dialog `(closed)`: clear `similarOpen`; if `changed` → `refoldTile(tile, splitOff)` and `loadGroups()`.
  - `deleted(id)` and `changed(m)` (when it leaves the list): a tile with `similarCount > 1` → `refoldTile`, otherwise
    as today. `changed` keeps the old `similarCount`; `'similar'` counts as staying.
  - Template: pill `<span class="similar">{{ m.similarCount }} ảnh tương tự</span>` and `[class.pile]` when
    `similarCount > 1`; chip after "Chưa vào nhóm"; heading and empty text for `'similar'`.
  - CSS: `.similar` pill at `top: 16px; left: 16px` (like `.play`); `.tile.pile` adds
    `6px 6px 0 -1px var(--paper), 6px 6px 0 0 var(--blush)` before `var(--shadow)`.
- [ ] **Step 2: Run** the UI verify command — Expected: tests and build pass.
- [ ] **Step 3: Manual QA** (when runtime QA is authorized): local stack per `kira-memory` memory note; upload two
  near-identical photos → one tile "2 ảnh tương tự" → popup → "Không giống" → two tiles; as `love`, no buttons.
