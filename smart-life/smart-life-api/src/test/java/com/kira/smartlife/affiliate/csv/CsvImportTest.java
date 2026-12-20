package com.kira.smartlife.affiliate.csv;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.common.CsvExport;
import com.kira.smartlife.support.PostgresTestBase;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.jdbc.Sql;

/** AC16 for CSV: no duplicates on re-import, only allow-listed https links, one bad line rejects the batch. */
@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_METHOD)
class CsvImportTest extends PostgresTestBase {

  static final String HEADER =
      "external_ref,product_slug,variant_code,shop_ref,offer_ref,price_vnd,checked_at,stock,affiliate_url,campaign_code,expires_at\n";

  @Autowired ObjectMapper json;

  AdminSession editor;
  AdminSession reviewer;

  @BeforeEach
  void sessions() throws Exception {
    editor = loginAs("EDITOR");
    reviewer = loginAs("REVIEWER");
  }

  byte[] fixture(String name) throws Exception {
    return new ClassPathResource("fixtures/" + name).getContentAsByteArray();
  }

  JsonNode preview(byte[] csv) throws Exception {
    MockMultipartFile file = new MockMultipartFile("file", "links.csv", "text/csv", csv);
    String body = mvc.perform(multipart("/api/v1/admin/imports/preview").file(file).with(editor))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    return json.readTree(body);
  }

  JsonNode preview(String csv) throws Exception {
    return preview(csv.getBytes(StandardCharsets.UTF_8));
  }

  JsonNode commit(long batchId, String key) throws Exception {
    String body = mvc.perform(post("/api/v1/admin/imports/" + batchId + "/commit").with(reviewer)
            .header("Idempotency-Key", key))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    return json.readTree(body);
  }

  List<String> errorCodes(JsonNode preview) {
    return preview.get("errors").findValuesAsText("code");
  }

  long csvOffers() {
    return jdbc.sql("SELECT count(*) FROM offer WHERE source = 'CSV'").query(Long.class).single();
  }

  @Test
  void importCreatesOffersAndLinks() throws Exception {
    JsonNode p = preview(fixture("import-ok.csv"));
    assertThat(p.get("errors")).isEmpty();
    assertThat(p.get("diff").findValuesAsText("action")).containsExactly("CREATE", "CREATE");
    JsonNode result = commit(p.get("batchId").asLong(), UUID.randomUUID().toString());
    assertThat(result.get("created").asInt()).isEqualTo(2);

    Map<String, Object> row = jdbc.sql("""
            SELECT o.price_vnd, o.stock, o.variant_id, l.url, l.ends_at IS NULL AS open
              FROM offer o JOIN affiliate_link l ON l.offer_id = o.id
             WHERE o.source = 'CSV' AND o.external_ref = '00123'""").query().singleRow();
    assertThat(((Number) row.get("price_vnd")).longValue()).isEqualTo(449_000L);
    assertThat(row.get("variant_id")).isEqualTo(201L);
    assertThat(row.get("url")).isEqualTo("https://s.shopee.vn/csv-00123");
    assertThat(row.get("open")).isEqualTo(true);
    assertThat(jdbc.sql("SELECT price_vnd FROM offer WHERE external_ref = 'CSV-2'").query(Long.class).optional())
        .isEmpty(); // empty price stays unknown (NULL)
  }

  @Test
  void reimportSameFileCreatesNoDuplicates() throws Exception {
    commit(preview(fixture("import-ok.csv")).get("batchId").asLong(), UUID.randomUUID().toString());
    long links = jdbc.sql("SELECT count(*) FROM affiliate_link").query(Long.class).single();

    JsonNode again = preview(fixture("import-ok.csv"));
    assertThat(again.get("diff").findValuesAsText("action")).containsExactly("NOOP", "NOOP");
    commit(again.get("batchId").asLong(), UUID.randomUUID().toString());

    assertThat(csvOffers()).isEqualTo(2);
    assertThat(jdbc.sql("SELECT count(*) FROM affiliate_link").query(Long.class).single()).isEqualTo(links);
  }

  @Test
  void changedPriceIsUpdateNotNewOffer() throws Exception {
    commit(preview(fixture("import-ok.csv")).get("batchId").asLong(), UUID.randomUUID().toString());
    String changed = new String(fixture("import-ok.csv"), StandardCharsets.UTF_8).replace("449000", "439000");
    JsonNode p = preview(changed);
    assertThat(p.get("diff").findValuesAsText("action")).containsExactly("UPDATE", "NOOP");
    commit(p.get("batchId").asLong(), UUID.randomUUID().toString());
    assertThat(csvOffers()).isEqualTo(2);
    assertThat(jdbc.sql("SELECT price_vnd FROM offer WHERE external_ref = '00123'").query(Long.class).single())
        .isEqualTo(439_000L);
  }

  @Test
  void reimportCannotMoveOfferToAnotherVariant() throws Exception {
    commit(preview(fixture("import-ok.csv")).get("batchId").asLong(), UUID.randomUUID().toString());
    String moved = new String(fixture("import-ok.csv"), StandardCharsets.UTF_8)
        .replace("chuot-khong-day-hai-mau,trang", "chuot-khong-day-hai-mau,den");
    assertThat(errorCodes(preview(moved))).containsExactly("OFFER_VARIANT_CHANGED");
  }

  @Test
  void futureCheckedAtIsLineError() throws Exception {
    JsonNode p = preview(HEADER
        + "F-1,den-ban-led-chong-can,default,007,,449000,2030-01-01T00:00:00+07:00,IN_STOCK,https://s.shopee.vn/f,,\n");
    assertThat(errorCodes(p)).containsExactly("DATE_IN_FUTURE");
  }

  @Test
  void nonAllowlistedHostIsLineError() throws Exception {
    JsonNode p = preview(fixture("import-bad.csv"));
    assertThat(p.get("errors")).anySatisfy(e -> {
      assertThat(e.get("line").asInt()).isEqualTo(5);
      assertThat(e.get("field").asText()).isEqualTo("affiliate_url");
      assertThat(e.get("code").asText()).isEqualTo("LINK_HOST_NOT_ALLOWED");
    });
  }

  @Test
  void httpUrlIsLineError() throws Exception {
    JsonNode p = preview(fixture("import-bad.csv"));
    assertThat(p.get("errors")).anySatisfy(e -> {
      assertThat(e.get("line").asInt()).isEqualTo(4);
      assertThat(e.get("code").asText()).isEqualTo("LINK_NOT_HTTPS");
    });
  }

  @Test
  void missingOffsetIsLineError() throws Exception {
    JsonNode p = preview(fixture("import-bad.csv"));
    assertThat(p.get("errors")).anySatisfy(e -> {
      assertThat(e.get("line").asInt()).isEqualTo(3);
      assertThat(e.get("field").asText()).isEqualTo("checked_at");
      assertThat(e.get("code").asText()).isEqualTo("INVALID_DATE");
    });
    assertThat(errorCodes(p)).contains("PRODUCT_NOT_FOUND", "INVALID_PRICE", "INVALID_STOCK");
  }

  @Test
  void oneBadLineRejectsWholeBatch() throws Exception {
    JsonNode p = preview(fixture("import-bad.csv")); // line 2 alone is valid
    mvc.perform(post("/api/v1/admin/imports/" + p.get("batchId").asLong() + "/commit").with(reviewer)
            .header("Idempotency-Key", UUID.randomUUID().toString()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("IMPORT_HAS_ERRORS"));
    assertThat(csvOffers()).isZero();
  }

  @Test
  void leadingZeroRefsPreserved() throws Exception {
    commit(preview(fixture("import-ok.csv")).get("batchId").asLong(), UUID.randomUUID().toString());
    Map<String, Object> row = jdbc.sql("""
            SELECT o.shop_offer_ref, s.external_id FROM offer o JOIN shop s ON s.id = o.shop_id
             WHERE o.source = 'CSV' AND o.external_ref = '00123'""").query().singleRow();
    assertThat(row.get("shop_offer_ref")).isEqualTo("0099");
    assertThat(row.get("external_id")).isEqualTo("007");
  }

  @Test
  void exportNeutralizesFormulas() {
    assertThat(CsvExport.cell("=HYPERLINK(\"x\")")).isEqualTo("\"'=HYPERLINK(\"\"x\"\")\"");
    assertThat(CsvExport.cell("+1")).isEqualTo("'+1");
    assertThat(CsvExport.cell("-1")).isEqualTo("'-1");
    assertThat(CsvExport.cell("@SUM(A1)")).isEqualTo("'@SUM(A1)");
    assertThat(CsvExport.cell("\tx")).isEqualTo("'\tx");
    assertThat(CsvExport.cell("a,b")).isEqualTo("\"a,b\"");
    assertThat(CsvExport.cell("Đèn bàn")).isEqualTo("Đèn bàn");
    assertThat(CsvExport.cell(null)).isEmpty();
  }

  @Test
  void commitTwiceSameKeyAppliesOnce() throws Exception {
    long batchId = preview(fixture("import-ok.csv")).get("batchId").asLong();
    String key = UUID.randomUUID().toString();
    JsonNode first = commit(batchId, key);
    JsonNode second = commit(batchId, key);
    assertThat(second).isEqualTo(first);
    assertThat(csvOffers()).isEqualTo(2);
    // A new key cannot apply the same batch again.
    mvc.perform(post("/api/v1/admin/imports/" + batchId + "/commit").with(reviewer)
            .header("Idempotency-Key", UUID.randomUUID().toString()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("IMPORT_ALREADY_COMMITTED"));
  }

  @Test
  void editorCannotCommitAndHeaderMustMatch() throws Exception {
    long batchId = preview(fixture("import-ok.csv")).get("batchId").asLong();
    mvc.perform(post("/api/v1/admin/imports/" + batchId + "/commit").with(editor)
            .header("Idempotency-Key", UUID.randomUUID().toString()))
        .andExpect(status().isForbidden());
    JsonNode p = preview("external_ref,product_slug\nx,y\n");
    assertThat(errorCodes(p)).containsExactly("BAD_HEADER");
    assertThat(preview(HEADER + "A,\"unterminated\n").get("errors").findValuesAsText("code")).contains("BAD_CSV");
  }
}
