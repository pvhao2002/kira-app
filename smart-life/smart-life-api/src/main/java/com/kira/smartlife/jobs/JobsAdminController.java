package com.kira.smartlife.jobs;

import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.IdempotencyService;
import com.kira.smartlife.identity.CurrentActor;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Delivery inspection and replay; P0 has no Operations screen, see infra/runbooks/jobs.md. */
@RestController
@RequestMapping("/api/v1/admin/jobs")
@PreAuthorize("hasRole('ADMIN')")
public class JobsAdminController {

  public record Job(long id, UUID eventId, String type, long aggregateId, String consumer, String state, int attempts,
                    Instant nextRunAt, String lastError, Instant updatedAt) {}

  public record Page(List<Job> items, int page, int size) {}

  private static final String SELECT = """
      SELECT d.id, d.event_id, e.type, e.aggregate_id, d.consumer, d.state, d.attempts,
             d.next_run_at, d.last_error, d.updated_at
        FROM event_delivery d JOIN outbox_event e ON e.event_id = d.event_id""";

  private final JdbcClient jdbc;
  private final IdempotencyService idempotency;
  private final Clock clock;

  public JobsAdminController(JdbcClient jdbc, IdempotencyService idempotency, Clock clock) {
    this.jdbc = jdbc;
    this.idempotency = idempotency;
    this.clock = clock;
  }

  @GetMapping
  Page list(@RequestParam(required = false) @Pattern(regexp = "PENDING|DONE|DEAD") String state,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    List<Job> items = jdbc.sql(SELECT + " WHERE (?::text IS NULL OR d.state = ?) ORDER BY d.id DESC LIMIT ? OFFSET ?")
        .params(state, state, size, (long) page * size)
        .query(this::map).list();
    return new Page(items, page, size);
  }

  @PostMapping("/{id}/retry")
  ResponseEntity<Job> retry(@PathVariable long id, @AuthenticationPrincipal CurrentActor actor,
                            HttpServletRequest req) {
    String key = IdempotencyService.requireKey(req);
    Job job = idempotency.run(key, actor.id(), "POST /api/v1/admin/jobs/{id}/retry",
        Long.toString(id).getBytes(StandardCharsets.UTF_8), Job.class, () -> {
          int rows = jdbc.sql("""
                  UPDATE event_delivery
                     SET state = 'PENDING', attempts = 0, next_run_at = ?, lease_token = NULL, lease_until = NULL,
                         last_error = NULL, updated_at = ?
                   WHERE id = ? AND state = 'DEAD'""")
              .params(Timestamp.from(clock.instant()), Timestamp.from(clock.instant()), id).update();
          if (rows == 0) {
            find(id); // 404 when missing
            throw new DomainException(HttpStatus.CONFLICT, "JOB_NOT_DEAD", "Chỉ chạy lại được job đã DEAD.");
          }
          return find(id);
        });
    return ResponseEntity.accepted().body(job);
  }

  private Job find(long id) {
    return jdbc.sql(SELECT + " WHERE d.id = ?").param(id).query(this::map).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy."));
  }

  private Job map(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
    return new Job(rs.getLong("id"), rs.getObject("event_id", UUID.class), rs.getString("type"),
        rs.getLong("aggregate_id"), rs.getString("consumer"), rs.getString("state"), rs.getInt("attempts"),
        rs.getTimestamp("next_run_at").toInstant(), rs.getString("last_error"),
        rs.getTimestamp("updated_at").toInstant());
  }
}
