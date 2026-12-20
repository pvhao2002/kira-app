package com.kira.smartlife.discovery.search;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.discovery.index.ReconciliationJob;
import com.kira.smartlife.support.PostgresTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Fixture: core.sql at 2026-12-18T03:00Z (see its header for which prices are fresh, stale or band-only). */
@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_METHOD)
class SearchApiTest extends PostgresTestBase {

  @Autowired ReconciliationJob reconciliation;
  @Autowired CursorCodec codec;
  @Autowired ObjectMapper json;

  @BeforeEach
  void index() {
    reconciliation.run();
  }

  private JsonNode search(String q, String... params) throws Exception {
    MockHttpServletRequestBuilder r = get("/api/v1/public/search").param("q", q);
    for (int i = 0; i < params.length; i += 2) r = r.param(params[i], params[i + 1]);
    return json.readTree(mvc.perform(r).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }

  private static JsonNode group(JsonNode res, String type) {
    return StreamSupport.stream(res.get("groups").spliterator(), false)
        .filter(g -> g.get("type").asText().equals(type)).findFirst().orElseThrow();
  }

  private static List<Long> ids(JsonNode res, String type) {
    List<Long> out = new ArrayList<>();
    group(res, type).get("items").forEach(i -> out.add(i.get("id").asLong()));
    return out;
  }

  private static JsonNode item(JsonNode res, long id) {
    return StreamSupport.stream(group(res, "PRODUCT").get("items").spliterator(), false)
        .filter(i -> i.get("id").asLong() == id).findFirst().orElseThrow();
  }

  // --- AC06: accents, codes, typos -----------------------------------------------------------------------------

  @Test
  void noAccentFindsAccented() throws Exception {
    assertThat(ids(search("den ban"), "PRODUCT")).first().isEqualTo(101L);
    assertThat(ids(search("den ban"), "ARTICLE")).contains(301L);
  }

  @Test
  void exactG304BeatsG3040() throws Exception {
    JsonNode res = search("Logitech G304");
    assertThat(ids(res, "PRODUCT")).first().isEqualTo(107L);
    assertThat(item(res, 107).get("reasonCodes").toString()).contains("EXACT_MODEL");
    assertThat(ids(search("g3040"), "PRODUCT")).first().isEqualTo(108L);
  }

  @Test
  void typoFallsBackToTrigram() throws Exception {
    assertThat(ids(search("logitek"), "PRODUCT")).contains(107L, 108L);
  }

  @Test
  void accentedBanGaiDoesNotMatch106() throws Exception {
    assertThat(ids(search("bạn gái"), "PRODUCT")).doesNotContain(106L);
  }

  @Test
  void unaccentedBanGaiStillFindsBanGai() throws Exception {
    jdbc.sql("INSERT INTO collection (id, slug, title, state) OVERRIDING SYSTEM VALUE"
        + " VALUES (501, 'qua-cho-ban-gai', 'Quà cho bạn gái', 'PUBLIC')").update();
    reconciliation.run();
    assertThat(ids(search("ban gai"), "COLLECTION")).containsExactly(501L);
    assertThat(ids(search("bạn gái"), "COLLECTION")).containsExactly(501L);
  }

  @Test
  void activeSynonymExpandsOneStep() throws Exception {
    assertThat(ids(search("monitor arm"), "PRODUCT")).doesNotContain(104L);
    jdbc.sql("INSERT INTO synonym_rule (term_norm, expansions, state, created_by)"
        + " SELECT 'monitor arm', ARRAY['kệ màn hình'], 'ACTIVE', id FROM admin_user LIMIT 1").update();
    jdbc.sql("INSERT INTO synonym_rule (term_norm, expansions, state, created_by)"
        + " SELECT 'kệ màn hình', ARRAY['giá đỡ laptop'], 'DRAFT', id FROM admin_user LIMIT 1").update();
    List<Long> ids = ids(search("monitor arm"), "PRODUCT");
    assertThat(ids).first().isEqualTo(104L);
    assertThat(ids).doesNotContain(109L); // one step only, and a DRAFT rule never applies
  }

  // --- AC07, AC08: price, stock, one offer for all constraints ------------------------------------------------

  @Test
  void under500kVsAtMost500kInStock() throws Exception {
    assertThat(ids(search("dưới 500k còn hàng"), "PRODUCT")).containsExactlyInAnyOrder(101L);
    assertThat(ids(search("không quá 500k còn hàng"), "PRODUCT")).containsExactlyInAnyOrder(101L, 102L);
    assertThat(item(search("dưới 500k còn hàng"), 101).get("reasonCodes").toString())
        .contains("WITHIN_BUDGET").contains("IN_STOCK");
  }

  @Test
  void under500kWithoutStockIncludes105WithBandReason() throws Exception {
    JsonNode res = search("dưới 500k");
    assertThat(ids(res, "PRODUCT")).containsExactlyInAnyOrder(101L, 103L, 105L); // 104 and 109: stale, no band
    JsonNode band = item(res, 105);
    assertThat(band.get("priceVnd").isNull()).isTrue();
    assertThat(band.get("priceBand").get("minVnd").asLong()).isEqualTo(350000);
    assertThat(band.get("reasonCodes").toString()).contains("WITHIN_BUDGET_BAND").doesNotContain("\"WITHIN_BUDGET\"");
    assertThat(res.get("filtersApplied").get("maxPrice").asLong()).isEqualTo(500000);
    assertThat(res.get("filtersApplied").get("maxExclusive").asBoolean()).isTrue();
  }

  @Test
  void whiteInStockUnder500k() throws Exception {
    // White 103 is 459k but out of stock; black is in stock but 529k: no single offer meets all three.
    assertThat(ids(search("chuột trắng còn hàng dưới 500k"), "PRODUCT")).doesNotContain(103L);
    JsonNode res = search("chuột trắng dưới 500k");
    assertThat(item(res, 103).get("matchedVariantId").asLong()).isEqualTo(203);
    assertThat(item(res, 103).get("matchedVariantCode").asText()).isEqualTo("trang");
  }

  @Test
  void articlesNeverInPriceFilteredGroup() throws Exception {
    JsonNode res = search("đèn dưới 500k");
    assertThat(ids(res, "ARTICLE")).contains(301L);
    group(res, "ARTICLE").get("items").forEach(i -> assertThat(i.has("priceVnd")).isFalse());
    assertThat(ids(res, "PRODUCT")).allMatch(id -> id < 200);
  }

  @Test
  void above300kIsExclusive() throws Exception {
    List<Long> ids = ids(search("", "type", "PRODUCT", "minPrice", "459000", "minExclusive", "true"), "PRODUCT");
    assertThat(ids).doesNotContain(101L).contains(102L, 103L); // 103 qualifies by its black 529k offer
  }

  @Test
  void priceSortUsesBandMinWhenNoFreshPrice() throws Exception {
    assertThat(ids(search("dưới 500k", "sort", "price_asc"), "PRODUCT")).containsExactly(105L, 101L, 103L);
    assertThat(ids(search("dưới 500k", "sort", "price_desc"), "PRODUCT")).containsExactly(101L, 103L, 105L);
  }

  @Test
  void minGreaterThanMaxIs422() throws Exception {
    mvc.perform(get("/api/v1/public/search").param("q", "quạt").param("minPrice", "500000").param("maxPrice", "100000"))
        .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("INVALID_PRICE_RANGE"));
    mvc.perform(get("/api/v1/public/search").param("q", "a".repeat(201)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("QUERY_TOO_LONG"));
  }

  // --- AC10: cursor -------------------------------------------------------------------------------------------

  @Test
  void stableDataNoDuplicateNoGapAcrossPages() throws Exception {
    List<Long> all = ids(search("", "type", "PRODUCT", "size", "50", "maxPrice", "900000"), "PRODUCT");
    assertThat(all).hasSizeGreaterThan(3);
    List<Long> paged = new ArrayList<>();
    JsonNode res = search("", "type", "PRODUCT", "size", "2", "maxPrice", "900000");
    while (true) {
      paged.addAll(ids(res, "PRODUCT"));
      JsonNode next = group(res, "PRODUCT").get("nextCursor");
      if (next == null || next.isNull()) break;
      res = search("", "type", "PRODUCT", "size", "2", "maxPrice", "900000", "cursor", next.asText());
    }
    assertThat(paged).containsExactlyElementsOf(all);
  }

  @Test
  void pageTwoRechecksOffers() throws Exception {
    List<Long> all = ids(search("dưới 500k", "type", "PRODUCT", "sort", "price_asc"), "PRODUCT"); // 105, 101, 103
    JsonNode first = search("dưới 500k", "type", "PRODUCT", "sort", "price_asc", "size", "1");
    String cursor = group(first, "PRODUCT").get("nextCursor").asText();
    jdbc.sql("UPDATE offer SET price_vnd = 600000 WHERE id = 401").update(); // 101 leaves the budget
    JsonNode second = search("dưới 500k", "type", "PRODUCT", "sort", "price_asc", "size", "1", "cursor", cursor);
    assertThat(all).startsWith(105L, 101L);
    assertThat(ids(second, "PRODUCT")).containsExactly(103L);
  }

  @Test
  void cursorFromOtherQueryIs400() throws Exception {
    JsonNode first = search("dưới 500k", "type", "PRODUCT", "size", "1");
    String cursor = group(first, "PRODUCT").get("nextCursor").asText();
    mvc.perform(get("/api/v1/public/search").param("q", "quạt").param("type", "PRODUCT").param("cursor", cursor))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CURSOR_MISMATCH"));
  }

  @Test
  void cursorAfter15MinIs410() throws Exception {
    JsonNode first = search("dưới 500k", "type", "PRODUCT", "size", "1");
    String fresh = group(first, "PRODUCT").get("nextCursor").asText();
    CursorCodec.Cursor c = codec.peek(fresh);
    String old = codec.encode(c.queryHash(), c.filterHash(), c.sort(), c.offset(), NOW.minusSeconds(16 * 60));
    mvc.perform(get("/api/v1/public/search").param("q", "dưới 500k").param("type", "PRODUCT").param("size", "1")
            .param("cursor", old))
        .andExpect(status().isGone()).andExpect(jsonPath("$.code").value("CURSOR_EXPIRED"));
  }

  // --- AC02: only public content -------------------------------------------------------------------------------

  @Test
  void draftNeverInSearchOrSuggest() throws Exception {
    assertThat(ids(search("nháp"), "ARTICLE")).isEmpty();
    mvc.perform(get("/api/v1/public/suggest").param("q", "ban nh"))
        .andExpect(status().isOk()).andExpect(jsonPath("$[?(@.text =~ /.*nháp.*/i)]").isEmpty());
  }

  @Test
  void suggestUsesOnlyPublicTitles() throws Exception {
    mvc.perform(get("/api/v1/public/suggest").param("q", "quat"))
        .andExpect(status().isOk()).andExpect(jsonPath("$[0].text").value("Quạt để bàn mini"))
        .andExpect(jsonPath("$[0].path").value("/san-pham/quat-de-ban-mini"));
    jdbc.sql("UPDATE product SET visibility = 'HIDDEN' WHERE id = 102").update(); // before the outbox catches up
    mvc.perform(get("/api/v1/public/suggest").param("q", "quat")).andExpect(jsonPath("$.length()").value(0));
    mvc.perform(get("/api/v1/public/suggest").param("q", "q")).andExpect(status().isUnprocessableEntity());
  }
  @Test
  void hyphenatedTokenMatchesAsAPhrase() throws Exception {
    jdbc.sql("UPDATE product SET name = 'Quạt USB-C mini', version = version + 1 WHERE id = 102").update();
    reconciliation.run();
    assertThat(ids(search("usb-c"), "PRODUCT")).containsExactly(102L);
  }

  @Test
  void suggestKeepsTheAccentRule() throws Exception {
    mvc.perform(get("/api/v1/public/suggest").param("q", "bạn g"))
        .andExpect(status().isOk()).andExpect(jsonPath("$[?(@.text == 'Bàn gấp gỗ mini')]").isEmpty());
    mvc.perform(get("/api/v1/public/suggest").param("q", "ban g"))
        .andExpect(jsonPath("$[?(@.text == 'Bàn gấp gỗ mini')]").isNotEmpty());
    mvc.perform(get("/api/v1/public/suggest").param("q", "bàn g"))
        .andExpect(jsonPath("$[?(@.text == 'Bàn gấp gỗ mini')]").isNotEmpty());
  }

  @Test
  void colorMatchesWhateverCaseTheEditorTyped() throws Exception {
    jdbc.sql("UPDATE variant SET spec_json = '{\"color\":\"Trắng\"}' WHERE id = 203").update();
    assertThat(item(search("chuột trắng"), 103).get("matchedVariantId").asLong()).isEqualTo(203);
  }

  @Test
  void disabledChildCategoryIsNotPartOfTheSubtree() throws Exception {
    jdbc.sql("INSERT INTO category (id, parent_id, slug, name, enabled) OVERRIDING SYSTEM VALUE VALUES "
        + "(12, 11, 'con-tat', 'Con tắt', false)").update();
    jdbc.sql("UPDATE product_category SET category_id = 12 WHERE product_id = 102").update();
    assertThat(ids(search("quạt", "category", "goc-lam-viec"), "PRODUCT")).doesNotContain(102L);
    jdbc.sql("UPDATE category SET enabled = true WHERE id = 12").update();
    assertThat(ids(search("quạt", "category", "goc-lam-viec"), "PRODUCT")).contains(102L);
  }
}
