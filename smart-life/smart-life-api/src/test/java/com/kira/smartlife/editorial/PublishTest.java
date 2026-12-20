package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class PublishTest extends ArticleTestBase {

  private long events(String type, long articleId) {
    return jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = ? AND aggregate_id = ?")
        .params(type, articleId).query(Long.class).single();
  }

  @Test
  void publishUnapprovedIs409RevisionNotApproved() throws Exception {
    JsonNode a = createArticle();
    action(a.get("id").asLong(), "publish", rev(a.get("revision").get("id").asLong()), reviewer,
        a.get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409))
        .andExpect(jsonPath("$.code").value("REVISION_NOT_APPROVED"))
        .andExpect(jsonPath("$.message").value("Phiên bản này chưa được duyệt."))
        .andExpect(jsonPath("$.fieldErrors").isEmpty())
        .andExpect(jsonPath("$.traceId").isNotEmpty())
        .andExpect(jsonPath("$.current").doesNotExist());
  }

  @Test
  void publishSameKeyTwiceOnePublishOneEventSet() throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    long v = a.get("version").asLong();
    String body = rev(a.get("revision").get("id").asLong());
    String key = UUID.randomUUID().toString();
    JsonNode first = read(action(id, "publish", body, reviewer, v, key).andExpect(status().isOk()));
    JsonNode second = read(action(id, "publish", body, reviewer, v, key).andExpect(status().isOk()));
    assertThat(second).isEqualTo(first);
    assertThat(first.get("articleId").asLong()).isEqualTo(id);
    assertThat(first.get("version").asLong()).isEqualTo(v + 1);
    assertThat(first.get("publishedAt").asText()).isEqualTo("2026-12-18T03:00:00Z");
    assertThat(first.get("propagationStatus").asText()).isEqualTo("PENDING");
    assertThat(events("ARTICLE_PUBLISHED", id)).isEqualTo(1);
    assertThat(getArticle(id).get("version").asLong()).isEqualTo(v + 1);
  }

  @Test
  void sameKeyDifferentPayloadIs409() throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    String key = UUID.randomUUID().toString();
    action(id, "publish", rev(a.get("revision").get("id").asLong()), reviewer, a.get("version").asLong(), key)
        .andExpect(status().isOk());
    action(id, "publish", rev(999), reviewer, a.get("version").asLong(), key)
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
  }

  @Test
  void publishWithoutPrimaryCategoryIs409() throws Exception {
    JsonNode a = approvedArticle("Không danh mục " + System.nanoTime(), PRODUCT_BLOCKS, null);
    action(a.get("id").asLong(), "publish", rev(a.get("revision").get("id").asLong()), reviewer,
        a.get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ARTICLE_NO_PRIMARY_CATEGORY"));
  }

  @Test
  void publishWritesPlacementsAndPointer() throws Exception {
    JsonNode a = publishedArticle("Có sản phẩm " + System.nanoTime(), PRODUCT_BLOCKS);
    long live = a.get("publishedRevisionId").asLong();
    assertThat(a.get("state").asText()).isEqualTo("PUBLISHED");
    assertThat(a.get("revision").get("workflowState").asText()).isEqualTo("PUBLISHED");
    var placements = jdbc.sql("SELECT block_id, product_id, variant_id FROM placement WHERE revision_id = ?")
        .param(live).query().listOfRows();
    assertThat(placements).hasSize(1);
    assertThat(placements.get(0).get("block_id")).isEqualTo("desk-choice-01");
    assertThat(((Number) placements.get(0).get("product_id")).longValue()).isEqualTo(101);
  }

  @Test
  void olderRevisionCannotBePublishedBack() throws Exception {
    JsonNode a = publishedArticle("Hai phiên bản " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    long first = a.get("publishedRevisionId").asLong();
    JsonNode draft = read(patchArticle(id, a.get("version").asLong(), "Phiên bản hai").andExpect(status().isOk()));
    long second = draft.get("revision").get("id").asLong();
    act(id, "submit", rev(second), editor);
    act(id, "approve", "{\"revisionId\":" + second + ",\"checklist\":" + FULL_CHECKLIST + "}", reviewer);
    act(id, "publish", rev(second), reviewer);
    action(id, "publish", rev(first), reviewer, getArticle(id).get("version").asLong(), UUID.randomUUID().toString())
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVISION_SUPERSEDED"));
    // Re-publishing the live revision after an unpublish is still allowed.
    act(id, "unpublish", "{\"reason\":\"Tạm gỡ\"}", reviewer);
    assertThat(act(id, "publish", rev(second), reviewer).get("revisionId").asLong()).isEqualTo(second);
  }

  @Test
  void staleVersionOnPublishIs412() throws Exception {
    JsonNode a = approvedArticle();
    action(a.get("id").asLong(), "publish", rev(a.get("revision").get("id").asLong()), reviewer,
        a.get("version").asLong() - 1, UUID.randomUUID().toString())
        .andExpect(status().isPreconditionFailed()).andExpect(jsonPath("$.current.id").value(a.get("id").asLong()));
  }
}
