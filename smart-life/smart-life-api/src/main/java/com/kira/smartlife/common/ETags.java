package com.kira.smartlife.common;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/**
 * Optimistic locking over HTTP (spec §9.1): the row's {@code version} is the strong ETag; writes must send it back in
 * {@code If-Match}. Writers update {@code ... WHERE id = ? AND version = ?} and call {@link #versionConflict} on 0 rows.
 */
public final class ETags {

  private ETags() {}

  public static String of(long version) {
    return "\"" + version + "\"";
  }

  public static long requireIfMatch(HttpServletRequest req) {
    String header = req.getHeader(HttpHeaders.IF_MATCH);
    if (header == null || header.isBlank()) {
      throw new DomainException(HttpStatus.PRECONDITION_REQUIRED, "PRECONDITION_REQUIRED",
          "Thiếu phiên bản (If-Match). Hãy tải lại dữ liệu rồi thử lại.");
    }
    String v = header.strip();
    if (v.length() < 3 || v.charAt(0) != '"' || v.charAt(v.length() - 1) != '"') {
      throw badHeader();
    }
    try {
      return Long.parseLong(v.substring(1, v.length() - 1));
    } catch (NumberFormatException e) {
      throw badHeader();
    }
  }

  /** 412 with the server's current representation, so the client can show what changed. */
  public static DomainException versionConflict(Object current) {
    return new DomainException(HttpStatus.PRECONDITION_FAILED, "VERSION_CONFLICT",
        "Dữ liệu đã được người khác sửa. Hãy xem bản mới nhất.", null, current);
  }

  private static DomainException badHeader() {
    return new DomainException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "If-Match không hợp lệ.");
  }
}
