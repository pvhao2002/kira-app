package com.kira.smartlife.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotency-Key (spec §9.1). The record row and the action share one transaction: a concurrent request with the same
 * key blocks on the row's unique index until the first commits, then reads its stored result; a failed action rolls
 * the row back, so the key can be retried.
 */
@Service
public class IdempotencyService {

  public static final String HEADER = "Idempotency-Key";
  static final Duration TTL = Duration.ofHours(24);

  private record Stored(String fingerprint, String response) {}

  private final JdbcClient jdbc;
  private final ObjectMapper json;
  private final Clock clock;

  public IdempotencyService(JdbcClient jdbc, ObjectMapper json, Clock clock) {
    this.jdbc = jdbc;
    this.json = json;
    this.clock = clock;
  }

  /**
   * Runs {@code action} once per (actor, key). Put the If-Match check inside {@code action}: a completed key returns
   * its first result before the version is compared.
   */
  @Transactional
  public <T> T run(String key, long actorId, String route, byte[] canonicalPayload, Class<T> resultType,
                   Supplier<T> action) {
    if (key == null || key.isBlank() || key.length() > 100) {
      throw new DomainException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_INVALID", "Idempotency-Key không hợp lệ.");
    }
    String fingerprint = fingerprint(route, canonicalPayload);
    Instant now = clock.instant();

    jdbc.sql("DELETE FROM idempotency_record WHERE actor_id = ? AND idem_key = ? AND expires_at <= ?")
        .params(actorId, key, Timestamp.from(now)).update();
    int inserted = jdbc.sql("""
            INSERT INTO idempotency_record (actor_id, idem_key, route, fingerprint, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (actor_id, idem_key) DO NOTHING""")
        .params(actorId, key, route, fingerprint, Timestamp.from(now), Timestamp.from(now.plus(TTL))).update();

    if (inserted == 0) {
      Stored stored = jdbc.sql("SELECT fingerprint, response::text AS response FROM idempotency_record"
              + " WHERE actor_id = ? AND idem_key = ?")
          .params(actorId, key).query(Stored.class).single();
      if (!stored.fingerprint().equals(fingerprint)) {
        throw new DomainException(HttpStatus.CONFLICT, "IDEMPOTENCY_KEY_REUSED",
            "Idempotency-Key này đã dùng cho một yêu cầu khác.");
      }
      return read(stored.response(), resultType);
    }

    T result = action.get();
    jdbc.sql("UPDATE idempotency_record SET response = ?::jsonb WHERE actor_id = ? AND idem_key = ?")
        .params(write(result), actorId, key).update();
    return result;
  }

  public static String requireKey(HttpServletRequest req) {
    String key = req.getHeader(HEADER);
    if (key == null || key.isBlank()) {
      throw new DomainException(HttpStatus.PRECONDITION_REQUIRED, "IDEMPOTENCY_KEY_REQUIRED",
          "Thiếu Idempotency-Key.");
    }
    return key;
  }

  private static String fingerprint(String route, byte[] payload) {
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      sha.update(route.getBytes(StandardCharsets.UTF_8));
      sha.update((byte) '\n');
      sha.update(payload);
      return HexFormat.of().formatHex(sha.digest());
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private String write(Object value) {
    try {
      return json.writeValueAsString(value);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Cannot store idempotent result", e);
    }
  }

  private <T> T read(String value, Class<T> type) {
    try {
      return json.readValue(value, type);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("Cannot read idempotent result", e);
    }
  }
}
