package com.kira.smartlife.media;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.jobs.OutboxWriter;
import java.net.URI;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Upload → complete → READY (spec §11). Public renditions are keyed by content hash, so two assets of the same image
 * share them; a delete removes shared files only when no other live asset uses them.
 */
@Service
public class MediaService {

  private static final Logger log = LoggerFactory.getLogger(MediaService.class);

  public static final long MAX_BYTES = 15L * 1024 * 1024;
  public static final Duration UPLOAD_TTL = Duration.ofMinutes(10);
  static final Map<String, String> EXT = Map.of("image/jpeg", "jpg", "image/png", "png", "image/webp", "webp");
  private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("yyyy/MM").withZone(ZoneOffset.UTC);

  public record Asset(long id, String provider, String objectKey, String status, String mimeType, Long sizeBytes,
                      String sha256, Integer width, Integer height, List<Integer> widths, String rights,
                      Instant rightsExpireAt, String alt, long version) {}

  public record Upload(long assetId, URI uploadUrl, String objectKey) {}

  private final JdbcClient jdbc;
  private final MediaStore store;
  private final ImageProcessor images;
  private final AuditLog audit;
  private final OutboxWriter outbox;
  private final Clock clock;

  public MediaService(JdbcClient jdbc, MediaStore store, ImageProcessor images, AuditLog audit, OutboxWriter outbox,
                      Clock clock) {
    this.jdbc = jdbc;
    this.store = store;
    this.images = images;
    this.audit = audit;
    this.outbox = outbox;
    this.clock = clock;
  }

  @Transactional
  public Upload createUpload(String mimeType, long sizeBytes, String rights, Instant rightsExpireAt, String alt,
                             long actorId) {
    String ext = EXT.get(mimeType);
    if (ext == null) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TYPE_NOT_ALLOWED",
          "Chỉ nhận ảnh JPEG, PNG hoặc WebP.");
    }
    if (sizeBytes < 1 || sizeBytes > MAX_BYTES) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TOO_LARGE", "Ảnh tối đa 15 MB.");
    }
    String key = "tmp/" + UUID.randomUUID() + "." + ext;
    long id = jdbc.sql("""
            INSERT INTO media_asset (provider, object_key, mime_type, rights, rights_expire_at, alt, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id""")
        .params(store.provider().name(), key, mimeType, blankToNull(rights), ts(rightsExpireAt), blankToNull(alt),
            actorId)
        .query(Long.class).single();
    audit.record(actorId, "UPLOAD", "MEDIA", id, null, find(id));
    return new Upload(id, store.presignPut(key, UPLOAD_TTL), key);
  }

  /** Rights and alt only; the image itself never changes after READY. */
  @Transactional
  public Asset updateMeta(long id, long expectedVersion, String rights, Instant rightsExpireAt, String alt,
                          long actorId) {
    Asset before = find(id);
    int rows = jdbc.sql("""
            UPDATE media_asset SET rights = ?, rights_expire_at = ?, alt = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ? AND status IN ('PENDING', 'READY')""")
        .params(blankToNull(rights), ts(rightsExpireAt), blankToNull(alt), id, expectedVersion).update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    Asset after = find(id);
    audit.record(actorId, "UPDATE", "MEDIA", id, before, after);
    changed(after);
    return after;
  }

  /**
   * Checks the uploaded bytes (size, magic bytes, declared type, pixels), re-encodes them and stores the original and
   * the renditions. Completing a READY asset again returns it unchanged.
   */
  // ponytail: giữ khóa dòng (và 1 kết nối DB) trong lúc chạy vips; tải lên bị từ chối để lại file tmp/ và dòng
  // PENDING. Xử lý ảnh ngoài khóa và thêm job dọn tmp/ quá 1 ngày khi lượng upload đáng kể.
  @Transactional
  public Asset complete(long id, long actorId) {
    Asset a = jdbc.sql(SELECT + " WHERE id = ? FOR UPDATE").param(id).query(MediaService::map).optional()
        .orElseThrow(MediaService::notFound);
    if (a.status().equals("READY")) {
      return a;
    }
    if (!a.status().equals("PENDING")) {
      throw new DomainException(HttpStatus.CONFLICT, "MEDIA_NOT_PENDING", "Ảnh này không còn chờ xử lý.");
    }
    if (a.rights() == null) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_RIGHTS_REQUIRED",
          "Cần khai báo quyền sử dụng ảnh trước khi hoàn tất.");
    }
    byte[] bytes;
    try {
      bytes = store.read(a.objectKey(), MAX_BYTES).orElseThrow(() -> new DomainException(
          HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_NOT_UPLOADED", "Chưa nhận được tệp ảnh."));
    } catch (MediaStore.TooLargeException e) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TOO_LARGE", "Ảnh tối đa 15 MB.");
    }
    String detected = sniff(bytes);
    if (detected == null) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TYPE_NOT_ALLOWED",
          "Tệp không phải ảnh JPEG, PNG hoặc WebP.");
    }
    if (!detected.equals(a.mimeType())) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "MEDIA_TYPE_MISMATCH",
          "Loại tệp không khớp với loại đã khai báo.");
    }
    ImageProcessor.Processed p = images.process(bytes, EXT.get(detected));
    String sha = sha256(bytes);
    String month = MONTH.format(clock.instant());
    String originalKey = "originals/" + month + "/" + sha + "-" + id + ".webp";
    store.put(originalKey, p.original(), "image/webp");
    for (Map.Entry<Integer, byte[]> r : p.renditions().entrySet()) {
      store.put(publicKey(month, sha, r.getKey()), r.getValue(), "image/webp");
    }
    deleteAfterCommit(a.objectKey());
    jdbc.sql("""
            UPDATE media_asset SET status = 'READY', object_key = ?, size_bytes = ?, sha256 = ?, width = ?, height = ?,
                   widths = ?, version = version + 1, updated_at = now()
             WHERE id = ?""")
        .params(originalKey, (long) bytes.length, sha, p.width(), p.height(),
            p.renditions().keySet().toArray(Integer[]::new), id)
        .update();
    Asset after = find(id);
    audit.record(actorId, "COMPLETE", "MEDIA", id, a, after);
    return after;
  }

  /** Normal delete: refused while anything shows the asset. */
  @Transactional
  public void delete(long id, long expectedVersion, long actorId) {
    Asset a = find(id);
    boolean used = jdbc.sql("SELECT EXISTS (SELECT 1 FROM media_usage WHERE media_id = ?)").param(id)
        .query(Boolean.class).single();
    if (used) {
      throw new DomainException(HttpStatus.CONFLICT, "MEDIA_IN_USE",
          "Ảnh đang được dùng. Hãy gỡ khỏi các trang trước khi xóa.");
    }
    retire(a, expectedVersion, "DELETED", actorId, null);
  }

  /** Emergency takedown (ADMIN): works even while in use, and takes down every copy of the same image. */
  @Transactional
  public void revoke(long id, long expectedVersion, String reason, long actorId) {
    Asset a = find(id);
    retire(a, expectedVersion, "REVOKED", actorId, reason);
    if (a.sha256() != null) {
      List<Long> twins = jdbc.sql("""
              UPDATE media_asset SET status = 'REVOKED', version = version + 1, updated_at = now()
               WHERE sha256 = ? AND id <> ? AND status IN ('PENDING', 'READY') RETURNING id""")
          .params(a.sha256(), id).query(Long.class).list();
      for (long twin : twins) {
        Asset t = find(twin);
        deleteAfterCommit(t.objectKey());
        if (t.objectKey().startsWith("originals/")) {
          for (int w : t.widths()) {
            deleteAfterCommit(publicKey(month(t), t.sha256(), w));
          }
        }
        audit.record(actorId, "REVOKE", "MEDIA", twin, null, Map.of("reason", reason, "sameImageAs", id));
        changed(t);
      }
    }
  }

  private void retire(Asset a, long expectedVersion, String status, long actorId, String reason) {
    int rows = jdbc.sql("""
            UPDATE media_asset SET status = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ? AND status IN ('PENDING', 'READY')""")
        .params(status, a.id(), expectedVersion).update();
    if (rows == 0) {
      throw ETags.versionConflict(a);
    }
    deleteAfterCommit(a.objectKey());
    if (a.sha256() != null) {
      boolean shared = status.equals("DELETED") && jdbc.sql("""
              SELECT EXISTS (SELECT 1 FROM media_asset WHERE sha256 = ? AND id <> ? AND status = 'READY'
                              AND object_key LIKE ?)""")
          .params(a.sha256(), a.id(), "originals/" + month(a) + "/%").query(Boolean.class).single();
      if (!shared) {
        for (int w : a.widths()) {
          deleteAfterCommit(publicKey(month(a), a.sha256(), w));
        }
      }
    }
    Asset after = find(a.id());
    audit.record(actorId, status.equals("DELETED") ? "DELETE" : "REVOKE", "MEDIA", a.id(), a,
        reason == null ? after : Map.of("asset", after, "reason", reason));
    changed(after);
  }

  /**
   * Files go only once the row change is committed: a rollback then never leaves a READY row without its files or
   * lose an upload. A failed delete leaves an orphan for the cleanup job, never a broken page.
   */
  private void deleteAfterCommit(String key) {
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCommit() {
        try {
          store.delete(key);
        } catch (RuntimeException e) {
          log.warn("Media object not deleted; left for cleanup: {}", key);
        }
      }
    });
  }

  /** Pages showing the asset must be revalidated (and purged on revoke). */
  private void changed(Asset a) {
    outbox.append("MEDIA_CHANGED", a.id(), a.version(), Map.of("aggregateId", a.id(), "version", a.version()));
  }

  /** Newest first; {@code status} null lists every status. */
  public List<Asset> list(String status, int page, int size) {
    return jdbc.sql(SELECT + " " + """
         WHERE (CAST(:status AS text) IS NULL OR status = :status)
         ORDER BY created_at DESC, id DESC LIMIT :size OFFSET :offset""")
        .param("status", status).param("size", size).param("offset", (long) page * size)
        .query(MediaService::map).list();
  }

  public Asset find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(MediaService::map).optional()
        .orElseThrow(MediaService::notFound);
  }

  public static String publicKey(String month, String sha, int width) {
    return "public/" + month + "/" + sha + "-" + width + ".webp";
  }

  /** originals/yyyy/MM/... → yyyy/MM: renditions live in the month the asset was completed. */
  private static String month(Asset a) {
    return month(a.objectKey());
  }

  private static String month(String originalKey) {
    String[] parts = originalKey.split("/");
    return parts[1] + "/" + parts[2];
  }

  /** The public rendition key of a READY asset, from its original's key. */
  public static String renditionKey(String originalKey, String sha, int width) {
    return publicKey(month(originalKey), sha, width);
  }

  /** The type the bytes really are, by magic number; SVG, HTML, text and everything else is null. */
  static String sniff(byte[] b) {
    if (b.length >= 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) {
      return "image/jpeg";
    }
    if (b.length >= 8 && Arrays.equals(Arrays.copyOf(b, 8),
        new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'})) {
      return "image/png";
    }
    if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
        && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
      return "image/webp";
    }
    return null;
  }

  private static final String SELECT = """
      SELECT id, provider, object_key, status, mime_type, size_bytes, sha256, width, height, widths, rights,
             rights_expire_at, alt, version
        FROM media_asset""";

  private static Asset map(ResultSet rs, int row) throws SQLException {
    Array arr = rs.getArray("widths");
    List<Integer> widths = new ArrayList<>();
    for (Object o : (Object[]) arr.getArray()) {
      widths.add(((Number) o).intValue());
    }
    Timestamp exp = rs.getTimestamp("rights_expire_at");
    return new Asset(rs.getLong("id"), rs.getString("provider"), rs.getString("object_key"), rs.getString("status"),
        rs.getString("mime_type"), rs.getObject("size_bytes", Long.class), rs.getString("sha256"),
        rs.getObject("width", Integer.class), rs.getObject("height", Integer.class), widths, rs.getString("rights"),
        exp == null ? null : exp.toInstant(), rs.getString("alt"), rs.getLong("version"));
  }

  private static DomainException notFound() {
    return new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy ảnh.");
  }

  private static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String blankToNull(String s) {
    return s == null || s.isBlank() ? null : s.strip();
  }

  private static Timestamp ts(Instant i) {
    return i == null ? null : Timestamp.from(i);
  }
}
