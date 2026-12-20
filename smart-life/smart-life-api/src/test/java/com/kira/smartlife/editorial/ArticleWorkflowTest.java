package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import java.sql.Timestamp;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class ArticleWorkflowTest extends ArticleTestBase {

  @Test
  void concurrentSaveSecondGets412() throws Exception {
    JsonNode a = createArticle();
    long id = a.get("id").asLong();
    long v = a.get("version").asLong();
    patchArticle(id, v, "Bản của Lan").andExpect(status().isOk());
    patchArticle(id, v, "Bản của Minh").andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"))
        .andExpect(jsonPath("$.current.revision.title").value("Bản của Lan"));
  }

  @Test
  void editorCreatesWithGeneratedSlugAndBadBlocksAre422() throws Exception {
    JsonNode a = createArticle("Đèn bàn LED chống cận", PRODUCT_BLOCKS, 11L);
    assertThat(a.get("slug").asText()).startsWith("den-ban-led-chong-can");
    assertThat(a.get("revision").get("workflowState").asText()).isEqualTo("DRAFT");
    patchArticle(a.get("id").asLong(), a.get("version").asLong(), "<script>x</script>")
        .andExpect(status().isUnprocessableEntity());
  }

  @Test
  void editorPublishIs403() throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    action(id, "publish", rev(a.get("revision").get("id").asLong()), editor, a.get("version").asLong(), "k-" + UUID.randomUUID())
        .andExpect(status().isForbidden());
    action(id, "approve", rev(1), editor, a.get("version").asLong(), "k-" + UUID.randomUUID())
        .andExpect(status().isForbidden());
  }

  @Test
  void approveWithoutFullChecklistIs409() throws Exception {
    JsonNode a = createArticle();
    long id = a.get("id").asLong();
    long revisionId = a.get("revision").get("id").asLong();
    act(id, "submit", rev(revisionId), editor);
    long v = getArticle(id).get("version").asLong();
    action(id, "approve", """
        {"revisionId":%d,"checklist":["INTENT_SOURCES","EXPERIENCE_RIGHTS","SEO_PRICE","DISCLOSURE_LINK"]}"""
        .formatted(revisionId), reviewer, v, "k-" + UUID.randomUUID())
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVIEW_CHECKLIST_INCOMPLETE"));
    action(id, "approve", rev(revisionId), reviewer, v, "k-" + UUID.randomUUID())
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("REVIEW_CHECKLIST_INCOMPLETE"));
  }

  @Test
  void checklistStoredWithReviewerAndTime() throws Exception {
    JsonNode a = approvedArticle();
    long revisionId = a.get("revision").get("id").asLong();
    assertThat(a.get("revision").get("workflowState").asText()).isEqualTo("APPROVED");
    var row = jdbc.sql("""
            SELECT r.reviewer_id, r.reviewed_at, r.review_checklist::text AS checklist, u.role
              FROM article_revision r JOIN admin_user u ON u.id = r.reviewer_id WHERE r.id = ?""")
        .param(revisionId).query().singleRow();
    assertThat(row.get("role")).isEqualTo("REVIEWER");
    assertThat(((Timestamp) row.get("reviewed_at")).toInstant()).isEqualTo(NOW);
    JsonNode checklist = json.readTree((String) row.get("checklist"));
    assertThat(checklist.get("items")).hasSize(5);
    assertThat(checklist.get("reviewerId").asLong()).isEqualTo(((Number) row.get("reviewer_id")).longValue());
    assertThat(jdbc.sql("SELECT count(*) FROM audit_log WHERE entity_type = 'ARTICLE' AND entity_id = ? AND action = 'APPROVE'")
        .param(a.get("id").asLong()).query(Long.class).single()).isEqualTo(1);
  }

  @Test
  void approvedRevisionContentImmutable() throws Exception {
    JsonNode a = approvedArticle();
    long id = a.get("id").asLong();
    long approvedId = a.get("revision").get("id").asLong();
    String title = a.get("revision").get("title").asText();
    JsonNode after = read(patchArticle(id, a.get("version").asLong(), "Sửa sau duyệt").andExpect(status().isOk()));
    assertThat(after.get("revision").get("id").asLong()).isNotEqualTo(approvedId);
    assertThat(after.get("revision").get("seq").asInt()).isEqualTo(2);
    assertThat(after.get("revision").get("workflowState").asText()).isEqualTo("DRAFT");
    assertThat(jdbc.sql("SELECT title FROM article_revision WHERE id = ?").param(approvedId).query(String.class).single())
        .isEqualTo(title);
  }

  @Test
  void patchOnPublishedCreatesNewDraftRevision() throws Exception {
    JsonNode a = publishedArticle("Bài đã đăng " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    long live = a.get("publishedRevisionId").asLong();
    JsonNode after = read(patchArticle(id, a.get("version").asLong(), "Bản nháp mới").andExpect(status().isOk()));
    assertThat(after.get("state").asText()).isEqualTo("PUBLISHED");
    assertThat(after.get("publishedRevisionId").asLong()).isEqualTo(live);
    assertThat(after.get("revision").get("id").asLong()).isNotEqualTo(live);
    assertThat(after.get("revision").get("workflowState").asText()).isEqualTo("DRAFT");
    // A second save edits the same draft.
    JsonNode again = read(patchArticle(id, after.get("version").asLong(), "Bản nháp mới 2").andExpect(status().isOk()));
    assertThat(again.get("revision").get("id").asLong()).isEqualTo(after.get("revision").get("id").asLong());
  }

  @Test
  void unpublishNeedsReasonThenArchiveAndRestore() throws Exception {
    JsonNode a = publishedArticle("Bài sẽ gỡ " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    long live = a.get("publishedRevisionId").asLong();
    action(id, "unpublish", "{}", reviewer, a.get("version").asLong(), "k-" + UUID.randomUUID())
        .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("REASON_REQUIRED"));
    assertThat(act(id, "unpublish", "{\"reason\":\"Sản phẩm ngừng bán\"}", reviewer).get("state").asText())
        .isEqualTo("UNPUBLISHED");
    assertThat(jdbc.sql("SELECT details->'after'->>'reason' FROM audit_log WHERE action = 'UNPUBLISH' AND entity_id = ?")
        .param(id).query(String.class).single()).isEqualTo("Sản phẩm ngừng bán");
    assertThat(act(id, "archive", "{}", reviewer).get("state").asText()).isEqualTo("ARCHIVED");
    JsonNode restored = act(id, "restore", rev(live), reviewer);
    assertThat(restored.get("revision").get("workflowState").asText()).isEqualTo("DRAFT");
    assertThat(restored.get("revision").get("title").asText()).isEqualTo(a.get("revision").get("title").asText());
  }

  @Test
  void editorCannotChangeLiveSlugOrDropPrimaryCategory() throws Exception {
    JsonNode a = publishedArticle("Bài sống " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    String body = """
        {"slug":"%s","title":"T","type":"GUIDE","authorId":%d,"blocks":%s,"primaryCategoryId":%s}""";
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/articles/" + id)
            .with(editor).header("If-Match", "\"" + a.get("version").asLong() + "\"")
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .content(body.formatted("slug-moi-" + System.nanoTime(), authorId, PRODUCT_BLOCKS, "11")))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("REVIEWER_REQUIRED"));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/articles/" + id)
            .with(reviewer).header("If-Match", "\"" + a.get("version").asLong() + "\"")
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .content(body.formatted(a.get("slug").asText(), authorId, PRODUCT_BLOCKS, "null")))
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ARTICLE_NO_PRIMARY_CATEGORY"));
    // Content edits by the editor still work and stay in a draft.
    patchArticle(id, a.get("version").asLong(), "Sửa nội dung").andExpect(status().isOk());
  }

  @Test
  void rejectReturnsRevisionToDraft() throws Exception {
    JsonNode a = createArticle();
    long id = a.get("id").asLong();
    long revisionId = a.get("revision").get("id").asLong();
    act(id, "submit", rev(revisionId), editor);
    JsonNode rejected = act(id, "reject", "{\"revisionId\":" + revisionId + ",\"reason\":\"Thiếu nguồn\"}", reviewer);
    assertThat(rejected.get("revision").get("workflowState").asText()).isEqualTo("DRAFT");
  }
}
