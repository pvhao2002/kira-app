package com.kira.smartlife.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.kira.smartlife.support.PostgresTestBase;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;

class IdempotencyServiceTest extends PostgresTestBase {

  record Published(long version, String note) {}

  @Autowired IdempotencyService idem;

  private static byte[] body(String s) {
    return s.getBytes(StandardCharsets.UTF_8);
  }

  @Test
  void sameKeySamePayloadRunsActionOnce() {
    String key = UUID.randomUUID().toString();
    AtomicInteger calls = new AtomicInteger();

    Published first = idem.run(key, 1, "POST /x", body("{\"a\":1}"), Published.class,
        () -> new Published(calls.incrementAndGet(), "đã xuất bản"));
    Published second = idem.run(key, 1, "POST /x", body("{\"a\":1}"), Published.class,
        () -> new Published(calls.incrementAndGet(), "đã xuất bản"));

    assertThat(calls).hasValue(1);
    assertThat(second).isEqualTo(first);
  }

  @Test
  void sameKeyDifferentPayloadIs409() {
    String key = UUID.randomUUID().toString();
    idem.run(key, 1, "POST /x", body("{\"a\":1}"), Published.class, () -> new Published(1, "a"));

    assertThatThrownBy(() -> idem.run(key, 1, "POST /x", body("{\"a\":2}"), Published.class,
        () -> new Published(2, "b")))
        .isInstanceOfSatisfying(DomainException.class, e -> {
          assertThat(e.status()).isEqualTo(HttpStatus.CONFLICT);
          assertThat(e.code()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
        });
  }

  @Test
  void sameKeyOtherActorIsIndependent() {
    String key = UUID.randomUUID().toString();
    AtomicInteger calls = new AtomicInteger();
    idem.run(key, 1, "POST /x", body("{}"), Published.class, () -> new Published(calls.incrementAndGet(), ""));
    idem.run(key, 2, "POST /x", body("{}"), Published.class, () -> new Published(calls.incrementAndGet(), ""));
    assertThat(calls).hasValue(2);
  }

  @Test
  void completedKeyReturnsFirstResultEvenAfterVersionMoved() {
    String key = UUID.randomUUID().toString();
    AtomicLong version = new AtomicLong(7);
    long ifMatch = 7;
    // The If-Match check lives inside the action, so a completed key answers before it runs.
    var action = (java.util.function.Supplier<Published>) () -> {
      if (version.get() != ifMatch) {
        throw ETags.versionConflict(null);
      }
      return new Published(version.incrementAndGet(), "ok");
    };

    Published first = idem.run(key, 1, "POST /publish", body("{\"revisionId\":701}"), Published.class, action);
    version.set(12); // someone else edited since

    Published retry = idem.run(key, 1, "POST /publish", body("{\"revisionId\":701}"), Published.class, action);
    assertThat(retry).isEqualTo(first).isEqualTo(new Published(8, "ok"));
  }

  @Test
  void failedActionLeavesKeyUsable() {
    String key = UUID.randomUUID().toString();
    assertThatThrownBy(() -> idem.run(key, 1, "POST /x", body("{}"), Published.class, () -> {
      throw new DomainException(HttpStatus.CONFLICT, "X", "x");
    })).isInstanceOf(DomainException.class);

    Published ok = idem.run(key, 1, "POST /x", body("{}"), Published.class, () -> new Published(1, "retry"));
    assertThat(ok.note()).isEqualTo("retry");
  }

  @Test
  void concurrentSameKeyRunsOnce() {
    String key = UUID.randomUUID().toString();
    AtomicInteger calls = new AtomicInteger();
    var action = (java.util.function.Supplier<Published>) () -> {
      int n = calls.incrementAndGet();
      try {
        Thread.sleep(300);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
      return new Published(n, "");
    };
    var a = CompletableFuture.supplyAsync(() -> idem.run(key, 1, "POST /x", body("{}"), Published.class, action));
    var b = CompletableFuture.supplyAsync(() -> idem.run(key, 1, "POST /x", body("{}"), Published.class, action));

    assertThat(a.join()).isEqualTo(b.join());
    assertThat(calls).hasValue(1);
  }

  @Test
  void blankOrLongKeyIsRejected() {
    assertThatThrownBy(() -> idem.run(" ", 1, "POST /x", body("{}"), Published.class, () -> null))
        .isInstanceOf(DomainException.class);
    assertThatThrownBy(() -> idem.run("k".repeat(101), 1, "POST /x", body("{}"), Published.class, () -> null))
        .isInstanceOf(DomainException.class);
  }
}
