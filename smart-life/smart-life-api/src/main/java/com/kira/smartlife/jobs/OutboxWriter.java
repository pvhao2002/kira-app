package com.kira.smartlife.jobs;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Records a side effect to run after commit. Must join the caller's transaction (spec §14.2). */
@Component
public class OutboxWriter {

  private final JdbcClient jdbc;
  private final List<Consumer> consumers;
  private final ObjectMapper json;
  private final Clock clock;

  public OutboxWriter(JdbcClient jdbc, ObjectProvider<Consumer> consumers, ObjectMapper json, Clock clock) {
    this.jdbc = jdbc;
    this.consumers = consumers.orderedStream().toList();
    this.json = json;
    this.clock = clock;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public UUID append(String type, long aggregateId, long aggregateVersion, Object payload) {
    UUID eventId = UUID.randomUUID();
    Timestamp now = Timestamp.from(clock.instant());
    jdbc.sql("""
            INSERT INTO outbox_event (event_id, type, aggregate_id, aggregate_version, payload, created_at)
            VALUES (?, ?, ?, ?, ?::jsonb, ?)""")
        .params(eventId, type, aggregateId, aggregateVersion, toJson(payload), now).update();
    for (Consumer c : consumers) {
      if (c.types().contains(type)) {
        jdbc.sql("""
                INSERT INTO event_delivery (event_id, consumer, next_run_at, updated_at)
                VALUES (?, ?, ?, ?)""")
            .params(eventId, c.name(), now, now).update();
      }
    }
    return eventId;
  }

  private String toJson(Object payload) {
    try {
      return json.writeValueAsString(payload);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException("Outbox payload is not serializable", e);
    }
  }
}
