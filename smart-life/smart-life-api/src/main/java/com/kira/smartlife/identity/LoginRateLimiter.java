package com.kira.smartlife.identity;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.kira.smartlife.common.DomainException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * At most 5 login attempts per (email, IP) within 15 minutes; a success clears the count. The attempt is reserved
 * atomically before the password is checked, so parallel guesses cannot slip through a check-then-record gap.
 */
// ponytail: bộ đếm trong process, chỉ đúng khi chạy 1 instance API, và maximumSize có thể đẩy một khóa ra khi bị
// spam email ngẫu nhiên; chuyển sang bảng DB nếu scale ngang hoặc thấy tấn công kiểu đó.
@Component
public class LoginRateLimiter {

  static final int MAX_ATTEMPTS = 5;
  static final Duration WINDOW = Duration.ofMinutes(15);

  private record Attempts(int count, Instant firstAt) {}

  private final Clock clock;
  private final Cache<String, Attempts> attempts = Caffeine.newBuilder()
      .expireAfterWrite(WINDOW).maximumSize(100_000).build();

  public LoginRateLimiter(Clock clock) {
    this.clock = clock;
  }

  /** Counts this attempt, or throws 429 when the window is already used up. */
  public void reserveAttempt(String key) {
    Instant now = clock.instant();
    boolean[] reserved = {false};
    Attempts a = attempts.asMap().compute(key, (k, old) -> {
      if (old == null || !now.isBefore(old.firstAt().plus(WINDOW))) {
        reserved[0] = true;
        return new Attempts(1, now);
      }
      if (old.count() >= MAX_ATTEMPTS) {
        return old;
      }
      reserved[0] = true;
      return new Attempts(old.count() + 1, old.firstAt());
    });
    if (!reserved[0]) {
      throw new DomainException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_ATTEMPTS",
          "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau.",
          Duration.between(now, a.firstAt().plus(WINDOW)), null);
    }
  }

  public void reset(String key) {
    attempts.invalidate(key);
  }
}
