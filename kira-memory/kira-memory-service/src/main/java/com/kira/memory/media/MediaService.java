package com.kira.memory.media;

import com.kira.memory.settings.SettingsService;
import com.kira.memory.shared.ApiException;
import com.kira.memory.shared.Utc;
import com.kira.memory.storage.BlobStore;
import com.kira.memory.storage.BlobStores;
import com.kira.memory.storage.StorageException;
import com.kira.memory.storage.StorageNotFoundException;
import com.kira.memory.storage.StorageProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class MediaService {
    private static final Logger log = LoggerFactory.getLogger(MediaService.class);
    /** Accepted upload types and the extension they are stored under (never taken from the client's file name). */
    static final Map<String, String> TYPES = Map.ofEntries(
        Map.entry("image/jpeg", "jpg"), Map.entry("image/png", "png"), Map.entry("image/webp", "webp"),
        Map.entry("image/gif", "gif"), Map.entry("image/avif", "avif"), Map.entry("image/heic", "heic"),
        Map.entry("image/heif", "heif"), Map.entry("video/mp4", "mp4"), Map.entry("video/quicktime", "mov"),
        Map.entry("video/webm", "webm"));
    static final long MAX_THUMB_BYTES = 2 * 1024 * 1024;
    static final int MAX_CAPTION = 2000;
    /** How long a deleted item waits in the trash before it is deleted for good. */
    static final Duration TRASH_KEEP = Duration.ofDays(30);
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String COLUMNS = "m.id, m.kind, m.provider, m.object_key, m.thumb_key, m.content_type, "
        + "m.size_bytes, m.width, m.height, m.caption, m.group_id, m.taken_at, m.created_at, m.similar_group, m.deleted_at";

    private final JdbcClient jdbc;
    private final BlobStores stores;
    private final SettingsService settings;
    private final MediaUrls urls;
    private final CloudflarePurge purge;
    private final SimilarPhotos similar;

    public MediaService(JdbcClient jdbc, BlobStores stores, SettingsService settings, MediaUrls urls, CloudflarePurge purge,
                        SimilarPhotos similar) {
        this.similar = similar;
        this.jdbc = jdbc;
        this.stores = stores;
        this.settings = settings;
        this.urls = urls;
        this.purge = purge;
    }

    public record MediaView(long id, String kind, String contentType, Integer width, Integer height, String caption,
                            Long groupId, Instant takenAt, Instant createdAt, String provider, String url, String thumbUrl,
                            Long similarGroup, int similarCount, Instant deletedAt) {
    }

    public record Page(List<MediaView> items, String nextCursor) {
    }

    /** Validated upload details, checked before any bytes go to storage. */
    public record Meta(String contentType, String ext, String caption, Long groupId, Integer width, Integer height,
                       Instant takenAt) {
    }

    /** The stored extension for an accepted type, or a 400 for anything else. */
    public static String extension(String contentType) {
        String ext = contentType == null ? null : TYPES.get(contentType.toLowerCase());
        if (ext == null) {
            throw ApiException.badRequest("UNSUPPORTED_FILE", "Chỉ hỗ trợ ảnh (jpg, png, webp, gif, avif, heic) và video (mp4, mov, webm)");
        }
        return ext;
    }

    public Meta validate(String contentType, String caption, Long groupId, Integer width, Integer height, Long takenAt) {
        String ext = extension(contentType);
        requireGroup(groupId);
        return new Meta(contentType.toLowerCase(), ext, caption(caption), groupId, dimension(width), dimension(height),
            takenAt == null ? Instant.now() : Instant.ofEpochMilli(takenAt));
    }

    public static void validateThumb(MultipartFile thumb) {
        if (thumb == null || thumb.isEmpty() || thumb.getSize() > MAX_THUMB_BYTES
            || !"image/jpeg".equalsIgnoreCase(thumb.getContentType())) {
            throw ApiException.badRequest("INVALID_THUMB", "Ảnh thu nhỏ phải là JPEG dưới 2MB");
        }
    }

    /**
     * Pushes an assembled upload to the selected provider and records it. Runs off the request thread: a 2 GB push
     * outlasts any proxy timeout. The caller owns (and deletes) both files.
     */
    public MediaView store(Path original, Path thumb, Meta m, long userId) {
        StorageProvider provider = settings.storageProvider();
        BlobStore store = stores.get(provider);
        if (!store.configured()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "STORAGE_NOT_CONFIGURED",
                "Nơi lưu trữ đang chọn chưa được cấu hình trên server");
        }
        var at = m.takenAt().atZone(ZoneOffset.UTC);
        // A folder per month: Hugging Face refuses more than 10k entries in one folder.
        String base = "memories/%d/%02d/%s".formatted(at.getYear(), at.getMonthValue(), UUID.randomUUID());
        String key = base + "." + m.ext();
        String thumbKey = base + "_thumb.jpg";
        long size;
        try {
            size = Files.size(original);
            store.put(List.of(new BlobStore.Upload(key, original, m.contentType()), new BlobStore.Upload(thumbKey, thumb, "image/jpeg")));
        } catch (IOException e) {
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "UPLOAD_FAILED", "Không đọc được file tải lên");
        } catch (StorageException e) {
            log.warn("Upload to {} failed: {}", provider, e.getMessage());
            deleteQuietly(store, key);
            throw new ApiException(HttpStatus.BAD_GATEWAY, "STORAGE_FAILED", "Không tải được lên nơi lưu trữ, hãy thử lại");
        }
        var keys = new GeneratedKeyHolder();
        try {
            jdbc.sql("INSERT INTO media (kind, provider, object_key, thumb_key, content_type, size_bytes, width, height, "
                    + "caption, group_id, taken_at, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
                .params(m.contentType().startsWith("video/") ? "VIDEO" : "IMAGE", provider.name(), key, thumbKey,
                    m.contentType(), size, m.width(), m.height(), m.caption(), m.groupId(),
                    Utc.db(m.takenAt()), Utc.now(), userId)
                .update(keys);
        } catch (RuntimeException e) {
            // Do not leave orphaned objects in the bucket when the row could not be written.
            deleteQuietly(store, key);
            deleteQuietly(store, thumbKey);
            throw e;
        }
        long id = keys.getKey().longValue();
        // Placeholder thumbnails (files the browser could not decode) come without a width: never fingerprinted.
        if (m.contentType().startsWith("image/") && m.width() != null && m.height() != null) {
            try {
                similar.fingerprintAndAssign(id, thumb);
            } catch (RuntimeException e) {
                log.warn("Fingerprint of {} failed: {}", id, e.getClass().getSimpleName());
            }
        }
        return view(row(id));
    }

    /**
     * One page of a list (all, an album or the ungrouped), newest first. Look-alike photos fold into their newest
     * member within that list, which carries how many it stands for; {@code similarGroup} lists one group unfolded
     * and {@code similar} keeps only groups of two or more.
     */
    public Page list(Long groupId, boolean ungrouped, Long similarGroup, boolean similar, String cursor, int limit) {
        limit = Math.clamp(limit, 1, 100);
        var q = new java.util.HashMap<String, Object>();
        // Every list and every fold counts live items only: the trash is invisible here.
        String album = " AND %1$s.deleted_at IS NULL";
        if (groupId != null) {
            album += " AND %1$s.group_id = :groupId";
            q.put("groupId", groupId);
        } else if (ungrouped) {
            album += " AND %1$s.group_id IS NULL";
        }
        StringBuilder where = new StringBuilder(" WHERE 1=1").append(album.formatted("m"));
        if (similarGroup != null) {
            where.append(" AND m.similar_group = :similarGroup");
            q.put("similarGroup", similarGroup);
        } else {
            where.append(" AND (m.similar_group IS NULL OR NOT EXISTS (SELECT 1 FROM media n WHERE n.similar_group = m.similar_group")
                .append(album.formatted("n"))
                .append(" AND (n.taken_at > m.taken_at OR (n.taken_at = m.taken_at AND n.id > m.id))))");
        }
        if (similar) {
            where.append(" AND m.similar_group IS NOT NULL AND EXISTS (SELECT 1 FROM media o WHERE o.similar_group = m.similar_group")
                .append(" AND o.id <> m.id").append(album.formatted("o")).append(")");
        }
        if (cursor != null && !cursor.isBlank()) {
            String[] parts = cursor.split("_");
            try {
                q.put("t", Utc.db(Instant.ofEpochMilli(Long.parseLong(parts[0]))));
                q.put("id", Long.parseLong(parts[1]));
            } catch (RuntimeException e) {
                throw ApiException.badRequest("INVALID_CURSOR", "Tham số không hợp lệ");
            }
            where.append(" AND (m.taken_at < :t OR (m.taken_at = :t AND m.id < :id))");
        }
        q.put("limit", limit + 1);
        String count = "CASE WHEN m.similar_group IS NULL THEN 1 ELSE (SELECT COUNT(*) FROM media c WHERE c.similar_group = "
            + "m.similar_group" + album.formatted("c") + ") END AS similar_count";
        List<MediaRow> rows = jdbc.sql("SELECT " + COLUMNS + ", " + count + " FROM media m" + where
                + " ORDER BY m.taken_at DESC, m.id DESC LIMIT :limit")
            .params(q).query(MediaRow.class).list();
        String next = null;
        if (rows.size() > limit) {
            rows = rows.subList(0, limit);
            MediaRow last = rows.getLast();
            next = Utc.instant(last.takenAt()).toEpochMilli() + "_" + last.id();
        }
        return new Page(rows.stream().map(this::view).toList(), next);
    }

    public MediaView update(long id, String caption, Long groupId) {
        requireGroup(groupId);
        int n = jdbc.sql("UPDATE media SET caption = ?, group_id = ? WHERE id = ?").params(caption(caption), groupId, id).update();
        if (n == 0) throw ApiException.notFound();
        return view(row(id));
    }

    public MediaView notSimilar(long id) {
        if (!similar.split(id)) throw ApiException.notFound();
        return view(row(id));
    }

    public int move(List<Long> ids, Long groupId) {
        if (ids == null || ids.isEmpty() || ids.size() > 500) throw ApiException.badRequest("INVALID_IDS", "Chọn từ 1 đến 500 mục");
        requireGroup(groupId);
        return jdbc.sql("UPDATE media SET group_id = :groupId WHERE id IN (:ids)")
            .param("groupId", groupId).param("ids", ids).update();
    }

    /** Moves one item to the trash; 404 when there is no such live item. */
    public void delete(long id) {
        if (trash(List.of(id)) == 0) throw ApiException.notFound();
    }

    /** Moves items to the trash: hidden everywhere, stored objects kept. Unknown or already trashed ids are skipped. */
    public int trash(List<Long> ids) {
        return jdbc.sql("UPDATE media SET deleted_at = :now WHERE id IN (:ids) AND deleted_at IS NULL")
            .param("now", Utc.now()).param("ids", ids).update();
    }

    public int restore(List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 500) throw ApiException.badRequest("INVALID_IDS", "Chọn từ 1 đến 500 mục");
        return jdbc.sql("UPDATE media SET deleted_at = NULL WHERE id IN (:ids) AND deleted_at IS NOT NULL").param("ids", ids).update();
    }

    /**
     * The trash, most recently deleted first.
     * ponytail: the newest 200 only; page it like the feed if the trash ever holds more.
     */
    public List<MediaView> trashed() {
        return jdbc.sql("SELECT " + COLUMNS + ", 1 AS similar_count FROM media m WHERE m.deleted_at IS NOT NULL "
                + "ORDER BY m.deleted_at DESC, m.id DESC LIMIT 200")
            .query(MediaRow.class).list().stream().map(this::view).toList();
    }

    /** Up to 12 live photos and videos taken on today's day and month (Vietnam time) in earlier years, newest first. */
    public List<MediaView> onThisDay() {
        LocalDate today = LocalDate.now(VIETNAM);
        // Vietnam has no daylight saving: +7 h turns the stored UTC time into the Vietnamese date.
        return jdbc.sql("SELECT " + COLUMNS + ", 1 AS similar_count FROM media m WHERE m.deleted_at IS NULL "
                + "AND MONTH(m.taken_at + INTERVAL 7 HOUR) = :month AND DAY(m.taken_at + INTERVAL 7 HOUR) = :day "
                + "AND YEAR(m.taken_at + INTERVAL 7 HOUR) < :year ORDER BY m.taken_at DESC, m.id DESC LIMIT 12")
            .param("month", today.getMonthValue()).param("day", today.getDayOfMonth()).param("year", today.getYear())
            .query(MediaRow.class).list().stream().map(this::view).toList();
    }

    /** Deletes what has waited in the trash past {@link #TRASH_KEEP}, a batch at a time; a storage error waits for the next run. */
    @Scheduled(initialDelay = 300_000, fixedDelay = 21_600_000)
    void purgeExpiredOnSchedule() {
        int n = purgeExpired();
        if (n > 0) log.info("Emptied {} items from the trash", n);
    }

    public int purgeExpired() {
        int done = 0;
        while (true) {
            List<Long> ids = jdbc.sql("SELECT id FROM media WHERE deleted_at < ? ORDER BY deleted_at LIMIT 20")
                .param(Utc.db(Instant.now().minus(TRASH_KEEP))).query(Long.class).list();
            if (ids.isEmpty()) return done;
            try {
                done += deleteAll(ids);
            } catch (ApiException e) {
                log.warn("Emptying the trash stopped: {}", e.code());
                return done;
            }
        }
    }

    /**
     * Deletes trashed items for good, one at a time, skipping ids that are not in the trash. The first failure stops
     * the batch; what was deleted before it stays deleted, and leaves Cloudflare's cache in one purge.
     * ponytail: each object is its own storage call (a Hub commit each), so a full batch can take minutes behind a
     * 100 s proxy timeout; group the keys into one Hub commit / S3 DeleteObjects if that bites.
     */
    public int deleteAll(List<Long> ids) {
        List<String> gone = new ArrayList<>();
        int deleted = 0;
        try {
            for (long id : ids) {
                MediaRow r = jdbc.sql("SELECT " + COLUMNS + ", 1 AS similar_count FROM media m WHERE m.id = ? AND m.deleted_at IS NOT NULL")
                    .param(id).query(MediaRow.class).optional().orElse(null);
                if (r == null) continue;
                remove(r);
                gone.addAll(cachedUrls(r));
                deleted++;
            }
        } finally {
            purge.purge(gone);
        }
        return deleted;
    }

    /** Deletes the stored objects, then the row. */
    private void remove(MediaRow r) {
        BlobStore store = stores.get(StorageProvider.valueOf(r.provider()));
        try {
            deleteIfPresent(store, r.objectKey());
            deleteIfPresent(store, r.thumbKey());
        } catch (StorageException e) {
            log.warn("Delete from {} failed: {}", r.provider(), e.getMessage());
            throw new ApiException(HttpStatus.BAD_GATEWAY, "STORAGE_FAILED", "Không xoá được trên nơi lưu trữ, hãy thử lại");
        }
        jdbc.sql("DELETE FROM app_setting WHERE name = 'banner_media_id' AND value = ?").param(String.valueOf(r.id())).update();
        jdbc.sql("DELETE FROM media WHERE id = ?").param(r.id()).update();
    }

    /** The URLs Cloudflare may have cached for an item. */
    private List<String> cachedUrls(MediaRow r) {
        return List.of(urls.original(r.id(), r.objectKey()), urls.thumb(r.id()));
    }

    public MediaRow row(long id) {
        return jdbc.sql("SELECT " + COLUMNS + ", 1 AS similar_count FROM media m WHERE m.id = ?").param(id).query(MediaRow.class).optional()
            .orElseThrow(ApiException::notFound);
    }

    MediaView view(MediaRow r) {
        return new MediaView(r.id(), r.kind(), r.contentType(), r.width(), r.height(), r.caption(), r.groupId(),
            Utc.instant(r.takenAt()), Utc.instant(r.createdAt()), r.provider(), urls.original(r.id(), r.objectKey()), urls.thumb(r.id()),
            r.similarGroup(), r.similarCount(), r.deletedAt() == null ? null : Utc.instant(r.deletedAt()));
    }

    private void requireGroup(Long groupId) {
        if (groupId != null && jdbc.sql("SELECT COUNT(*) FROM memory_group WHERE id = ?").param(groupId)
            .query(Integer.class).single() == 0) {
            throw ApiException.badRequest("INVALID_GROUP", "Nhóm không tồn tại");
        }
    }

    private static String caption(String caption) {
        if (caption == null || caption.isBlank()) return null;
        String c = caption.strip();
        if (c.length() > MAX_CAPTION) throw ApiException.badRequest("CAPTION_TOO_LONG", "Lời nhắn tối đa 2000 ký tự");
        return c;
    }

    private static Integer dimension(Integer v) {
        return v == null || v < 1 || v > 50_000 ? null : v;
    }

    private static void deleteIfPresent(BlobStore store, String key) {
        try {
            store.delete(key);
        } catch (StorageNotFoundException ignored) {
            // Already gone.
        }
    }

    private static void deleteQuietly(BlobStore store, String key) {
        try {
            store.delete(key);
        } catch (RuntimeException ignored) {
            // Best effort cleanup; the upload error is what the caller reports.
        }
    }
}
