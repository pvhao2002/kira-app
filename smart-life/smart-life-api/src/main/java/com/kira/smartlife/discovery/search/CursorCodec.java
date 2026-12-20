package com.kira.smartlife.discovery.search;

import com.kira.smartlife.common.DomainException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Opaque search cursor (spec §8.3 F): base64url("v1|queryHash|filterHash|sort|offset|issuedAt") + "." + HMAC-SHA256.
 * No server-side snapshot: each page recomputes the ranking and cuts at the offset. Holds no PII, only hashes.
 * ponytail: key drawn at startup, so a restart invalidates open cursors (the UI restarts the query on 400/410);
 * read it from a *_FILE secret when the API runs more than one instance.
 */
@Component
public class CursorCodec {

  public static final Duration TTL = Duration.ofMinutes(15);

  public record Cursor(String queryHash, String filterHash, String sort, int offset, Instant issuedAt) {}

  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder B64D = Base64.getUrlDecoder();

  private final Clock clock;
  private final SecretKeySpec key;

  public CursorCodec(Clock clock) {
    this.clock = clock;
    byte[] k = new byte[32];
    new SecureRandom().nextBytes(k);
    this.key = new SecretKeySpec(k, "HmacSHA256");
  }

  public String encode(String queryHash, String filterHash, String sort, int offset, Instant issuedAt) {
    String payload = String.join("|", "v1", queryHash, filterHash, sort, Integer.toString(offset),
        Long.toString(issuedAt.getEpochSecond()));
    byte[] p = payload.getBytes(StandardCharsets.UTF_8);
    return B64.encodeToString(p) + "." + B64.encodeToString(mac(p));
  }

  /** Verifies signature, then query/filter/sort, then age. */
  public Cursor decode(String cursor, String queryHash, String filterHash, String sort) {
    Cursor c = peek(cursor);
    if (!c.queryHash().equals(queryHash) || !c.filterHash().equals(filterHash) || !c.sort().equals(sort)) {
      throw new DomainException(HttpStatus.BAD_REQUEST, "CURSOR_MISMATCH",
          "Trang tiếp theo không thuộc tìm kiếm này. Hãy tìm lại.");
    }
    if (c.issuedAt().plus(TTL).isBefore(clock.instant())) {
      throw new DomainException(HttpStatus.GONE, "CURSOR_EXPIRED", "Kết quả đã cũ. Hãy tìm lại.");
    }
    return c;
  }

  /** Signature check only. */
  public Cursor peek(String cursor) {
    try {
      String[] parts = cursor.split("\\.", -1);
      if (parts.length != 2) throw invalid();
      byte[] p = B64D.decode(parts[0]);
      if (!MessageDigest.isEqual(mac(p), B64D.decode(parts[1]))) throw invalid();
      String[] f = new String(p, StandardCharsets.UTF_8).split("\\|", -1);
      if (f.length != 6 || !f[0].equals("v1")) throw invalid();
      return new Cursor(f[1], f[2], f[3], Integer.parseInt(f[4]), Instant.ofEpochSecond(Long.parseLong(f[5])));
    } catch (IllegalArgumentException e) { // bad base64 or number
      throw invalid();
    }
  }

  private static DomainException invalid() {
    return new DomainException(HttpStatus.BAD_REQUEST, "CURSOR_INVALID", "Trang tiếp theo không hợp lệ. Hãy tìm lại.");
  }

  private byte[] mac(byte[] payload) {
    try {
      Mac m = Mac.getInstance("HmacSHA256");
      m.init(key);
      return m.doFinal(payload);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }
}
