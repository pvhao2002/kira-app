package com.kira.smartlife.discovery.index;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.jobs.OutboxEvent;
import com.kira.smartlife.support.PostgresTestBase;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.jdbc.Sql;

@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_METHOD)
class IndexingTest extends PostgresTestBase {

  @Autowired SearchDocumentProjector projector;
  @Autowired LexicalIndexConsumer consumer;
  @Autowired ReconciliationJob reconciliation;

  private Map<String, Object> doc(String type, long id) {
    return jdbc.sql("SELECT * FROM search_document WHERE entity_type = ? AND entity_id = ?").params(type, id)
        .query().listOfRows().stream().findFirst().orElse(null);
  }

  private void event(String type, long id) throws Exception {
    consumer.handle(new OutboxEvent(UUID.randomUUID(), type, id, 1, "{}", Instant.now()));
  }

  @Test
  void projectionStoresAccentedAndFolded() throws Exception {
    event("PRODUCT_CHANGED", 101);
    Map<String, Object> d = doc("PRODUCT", 101);
    assertThat(d.get("title_norm")).isEqualTo("đèn bàn led chống cận");
    assertThat(d.get("title_fold")).isEqualTo("den ban led chong can");
    assertThat((String) d.get("model_norm")).contains("xiaomi");
    assertThat(d.get("is_public")).isEqualTo(true);
    assertThat(d.get("source_version")).isEqualTo(1L);
    // A typed accent matches only the accented word; the unaccented form matches the folded copy.
    assertThat(jdbc.sql("SELECT count(*) FROM search_document WHERE terms @@ to_tsquery('simple', 'đèn')")
        .query(Long.class).single()).isEqualTo(1);
    assertThat(jdbc.sql("SELECT count(*) FROM search_document WHERE terms @@ to_tsquery('simple', 'đen')")
        .query(Long.class).single()).isZero();
    assertThat(jdbc.sql("SELECT count(*) FROM search_document WHERE terms @@ to_tsquery('simple', 'den')")
        .query(Long.class).single()).isEqualTo(1);

    event("ARTICLE_PUBLISHED", 301);
    assertThat(doc("ARTICLE", 301).get("title_fold")).isEqualTo("chon den ban hoc cho mat");
    assertThat((String) doc("ARTICLE", 301).get("semantic_text")).doesNotContain("http").doesNotContain("459");
  }

  @Test
  void outOfOrderEventsKeepNewestVersion() throws Exception {
    jdbc.sql("UPDATE product SET name = 'Đèn mới', version = 5 WHERE id = 101").update();
    event("PRODUCT_CHANGED", 101);
    // A slower projector that read the row at version 4 finishes last: it must not overwrite.
    projector.upsert(new SearchDocumentProjector.Doc("PRODUCT", 101, "đèn cũ", "", "", "đèn cũ", 4, true));
    assertThat(doc("PRODUCT", 101).get("title_norm")).isEqualTo("đèn mới");
    assertThat(doc("PRODUCT", 101).get("source_version")).isEqualTo(5L);
  }

  @Test
  void priceChangeDoesNotTouchDocument() throws Exception {
    event("PRODUCT_CHANGED", 101);
    Object hash = doc("PRODUCT", 101).get("content_hash");
    jdbc.sql("UPDATE offer SET price_vnd = 1 WHERE id = 401").update();
    assertThat(consumer.types()).doesNotContain("OFFER_CHANGED", "LINK_CHANGED", "CAMPAIGN_CHANGED");
    reconciliation.run();
    assertThat(doc("PRODUCT", 101).get("content_hash")).isEqualTo(hash);
    assertThat((String) doc("PRODUCT", 101).get("semantic_text")).doesNotContain("459").doesNotContain("shopee");
  }

  @Test
  void unpublishSetsIsPublicFalse() throws Exception {
    event("ARTICLE_PUBLISHED", 301);
    jdbc.sql("UPDATE article SET state = 'UNPUBLISHED', version = version + 1 WHERE id = 301").update();
    event("ARTICLE_UNPUBLISHED", 301);
    assertThat(doc("ARTICLE", 301).get("is_public")).isEqualTo(false);

    event("PRODUCT_CHANGED", 102);
    jdbc.sql("UPDATE product SET visibility = 'HIDDEN', version = version + 1 WHERE id = 102").update();
    event("PRODUCT_CHANGED", 102);
    assertThat(doc("PRODUCT", 102).get("is_public")).isEqualTo(false);
  }

  @Test
  void categoryRenameReprojectsItsProducts() throws Exception {
    event("PRODUCT_CHANGED", 101);
    jdbc.sql("UPDATE category SET name = 'Góc học tập' WHERE id = 11").update();
    event("CATEGORY_CHANGED", 11);
    assertThat((String) doc("PRODUCT", 101).get("body_fold")).contains("goc hoc tap");
  }

  @Test
  void jsonNullSpecOrAttributesDoNotBreakProjection() throws Exception {
    // Rows written before Jsonb.write mapped a JSON null body field to {} hold the jsonb value null.
    jdbc.sql("UPDATE variant SET spec_json = 'null'::jsonb WHERE product_id = 101").update();
    jdbc.sql("UPDATE product SET attributes = 'null'::jsonb WHERE id = 101").update();
    event("PRODUCT_CHANGED", 101);
    assertThat(doc("PRODUCT", 101).get("title_fold")).isEqualTo("den ban led chong can");
  }

  @Test
  void jsonbWriteMapsJsonNullToEmptyObject() {
    var jsonb = new com.kira.smartlife.common.Jsonb(new com.fasterxml.jackson.databind.ObjectMapper());
    assertThat(jsonb.write(com.fasterxml.jackson.databind.node.NullNode.instance)).isEqualTo("{}");
    assertThat(jsonb.write(null)).isEqualTo("{}");
  }

  @Test
  void reconciliationFindsMissingAndOrphanDocs() {
    jdbc.sql("""
        INSERT INTO search_document (entity_type, entity_id, title_norm, title_fold, semantic_text, content_hash,
                                     source_version, is_public)
        VALUES ('ARTICLE', 303, 'nháp', 'nhap', 'nháp', 'x', 1, true)""").update(); // draft, never public
    ReconciliationJob.Report r = reconciliation.run();
    assertThat(r.missing()).isEqualTo(9 + 2); // products 101-109, articles 301-302
    assertThat(r.orphans()).isEqualTo(1);
    assertThat(doc("ARTICLE", 303).get("is_public")).isEqualTo(false);
    assertThat(jdbc.sql("SELECT count(*) FROM search_document WHERE is_public").query(Long.class).single())
        .isEqualTo(11);
    assertThat(reconciliation.run()).isEqualTo(new ReconciliationJob.Report(0, 0, 0));
  }

  @Test
  void reindexIsAdminOnly() throws Exception {
    mvc.perform(post("/api/v1/admin/search/reindex").with(loginAs("REVIEWER"))).andExpect(status().isForbidden());
    mvc.perform(post("/api/v1/admin/search/reindex").with(loginAs("ADMIN")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.missing").value(11));
  }
}
