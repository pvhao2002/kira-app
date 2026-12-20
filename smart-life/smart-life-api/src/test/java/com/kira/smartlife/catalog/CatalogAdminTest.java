package com.kira.smartlife.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class CatalogAdminTest extends PostgresTestBase {

  @Autowired ObjectMapper json;

  AdminSession reviewer;
  AdminSession editor;

  @BeforeEach
  void sessions() throws Exception {
    reviewer = loginAs("REVIEWER");
    editor = loginAs("EDITOR");
  }

  private MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder req, String content) {
    return req.contentType(MediaType.APPLICATION_JSON).content(content);
  }

  private JsonNode created(MockHttpServletRequestBuilder req) throws Exception {
    return json.readTree(mvc.perform(req.with(reviewer)).andExpect(status().isCreated())
        .andReturn().getResponse().getContentAsString());
  }

  private long newProduct() throws Exception {
    String slug = "sp-" + System.nanoTime();
    return created(body(post("/api/v1/admin/products"),
        "{\"slug\":\"" + slug + "\",\"name\":\"Đèn bàn\",\"brand\":\"Xiaomi\"}")).get("id").asLong();
  }

  private long newVariant(long productId) throws Exception {
    return created(body(post("/api/v1/admin/variants"),
        "{\"productId\":" + productId + ",\"code\":\"default\",\"isDefault\":true}")).get("id").asLong();
  }

  private long newOffer(long variantId) throws Exception {
    long shopId = jdbc.sql("INSERT INTO shop (platform, external_id, display_name) VALUES ('shopee', ?, 'S') RETURNING id")
        .param("s-" + System.nanoTime()).query(Long.class).single();
    return created(body(post("/api/v1/admin/offers"), """
        {"variantId":%d,"shopId":%d,"externalRef":"%s","priceVnd":459000,"stock":"IN_STOCK",
         "priceBasis":"STANDARD","checkedAt":"2026-12-18T02:00:00Z"}""".formatted(variantId, shopId,
        "o-" + System.nanoTime()))).get("id").asLong();
  }

  @Test
  void editorCatalogWriteIs403() throws Exception {
    long productId = newProduct();
    long offerId = newOffer(newVariant(productId));
    mvc.perform(body(post("/api/v1/admin/products"), "{\"slug\":\"x-" + System.nanoTime() + "\",\"name\":\"X\"}")
        .with(editor)).andExpect(status().isForbidden());
    mvc.perform(body(patch("/api/v1/admin/offers/" + offerId), "{}").with(editor).header("If-Match", "\"1\""))
        .andExpect(status().isForbidden());
    mvc.perform(post("/api/v1/admin/offers/" + offerId + "/deactivate").with(editor).header("If-Match", "\"1\""))
        .andExpect(status().isForbidden());
    // Editors still read the catalog.
    mvc.perform(get("/api/v1/admin/products/" + productId).with(editor)).andExpect(status().isOk());
    mvc.perform(get("/api/v1/admin/offers?variantId=0").with(editor)).andExpect(status().isOk());
  }

  @Test
  void staleIfMatchIs412() throws Exception {
    long productId = newProduct();
    mvc.perform(body(patch("/api/v1/admin/products/" + productId),
            "{\"slug\":\"sua-" + System.nanoTime() + "\",\"name\":\"Đã sửa\"}").with(reviewer).header("If-Match", "\"9\""))
        .andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.current.name").value("Đèn bàn"));
  }

  @Test
  void patchReturnsNewEtag() throws Exception {
    long productId = newProduct();
    mvc.perform(body(patch("/api/v1/admin/products/" + productId),
            "{\"slug\":\"sua-" + System.nanoTime() + "\",\"name\":\"Đã sửa\"}").with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"2\""))
        .andExpect(jsonPath("$.name").value("Đã sửa"));
  }

  @Test
  void dtoCannotSetApprovedByOrState() throws Exception {
    long offerId = newOffer(newVariant(newProduct()));
    mvc.perform(body(post("/api/v1/admin/links"),
            "{\"offerId\":" + offerId + ",\"url\":\"https://s.shopee.vn/x\",\"approvedBy\":1}").with(reviewer))
        .andExpect(status().isBadRequest());
    mvc.perform(body(patch("/api/v1/admin/offers/" + offerId), "{\"status\":\"ACTIVE\"}")
            .with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isBadRequest());
  }

  @Test
  void bandUpdateIsAudited() throws Exception {
    long productId = newProduct();
    long variantId = newVariant(productId);
    mvc.perform(body(patch("/api/v1/admin/variants/" + variantId), """
            {"productId":%d,"code":"default","isDefault":true,"priceBand":{"minVnd":350000,"maxVnd":420000}}"""
            .formatted(productId)).with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.priceBand.minVnd").value(350000))
        .andExpect(jsonPath("$.priceBand.verifiedAt").value("2026-12-18T03:00:00Z")); // server sets now

    String details = jdbc.sql("""
            SELECT details::text FROM audit_log WHERE entity_type = 'VARIANT' AND entity_id = ? AND action = 'UPDATE'""")
        .param(variantId).query(String.class).single();
    assertThat(details).contains("350000", "420000");
  }

  @Test
  void bandMinAboveMaxIs422() throws Exception {
    long productId = newProduct();
    long variantId = newVariant(productId);
    mvc.perform(body(patch("/api/v1/admin/variants/" + variantId), """
            {"productId":%d,"code":"default","priceBand":{"minVnd":500000,"maxVnd":400000}}"""
            .formatted(productId)).with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.fieldErrors[0].field").value("priceBand.ordered"));
  }

  @Test
  void deactivateEmitsOutboxEvent() throws Exception {
    long offerId = newOffer(newVariant(newProduct()));
    mvc.perform(post("/api/v1/admin/offers/" + offerId + "/deactivate").with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("INACTIVE"));
    assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = 'OFFER_CHANGED' AND aggregate_id = ?"
        + " AND aggregate_version = 2").param(offerId).query(Long.class).single()).isEqualTo(1);
  }

  @Test
  void productNeedsPrimaryCategoryAndVariantToGoPublic() throws Exception {
    long productId = newProduct();
    mvc.perform(post("/api/v1/admin/products/" + productId + "/activate").with(reviewer).header("If-Match", "\"1\""))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PRODUCT_INCOMPLETE"));
  }

  @Test
  void duplicateSlugIs409() throws Exception {
    String slug = "trung-" + System.nanoTime();
    created(body(post("/api/v1/admin/products"), "{\"slug\":\"" + slug + "\",\"name\":\"A\"}"));
    mvc.perform(body(post("/api/v1/admin/products"), "{\"slug\":\"" + slug + "\",\"name\":\"B\"}").with(reviewer))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("DUPLICATE"));
  }
}
