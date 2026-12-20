package com.kira.smartlife.common;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.http.HttpStatus;

/** Observation times (price checked, band verified) are facts about the past; a future one would stay "fresh". */
public final class Dates {

  /** Tolerated clock skew between the operator's machine and the server. */
  public static final Duration SKEW = Duration.ofMinutes(5);

  private Dates() {}

  public static boolean inFuture(Instant at, Clock clock) {
    return at != null && at.isAfter(clock.instant().plus(SKEW));
  }

  public static void requireNotFuture(Instant at, Clock clock) {
    if (inFuture(at, clock)) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "DATE_IN_FUTURE",
          "Thời điểm kiểm tra không được ở tương lai.");
    }
  }
}
