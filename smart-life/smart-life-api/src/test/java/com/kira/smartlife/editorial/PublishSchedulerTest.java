package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.kira.smartlife.support.MutableClock;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

class PublishSchedulerTest extends ArticleTestBase {

  @Autowired ArticleService articles;
  @Autowired TransactionTemplate tx;
  @Autowired com.kira.smartlife.audit.AuditLog audit;

  /** A scheduler whose clock is two days after the fixed test clock, so every schedule below is due. */
  private PublishScheduler later() {
    return new PublishScheduler(jdbc, articles, tx, new MutableClock(NOW.plus(Duration.ofDays(2))), audit);
  }

  private JsonNode scheduled(String at) throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    long revisionId = a.get("revision").get("id").asLong();
    action(id, "schedule", "{\"revisionId\":" + revisionId + ",\"scheduledAt\":\"" + at + "\"}", reviewer,
        a.get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isAccepted()).andExpect(jsonPath("$.revision.workflowState").value("SCHEDULED"));
    return getArticle(id);
  }

  private long published(long articleId) {
    return jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = 'ARTICLE_PUBLISHED' AND aggregate_id = ?")
        .param(articleId).query(Long.class).single();
  }

  @Test
  void vnMidnightStoredAsPreviousDay1700Z() throws Exception {
    JsonNode a = scheduled("2026-12-20T00:00:00+07:00");
    assertThat(a.get("revision").get("scheduledAt").asText()).isEqualTo("2026-12-19T17:00:00Z");
    Timestamp stored = jdbc.sql("SELECT scheduled_at FROM article_revision WHERE id = ?")
        .param(a.get("revision").get("id").asLong()).query(Timestamp.class).single();
    assertThat(stored.toInstant()).isEqualTo(Instant.parse("2026-12-19T17:00:00Z"));
  }

  @Test
  void scheduleInThePastIs422() throws Exception {
    JsonNode a = approvedArticle();
    action(a.get("id").asLong(), "schedule",
        "{\"revisionId\":" + a.get("revision").get("id").asLong() + ",\"scheduledAt\":\"2026-12-18T09:00:00+07:00\"}",
        reviewer, a.get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("SCHEDULE_NOT_IN_FUTURE"));
  }

  @Test
  void twoSchedulerInstancesPublishOnce() throws Exception {
    long id = scheduled("2026-12-19T08:00:00+07:00").get("id").asLong();
    PublishScheduler one = later();
    PublishScheduler two = later();
    CountDownLatch start = new CountDownLatch(1);
    CompletableFuture<Integer> a = CompletableFuture.supplyAsync(() -> { await(start); return one.runOnce(); });
    CompletableFuture<Integer> b = CompletableFuture.supplyAsync(() -> { await(start); return two.runOnce(); });
    start.countDown();
    assertThat(a.get() + b.get()).isEqualTo(1);
    assertThat(published(id)).isEqualTo(1);
    JsonNode after = getArticle(id);
    assertThat(after.get("state").asText()).isEqualTo("PUBLISHED");
    assertThat(after.get("revision").get("scheduledAt").isNull()).isTrue();
  }

  @Test
  void cancelledScheduleDoesNotPublish() throws Exception {
    JsonNode a = scheduled("2026-12-19T08:00:00+07:00");
    long id = a.get("id").asLong();
    act(id, "cancel-schedule", rev(a.get("revision").get("id").asLong()), reviewer);
    later().runOnce();
    assertThat(published(id)).isZero();
    assertThat(getArticle(id).get("state").asText()).isEqualTo("DRAFT");
  }

  @Test
  void newRevisionInvalidatesOldSchedule() throws Exception {
    JsonNode a = scheduled("2026-12-19T08:00:00+07:00");
    long id = a.get("id").asLong();
    long oldRevision = a.get("revision").get("id").asLong();
    patchArticle(id, a.get("version").asLong(), "Bản sửa mới").andExpect(status().isOk());
    later().runOnce();
    assertThat(published(id)).isZero();
    assertThat(jdbc.sql("SELECT workflow_state FROM article_revision WHERE id = ?").param(oldRevision)
        .query(String.class).single()).isEqualTo("APPROVED");
  }

  @Test
  void failingScheduleIsDroppedNotRetriedForever() throws Exception {
    JsonNode a = scheduled("2026-12-19T08:00:00+07:00");
    long id = a.get("id").asLong();
    jdbc.sql("DELETE FROM content_category WHERE article_id = ?").param(id).update(); // publish now fails
    assertThat(later().runOnce()).isZero();
    assertThat(jdbc.sql("SELECT workflow_state FROM article_revision WHERE id = ?")
        .param(a.get("revision").get("id").asLong()).query(String.class).single()).isEqualTo("APPROVED");
    assertThat(jdbc.sql("""
            SELECT details->'after'->>'code' FROM audit_log
             WHERE action = 'SCHEDULED_PUBLISH_FAILED' AND entity_id = ?""").param(id).query(String.class).single())
        .isEqualTo("ARTICLE_NO_PRIMARY_CATEGORY");
  }

  @Test
  void onlyLatestRevisionCanBeScheduled() throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    long approved = a.get("revision").get("id").asLong();
    JsonNode draft = read(patchArticle(id, a.get("version").asLong(), "Bản mới hơn").andExpect(status().isOk()));
    action(id, "schedule", "{\"revisionId\":" + approved + ",\"scheduledAt\":\"2026-12-19T08:00:00+07:00\"}",
        reviewer, draft.get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVISION_SUPERSEDED"));
  }

  private static void await(CountDownLatch latch) {
    try {
      latch.await();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
