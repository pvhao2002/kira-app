package com.kira.smartlife.jobs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.MutableClock;
import com.kira.smartlife.support.PostgresTestBase;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;

@Import(DeliveryWorkerTest.Consumers.class)
class DeliveryWorkerTest extends PostgresTestBase {

  /** What the test consumer does with each event; tests swap it. */
  interface Behaviour {
    void handle(OutboxEvent e) throws RetryableException, PermanentException;
  }

  static volatile Behaviour behaviour = e -> {};
  static final Map<UUID, AtomicInteger> HANDLED = new ConcurrentHashMap<>();

  @TestConfiguration
  static class Consumers {
    @Bean
    Consumer testConsumer() {
      return new Consumer() {
        @Override public String name() { return "test-consumer"; }
        @Override public Set<String> types() { return Set.of("TEST_EVENT"); }
        @Override public void handle(OutboxEvent e) throws RetryableException, PermanentException {
          HANDLED.computeIfAbsent(e.eventId(), k -> new AtomicInteger()).incrementAndGet();
          behaviour.handle(e);
        }
      };
    }
  }

  @Autowired OutboxWriter outbox;
  @Autowired TransactionTemplate tx;
  @Autowired List<Consumer> consumers;

  MutableClock clock;

  @BeforeEach
  void clean() {
    jdbc.sql("DELETE FROM event_delivery").update();
    jdbc.sql("DELETE FROM outbox_event").update();
    HANDLED.clear();
    behaviour = e -> {};
    clock = new MutableClock(NOW);
  }

  private DeliveryWorker worker(int batch) {
    return new DeliveryWorker(jdbc, consumers, clock, batch);
  }

  private void append(int n) {
    tx.executeWithoutResult(s -> {
      for (int i = 0; i < n; i++) {
        outbox.append("TEST_EVENT", 1000 + i, 1, Map.of("aggregateId", 1000 + i, "version", 1));
      }
    });
  }

  private Map<String, Object> delivery() {
    return jdbc.sql("SELECT state, attempts, next_run_at, last_error FROM event_delivery").query().singleRow();
  }

  @Test
  void appendOutsideTransactionFails() {
    assertThatThrownBy(() -> outbox.append("TEST_EVENT", 1, 1, Map.of()))
        .isInstanceOf(IllegalTransactionStateException.class);
  }

  @Test
  void appendCreatesOneDeliveryPerSubscribedConsumerWithIdsOnly() {
    append(1);
    tx.executeWithoutResult(s -> outbox.append("NOBODY_LISTENS", 1, 1, Map.of()));
    assertThat(jdbc.sql("SELECT consumer FROM event_delivery").query(String.class).list())
        .containsExactly("test-consumer");
    assertThat(jdbc.sql("SELECT payload::text FROM outbox_event WHERE type = 'TEST_EVENT'").query(String.class).single())
        .isEqualTo("{\"version\": 1, \"aggregateId\": 1000}");
  }

  @Test
  void twoWorkersNeverHandleSameDeliveryTwice() {
    append(40);
    behaviour = e -> java.util.concurrent.locks.LockSupport.parkNanos(2_000_000);
    DeliveryWorker a = worker(3);
    DeliveryWorker b = worker(3);
    var fa = CompletableFuture.runAsync(() -> { while (a.pollOnce() > 0) { } });
    var fb = CompletableFuture.runAsync(() -> { while (b.pollOnce() > 0) { } });
    CompletableFuture.allOf(fa, fb).join();

    assertThat(HANDLED).hasSize(40);
    assertThat(HANDLED.values()).allMatch(c -> c.get() == 1);
    assertThat(jdbc.sql("SELECT count(*) FROM event_delivery WHERE state = 'DONE'").query(Long.class).single())
        .isEqualTo(40);
  }

  @Test
  void expiredLeaseIsReclaimed() {
    append(1);
    DeliveryWorker crashed = worker(10);
    DeliveryWorker other = worker(10);

    assertThat(crashed.claim()).hasSize(1); // claimed, then the process dies before handling
    assertThat(other.claim()).isEmpty();    // lease still held

    clock.advance(DeliveryWorker.LEASE.plusSeconds(1));
    List<DeliveryWorker.Claimed> reclaimed = other.claim();
    assertThat(reclaimed).hasSize(1);
    assertThat(reclaimed.getFirst().attempts()).isEqualTo(2);
  }

  @Test
  void staleLeaseAckIsIgnored() {
    append(1);
    DeliveryWorker slow = worker(10);
    DeliveryWorker fresh = worker(10);
    DeliveryWorker.Claimed old = slow.claim().getFirst();
    clock.advance(DeliveryWorker.LEASE.plusSeconds(1));
    DeliveryWorker.Claimed current = fresh.claim().getFirst();

    behaviour = e -> { throw new PermanentException("late failure"); };
    slow.process(old); // its lease was taken over: the DEAD verdict must not land
    assertThat(delivery().get("state")).isEqualTo("PENDING");

    behaviour = e -> {};
    fresh.process(current);
    assertThat(delivery().get("state")).isEqualTo("DONE");
  }

  @Test
  void permanentErrorGoesDeadWithoutRetry() {
    append(1);
    behaviour = e -> { throw new PermanentException("bad config"); };
    worker(10).pollOnce();

    Map<String, Object> d = delivery();
    assertThat(d.get("state")).isEqualTo("DEAD");
    assertThat(d.get("attempts")).isEqualTo(1);
    assertThat((String) d.get("last_error")).contains("bad config");
  }

  @Test
  void retryableErrorBacksOffWithJitter() {
    append(1);
    behaviour = e -> { throw new RetryableException("timeout", null); };
    worker(10).pollOnce();

    Instant next = ((Timestamp) delivery().get("next_run_at")).toInstant();
    assertThat(delivery().get("state")).isEqualTo("PENDING");
    assertThat(next).isBetween(NOW.plusSeconds(8), NOW.plusSeconds(12));
  }

  @Test
  void retryAfterIsRespected() {
    append(1);
    behaviour = e -> { throw new RetryableException("429 from web", Duration.ofMinutes(10)); };
    worker(10).pollOnce();

    Instant next = ((Timestamp) delivery().get("next_run_at")).toInstant();
    assertThat(next).isAfterOrEqualTo(NOW.plus(Duration.ofMinutes(10)));
  }

  @Test
  void exhaustedRetriesGoDead() {
    append(1);
    behaviour = e -> { throw new RetryableException("still down", null); };
    DeliveryWorker w = worker(10);
    for (int i = 0; i < 6; i++) {
      assertThat(w.pollOnce()).isEqualTo(1);
      clock.advance(Duration.ofHours(3));
    }
    assertThat(delivery().get("state")).isEqualTo("DEAD");
    assertThat(delivery().get("attempts")).isEqualTo(6);
    assertThat(w.pollOnce()).isZero();
  }

  @Test
  void adminRetriesDeadJobOnceWithIdempotencyKey() throws Exception {
    append(1);
    behaviour = e -> { throw new PermanentException("bad"); };
    worker(10).pollOnce();
    long id = jdbc.sql("SELECT id FROM event_delivery").query(Long.class).single();
    AdminSession admin = loginAs("ADMIN");

    mvc.perform(get("/api/v1/admin/jobs?state=DEAD").with(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].id").value(id))
        .andExpect(jsonPath("$.items[0].type").value("TEST_EVENT"));

    mvc.perform(post("/api/v1/admin/jobs/" + id + "/retry").with(admin))
        .andExpect(status().isPreconditionRequired());

    String key = UUID.randomUUID().toString();
    mvc.perform(post("/api/v1/admin/jobs/" + id + "/retry").with(admin).header("Idempotency-Key", key))
        .andExpect(status().isAccepted())
        .andExpect(jsonPath("$.state").value("PENDING"));
    // A network retry of the same click gets the same answer, not 409 "not dead".
    mvc.perform(post("/api/v1/admin/jobs/" + id + "/retry").with(admin).header("Idempotency-Key", key))
        .andExpect(status().isAccepted());

    assertThat(delivery().get("attempts")).isEqualTo(0);
    mvc.perform(post("/api/v1/admin/jobs/" + id + "/retry").with(admin)
            .header("Idempotency-Key", UUID.randomUUID().toString()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("JOB_NOT_DEAD"));
  }

  @Test
  void invalidFilterIs422WithFieldErrors() throws Exception {
    mvc.perform(get("/api/v1/admin/jobs?state=BOGUS&size=500").with(loginAs("ADMIN")))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.fieldErrors.length()").value(2));
  }

  @Test
  void reviewerCannotSeeJobs() throws Exception {
    mvc.perform(get("/api/v1/admin/jobs").with(loginAs("REVIEWER"))).andExpect(status().isForbidden());
  }
}
