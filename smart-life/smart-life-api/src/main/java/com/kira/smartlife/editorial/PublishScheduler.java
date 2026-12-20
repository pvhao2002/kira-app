package com.kira.smartlife.editorial;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.identity.CurrentActor;
import com.kira.smartlife.identity.Role;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Publishes due scheduled revisions (spec §4.2.3). The claim is the article row lock plus a re-check that the
 * revision is still SCHEDULED for the same instant: a second instance, a cancel, or a new revision all make it skip.
 */
@Component
public class PublishScheduler {

  private static final Logger log = LoggerFactory.getLogger(PublishScheduler.class);
  private static final int BATCH = 50;

  private record Due(long articleId, long revisionId, Instant scheduledAt) {}

  private final JdbcClient jdbc;
  private final ArticleService articles;
  private final TransactionTemplate tx;
  private final Clock clock;
  private final AuditLog audit;

  public PublishScheduler(JdbcClient jdbc, ArticleService articles, TransactionTemplate tx, Clock clock,
                          AuditLog audit) {
    this.audit = audit;
    this.jdbc = jdbc;
    this.articles = articles;
    this.tx = tx;
    this.clock = clock;
  }

  @Scheduled(cron = "0 * * * * *")
  public void tick() {
    runOnce();
  }

  /** Returns how many revisions this call published. */
  public int runOnce() {
    List<Due> due = jdbc.sql("""
            SELECT article_id, id, scheduled_at FROM article_revision
             WHERE workflow_state = 'SCHEDULED' AND scheduled_at <= ? ORDER BY scheduled_at, id LIMIT ?""")
        .params(Timestamp.from(clock.instant()), BATCH)
        .query((rs, row) -> new Due(rs.getLong("article_id"), rs.getLong("id"),
            rs.getTimestamp("scheduled_at").toInstant()))
        .list();
    int published = 0;
    for (Due d : due) {
      try {
        if (Boolean.TRUE.equals(tx.execute(s -> publishIfStillDue(d)))) {
          published++;
        }
      } catch (DomainException e) {
        // Rolled back. Drop the schedule so it is not retried every minute; a reviewer sees it back as APPROVED.
        log.warn("Scheduled publish failed: article={} revision={} code={}", d.articleId(), d.revisionId(), e.code());
        tx.executeWithoutResult(s -> unschedule(d, e.code()));
      }
    }
    return published;
  }

  private boolean publishIfStillDue(Due d) {
    Long version = jdbc.sql("SELECT version FROM article WHERE id = ? FOR UPDATE").param(d.articleId())
        .query(Long.class).single();
    var claim = jdbc.sql("""
            SELECT r.scheduled_by, u.role, u.enabled FROM article_revision r JOIN admin_user u ON u.id = r.scheduled_by
             WHERE r.id = ? AND r.workflow_state = 'SCHEDULED' AND r.scheduled_at = ?""")
        .params(d.revisionId(), Timestamp.from(d.scheduledAt())).query().listOfRows();
    if (claim.isEmpty()) {
      return false; // published by another instance, cancelled, or replaced by a newer revision
    }
    var row = claim.get(0);
    Role role = Role.valueOf((String) row.get("role"));
    if (!(Boolean) row.get("enabled") || role == Role.EDITOR) {
      throw new DomainException(HttpStatus.CONFLICT, "SCHEDULER_NOT_ALLOWED",
          "Người hẹn giờ không còn quyền xuất bản.");
    }
    articles.publish(d.articleId(), d.revisionId(), version,
        new CurrentActor(((Number) row.get("scheduled_by")).longValue(), role));
    return true;
  }

  /** Back to APPROVED, with an audit row naming the error so the Back Office can show why it did not go out. */
  private void unschedule(Due d, String code) {
    jdbc.sql("""
            SELECT scheduled_by FROM article_revision WHERE id = ? AND workflow_state = 'SCHEDULED' AND scheduled_at = ?""")
        .params(d.revisionId(), Timestamp.from(d.scheduledAt())).query(Long.class).optional()
        .ifPresent(by -> audit.record(by, "SCHEDULED_PUBLISH_FAILED", "ARTICLE", d.articleId(), null,
            Map.of("revisionId", d.revisionId(), "scheduledAt", d.scheduledAt().toString(), "code", code)));
    jdbc.sql("""
            UPDATE article_revision SET workflow_state = 'APPROVED', scheduled_at = NULL, scheduled_by = NULL
             WHERE id = ? AND workflow_state = 'SCHEDULED' AND scheduled_at = ?""")
        .params(d.revisionId(), Timestamp.from(d.scheduledAt())).update();
  }
}
