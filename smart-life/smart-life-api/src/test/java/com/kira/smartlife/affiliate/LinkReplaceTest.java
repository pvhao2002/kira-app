package com.kira.smartlife.affiliate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.jdbc.Sql;

@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class LinkReplaceTest extends PostgresTestBase {

  @Test
  void responsesNeverCarryTheFullUrl() throws Exception {
    mvc.perform(post("/api/v1/admin/links").with(loginAs("REVIEWER")).contentType(MediaType.APPLICATION_JSON)
            .content("{\"offerId\":401,\"url\":\"https://s.shopee.vn/AbCdEf?af=SECRET99\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.url").value("s.shopee.vn/…ET99"));
    mvc.perform(get("/api/v1/admin/links").param("offerId", "401").with(loginAs("EDITOR")))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[*].url", org.hamcrest.Matchers.hasItem("s.shopee.vn/…ET99")))
        .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
            .string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("https://"))));
  }

  @Test
  void replaceLinkClosesOldOpensNewAtomically() throws Exception {
    mvc.perform(post("/api/v1/admin/links").with(loginAs("REVIEWER")).contentType(MediaType.APPLICATION_JSON)
            .content("{\"offerId\":402,\"url\":\"https://s.shopee.vn/moi-402\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.seq").value(2))
        .andExpect(jsonPath("$.startsAt").value("2026-12-18T03:00:00Z"));

    List<Map<String, Object>> links = jdbc.sql("""
            SELECT seq, url, ends_at = '2026-12-18T03:00:00Z' AS closed_at_now, ends_at IS NULL AS open
              FROM affiliate_link WHERE offer_id = 402 ORDER BY seq""").query().listOfRows();
    assertThat(links).hasSize(2);
    assertThat(links.get(0).get("url")).isEqualTo("https://s.shopee.vn/fixture402"); // old row kept, closed
    assertThat(links.get(0).get("closed_at_now")).isEqualTo(true);
    assertThat(links.get(1).get("open")).isEqualTo(true);

    String audit = jdbc.sql("SELECT details::text FROM audit_log WHERE entity_type = 'AFFILIATE_LINK'"
        + " AND action = 'REPLACE' ORDER BY id DESC LIMIT 1").query(String.class).single();
    assertThat(audit).contains("https://s.shopee.vn/fixture402", "https://s.shopee.vn/moi-402");
    assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = 'LINK_CHANGED'"
        + " AND aggregate_id IN (SELECT id FROM affiliate_link WHERE offer_id = 402)")
        .query(Long.class).single()).isEqualTo(2); // the closed link and the new one
  }

  @Test
  void revokedLinkCannotBeReactivated() throws Exception {
    jdbc.sql("UPDATE affiliate_link SET state = 'REVOKED' WHERE id = 607").update();
    long version = jdbc.sql("SELECT version FROM affiliate_link WHERE id = 607").query(Long.class).single();
    mvc.perform(post("/api/v1/admin/links/607/activate").with(loginAs("REVIEWER")).header("If-Match", "\"" + version + "\""))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("LINK_REVOKED"));
  }

  @Test
  void defaultCampaignCodeIsLocked() throws Exception {
    long id = jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
    long version = jdbc.sql("SELECT version FROM campaign WHERE id = ?").param(id).query(Long.class).single();
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/campaigns/" + id)
            .with(loginAs("REVIEWER")).header("If-Match", "\"" + version + "\"").contentType(MediaType.APPLICATION_JSON)
            .content("{\"code\":\"MOI\",\"provider\":\"shopee\",\"startsAt\":\"2026-01-01T00:00:00Z\"}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("CAMPAIGN_DEFAULT_LOCKED"));
  }

  @Test
  void nonAllowlistedHostIs422() throws Exception {
    mvc.perform(post("/api/v1/admin/links").with(loginAs("REVIEWER")).contentType(MediaType.APPLICATION_JSON)
            .content("{\"offerId\":401,\"url\":\"https://evil.example.com/x\"}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("LINK_HOST_NOT_ALLOWED"));
  }

  @Test
  void userinfoOrHttpRejected() {
    assertThat(LinkService.urlProblem("http://shopee.vn/a", List.of("shopee.vn"))).isEqualTo("LINK_NOT_HTTPS");
    assertThat(LinkService.urlProblem("https://a@shopee.vn/a", List.of("shopee.vn"))).isEqualTo("LINK_URL_INVALID");
    assertThat(LinkService.urlProblem("https://shopee.vn:8443/a", List.of("shopee.vn"))).isEqualTo("LINK_URL_INVALID");
    assertThat(LinkService.urlProblem("https://shopee.vn.evil.com/a", List.of("shopee.vn")))
        .isEqualTo("LINK_HOST_NOT_ALLOWED");
    assertThat(LinkService.urlProblem("https://S.Shopee.vn/abc?x=1", List.of("s.shopee.vn"))).isNull();
  }
}
