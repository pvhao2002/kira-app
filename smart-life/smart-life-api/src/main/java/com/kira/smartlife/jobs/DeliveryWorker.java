package com.kira.smartlife.jobs;

import com.kira.smartlife.config.SlProperties;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Runs outbox deliveries (spec §14.2). Claim is one auto-committed statement ({@code FOR UPDATE SKIP LOCKED}, new
 * lease token, attempts + 1); consumers run outside any transaction; every ack matches the lease token, so a worker
 * whose lease expired cannot overwrite the worker that took over.
 */
@Component
public class DeliveryWorker {

  private static final Logger log = LoggerFactory.getLogger(DeliveryWorker.class);

  static final Duration LEASE = Duration.ofSeconds(60);
  static final List<Duration> BACKOFF = List.of(Duration.ofSeconds(10), Duration.ofMinutes(1), Duration.ofMinutes(5),
      Duration.ofMinutes(30), Duration.ofHours(2));

  record Claimed(long id, String consumer, int attempts, UUID leaseToken, OutboxEvent event) {}

  private final JdbcClient jdbc;
  private final Map<String, Consumer> consumers;
  private final Clock clock;
  private final int batchSize;

  @Autowired
  public DeliveryWorker(JdbcClient jdbc, ObjectProvider<Consumer> consumers, Clock clock, SlProperties props) {
    this(jdbc, consumers.orderedStream().toList(), clock, props.jobConcurrency());
  }

  DeliveryWorker(JdbcClient jdbc, List<Consumer> consumers, Clock clock, int batchSize) {
    this.jdbc = jdbc;
    this.consumers = consumers.stream().collect(Collectors.toMap(Consumer::name, Function.identity()));
    this.clock = clock;
    this.batchSize = batchSize;
  }

  @Scheduled(fixedDelayString = "PT1S", initialDelayString = "PT5S")
  public void poll() {
    try {
      while (pollOnce() == batchSize) {
        // a full batch means more may be waiting
      }
    } catch (RuntimeException e) {
      log.error("Outbox poll failed", e);
    }
  }

  // ponytail: một batch xử lý tuần tự, batch = SL_JOB_CONCURRENCY; chạy song song trên virtual thread khi hàng chờ dài.
  /** Claims and runs one batch; returns how many deliveries were claimed. */
  public int pollOnce() {
    List<Claimed> batch = claim();
    batch.forEach(this::process);
    return batch.size();
  }

  List<Claimed> claim() {
    Instant now = clock.instant();
    UUID token = UUID.randomUUID();
    return jdbc.sql("""
            UPDATE event_delivery d
               SET lease_token = ?, lease_until = ?, attempts = d.attempts + 1, updated_at = ?
              FROM outbox_event e
             WHERE e.event_id = d.event_id
               AND d.id IN (SELECT id FROM event_delivery
                             WHERE state = 'PENDING' AND next_run_at <= ?
                               AND (lease_until IS NULL OR lease_until < ?)
                             ORDER BY next_run_at, id
                             LIMIT ?
                             FOR UPDATE SKIP LOCKED)
            RETURNING d.id, d.consumer, d.attempts, d.lease_token,
                      e.event_id, e.type, e.aggregate_id, e.aggregate_version, e.payload::text AS payload, e.created_at""")
        .params(token, ts(now.plus(LEASE)), ts(now), ts(now), ts(now), batchSize)
        .query(DeliveryWorker::mapClaimed).list();
  }

  void process(Claimed c) {
    Consumer consumer = consumers.get(c.consumer());
    if (consumer == null) {
      dead(c, "UnknownConsumer: no consumer named " + c.consumer());
      return;
    }
    try {
      consumer.handle(c.event());
      ack(c, "state = 'DONE', last_error = NULL");
    } catch (PermanentException e) {
      dead(c, describe(e));
    } catch (RetryableException e) {
      retry(c, e.retryAfter(), describe(e));
    } catch (RuntimeException e) {
      retry(c, null, describe(e));
    }
  }

  private void retry(Claimed c, Duration retryAfter, String error) {
    if (c.attempts() > BACKOFF.size()) {
      dead(c, error);
      return;
    }
    Duration base = BACKOFF.get(c.attempts() - 1);
    long jittered = (long) (base.toMillis() * ThreadLocalRandom.current().nextDouble(0.8, 1.2));
    Duration delay = Duration.ofMillis(jittered);
    if (retryAfter != null && retryAfter.compareTo(delay) > 0) {
      delay = retryAfter;
    }
    ack(c, "next_run_at = ?, last_error = ?", ts(clock.instant().plus(delay)), error);
  }

  private void dead(Claimed c, String error) {
    log.warn("Outbox delivery {} for {} is DEAD after {} attempt(s)", c.id(), c.consumer(), c.attempts());
    ack(c, "state = 'DEAD', last_error = ?", error);
  }

  /** Applies {@code set} only while this worker still holds the lease. */
  private void ack(Claimed c, String set, Object... setParams) {
    var spec = jdbc.sql("UPDATE event_delivery SET " + set + ", lease_token = NULL, lease_until = NULL, updated_at = ?"
        + " WHERE id = ? AND lease_token = ?");
    for (Object p : setParams) {
      spec = spec.param(p);
    }
    int rows = spec.param(ts(clock.instant())).param(c.id()).param(c.leaseToken()).update();
    if (rows == 0) {
      log.info("Outbox delivery {} lease was taken over; result ignored", c.id());
    }
  }

  private static String describe(Exception e) {
    String text = e.getClass().getSimpleName() + ": " + e.getMessage();
    return text.length() > 500 ? text.substring(0, 500) : text;
  }

  private static Timestamp ts(Instant i) {
    return Timestamp.from(i);
  }

  private static Claimed mapClaimed(ResultSet rs, int row) throws SQLException {
    OutboxEvent event = new OutboxEvent(rs.getObject("event_id", UUID.class), rs.getString("type"),
        rs.getLong("aggregate_id"), rs.getLong("aggregate_version"), rs.getString("payload"),
        rs.getTimestamp("created_at").toInstant());
    return new Claimed(rs.getLong("id"), rs.getString("consumer"), rs.getInt("attempts"),
        rs.getObject("lease_token", UUID.class), event);
  }
}
