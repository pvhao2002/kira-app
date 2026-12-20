package com.kira.smartlife.publishing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.kira.smartlife.editorial.ArticleTestBase;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

class PublicApiTest extends ArticleTestBase {

  @MockitoBean RelatedArticles related;

  @BeforeEach
  void relatedWorks() {
    when(related.forArticle(anyLong(), anyLong())).thenReturn(List.of());
  }

  private ResultActions pub(String path) throws Exception {
    return mvc.perform(get("/api/v1/public/" + path));
  }

  private static List<String> keys(JsonNode node) {
    List<String> out = new ArrayList<>();
    if (node.isObject()) {
      for (Iterator<String> it = node.fieldNames(); it.hasNext(); ) {
        String k = it.next();
        out.add(k);
        out.addAll(keys(node.get(k)));
      }
    } else if (node.isArray()) {
      node.forEach(n -> out.addAll(keys(n)));
    }
    return out;
  }

  @Test
  void publishedArticleResolvesProductCard() throws Exception {
    JsonNode a = read(pub("articles/chon-den-ban-hoc").andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store"))));
    assertThat(a.get("revisionId").asLong()).isEqualTo(701);
    assertThat(a.get("author").get("slug").asText()).isEqualTo("lan-anh");
    assertThat(a.get("seo").get("canonicalPath").asText()).isEqualTo("/bai-viet/chon-den-ban-hoc");
    assertThat(a.get("breadcrumb").get(1).get("path").asText()).isEqualTo("/chu-de/goc-lam-viec");
    assertThat(a.get("cacheTags").get(0).asText()).isEqualTo("sl:article:301");
    JsonNode card = a.get("blocks").get(1).get("card");
    assertThat(card.get("slug").asText()).isEqualTo("den-ban-led-chong-can");
    assertThat(card.get("ctaMode").asText()).isEqualTo("BUY");
    assertThat(card.get("affiliateUrl").asText()).isEqualTo("https://s.shopee.vn/fixture401");
    assertThat(card.get("placementKey").asText()).isEqualTo("article:701:desk-choice-01:0");
    assertThat(card.get("reason").asText()).startsWith("Kiểm tra chiều sâu");
  }

  @Test
  void draftArticle303Is404() throws Exception {
    pub("articles/ban-nhap-chua-duyet").andExpect(status().isNotFound());
    String home = pub("home").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    String hub = pub("categories/goc-lam-viec").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    assertThat(home).doesNotContain("ban-nhap-chua-duyet").contains("chon-den-ban-hoc");
    assertThat(hub).doesNotContain("ban-nhap-chua-duyet").contains("goc-lam-viec-gon");
  }

  @Test
  void previewRequiresSessionAndIsNoStoreNoindex() throws Exception {
    String path = "/api/v1/admin/articles/303/revisions/703/preview";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    mvc.perform(get(path).with(editor)).andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "private, no-store"))
        .andExpect(header().string("X-Robots-Tag", "noindex"))
        .andExpect(jsonPath("$.title").value("Bản nháp chưa duyệt"));
    mvc.perform(get("/api/v1/admin/articles/301/revisions/703/preview").with(editor)).andExpect(status().isNotFound());
  }

  @Test
  void archivedIs410UnpublishedIs404() throws Exception {
    JsonNode a = publishedArticle("Sẽ lưu trữ " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    String slug = a.get("slug").asText();
    pub("articles/" + slug).andExpect(status().isOk());
    act(id, "unpublish", "{\"reason\":\"Hết hàng lâu dài\"}", reviewer);
    pub("articles/" + slug).andExpect(status().isNotFound());
    act(id, "archive", "{}", reviewer);
    pub("articles/" + slug).andExpect(status().isGone()).andExpect(jsonPath("$.code").value("GONE"));
  }

  @Test
  void unpublishedArticleGoneFromPublicBeforeOutboxRuns() throws Exception {
    JsonNode a = publishedArticle("Gỡ ngay " + System.nanoTime(), PRODUCT_BLOCKS);
    act(a.get("id").asLong(), "unpublish", "{\"reason\":\"Sai thông số\"}", reviewer);
    // Background jobs are off in tests: the event is written but nothing has processed it.
    assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = 'ARTICLE_UNPUBLISHED' AND aggregate_id = ?")
        .param(a.get("id").asLong()).query(Long.class).single()).isEqualTo(1);
    pub("articles/" + a.get("slug").asText()).andExpect(status().isNotFound());
    assertThat(pub("home").andReturn().getResponse().getContentAsString()).doesNotContain(a.get("slug").asText());
  }

  @Test
  void articleCardHasNoPriceFields() throws Exception {
    JsonNode a = read(pub("articles/chon-den-ban-hoc").andExpect(status().isOk()));
    JsonNode card = a.get("blocks").get(1).get("card");
    assertThat(keys(card)).noneMatch(k -> k.toLowerCase().contains("price") || k.toLowerCase().contains("band"));
    assertThat(a.toString()).doesNotContain("459000").doesNotContain("459.000");
  }

  @Test
  void productDtoShowsBandWhenNoFreshPrice() throws Exception {
    JsonNode p = read(pub("products/tham-lot-chuot-da").andExpect(status().isOk()));
    assertThat(p.get("priceVnd").isNull()).isTrue();
    assertThat(p.get("priceBand").get("minVnd").asLong()).isEqualTo(350000);
    assertThat(p.get("priceBand").get("maxVnd").asLong()).isEqualTo(420000);
    assertThat(p.get("indexable").asBoolean()).isFalse();
    assertThat(p.get("placementKey").asText()).isEqualTo("product:105");
    JsonNode fresh = read(pub("products/den-ban-led-chong-can").andExpect(status().isOk()));
    assertThat(fresh.get("priceVnd").asLong()).isEqualTo(459000);
    assertThat(fresh.get("priceCheckedAt").asText()).isEqualTo("2026-12-18T02:00:00Z");
    assertThat(fresh.get("articles").findValuesAsText("slug")).contains("chon-den-ban-hoc", "goc-lam-viec-gon");
    JsonNode white = read(pub("products/chuot-khong-day-hai-mau?variant=trang").andExpect(status().isOk()));
    assertThat(white.get("selectedVariantId").asLong()).isEqualTo(203);
    assertThat(white.get("ctaMode").asText()).isEqualTo("NONE"); // out of stock
  }

  @Test
  void relatedFailureStillReturnsMainContent() throws Exception {
    when(related.forArticle(anyLong(), anyLong())).thenThrow(new IllegalStateException("related down"));
    pub("articles/chon-den-ban-hoc").andExpect(status().isOk())
        .andExpect(jsonPath("$.title").value("Chọn đèn bàn học cho mắt"))
        .andExpect(jsonPath("$.related").isEmpty());
  }

  @Test
  void publicDtoHasNoInternalFields() throws Exception {
    List<String> all = new ArrayList<>();
    all.addAll(keys(read(pub("articles/chon-den-ban-hoc"))));
    all.addAll(keys(read(pub("products/den-ban-led-chong-can"))));
    all.addAll(keys(read(pub("authors"))));
    all.addAll(keys(read(pub("home"))));
    assertThat(all).noneMatch(k -> List.of("commission", "notes", "embedding", "approvedby", "email", "createdby",
        "reviewerid", "version", "reviewchecklist").contains(k.toLowerCase()));
  }

  private ResultActions pageStatus(String path) throws Exception {
    return mvc.perform(get("/api/v1/public/status").param("path", path)).andExpect(status().isOk());
  }

  @Test
  void statusMirrorsArticlePageRules() throws Exception {
    JsonNode a = publishedArticle("Trạng thái " + System.nanoTime(), PRODUCT_BLOCKS);
    long id = a.get("id").asLong();
    String path = "/bai-viet/" + a.get("slug").asText();
    pageStatus(path).andExpect(jsonPath("$.status").value(200));
    act(id, "unpublish", "{\"reason\":\"Hết hàng lâu dài\"}", reviewer);
    pageStatus(path).andExpect(jsonPath("$.status").value(404));
    act(id, "archive", "{}", reviewer);
    pageStatus(path).andExpect(jsonPath("$.status").value(410));
    pageStatus("/bai-viet/khong-co-bai-nay").andExpect(jsonPath("$.status").value(404));
    pageStatus("/bo-suu-tap/khong-co").andExpect(jsonPath("$.status").value(404));
    mvc.perform(get("/api/v1/public/status").param("path", "/admin/x")).andExpect(status().isUnprocessableEntity());
    pageStatus("/").andExpect(jsonPath("$.status").value(200));
    pageStatus("/san-pham/den-ban-led-chong-can").andExpect(jsonPath("$.status").value(200));
    pageStatus("/san-pham/khong-co").andExpect(jsonPath("$.status").value(404));
    pageStatus("/chu-de/goc-lam-viec").andExpect(jsonPath("$.status").value(200));
    pageStatus("/chu-de/khong-co").andExpect(jsonPath("$.status").value(404));
  }

  @Test
  void oldSlugReturns308WithRedirectPath() throws Exception {
    JsonNode a = publishedArticle("Đổi đường dẫn " + System.nanoTime(), PRODUCT_BLOCKS);
    String old = a.get("slug").asText();
    String renamed = "duong-dan-moi-" + System.nanoTime();
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
            .patch("/api/v1/admin/articles/" + a.get("id").asLong()).with(reviewer)
            .header("If-Match", "\"" + a.get("version").asLong() + "\"")
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("""
                {"slug":"%s","title":"Đổi đường dẫn","type":"GUIDE","authorId":%d,"blocks":%s,"primaryCategoryId":11}"""
                .formatted(renamed, authorId, PRODUCT_BLOCKS)))
        .andExpect(status().isOk());
    pub("articles/" + old).andExpect(status().isPermanentRedirect())
        .andExpect(header().string("Location", "/bai-viet/" + renamed))
        .andExpect(jsonPath("$.redirectPath").value("/bai-viet/" + renamed));
    pub("articles/" + renamed).andExpect(status().isOk());
    pageStatus("/bai-viet/" + old).andExpect(jsonPath("$.status").value(308))
        .andExpect(jsonPath("$.redirectPath").value("/bai-viet/" + renamed));
  }

  @Test
  void collectionAndCategoryPages() throws Exception {
    long c = jdbc.sql("INSERT INTO collection (slug, title, state) VALUES (?, 'BST', 'PUBLIC') RETURNING id")
        .param("bst-" + System.nanoTime()).query(Long.class).single();
    jdbc.sql("INSERT INTO collection_item (collection_id, product_id, reason, rank) VALUES (?, 101, 'Sáng đều', 1)")
        .param(c).update();
    String slug = jdbc.sql("SELECT slug FROM collection WHERE id = ?").param(c).query(String.class).single();
    pub("collections/" + slug).andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].card.placementKey").value("collection:" + c + ":1"))
        .andExpect(jsonPath("$.items[0].reason").value("Sáng đều"));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/admin/collections/" + c)
            .with(reviewer).header("If-Match", "\"1\"").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .content("{\"slug\":\"" + slug + "-moi\",\"title\":\"BST\",\"state\":\"PUBLIC\",\"items\":[]}"))
        .andExpect(status().isOk());
    pub("collections/" + slug).andExpect(status().isPermanentRedirect())
        .andExpect(jsonPath("$.redirectPath").value("/bo-suu-tap/" + slug + "-moi"));
    jdbc.sql("UPDATE category SET enabled = false WHERE id = 11").update();
    assertThat(read(pub("articles/chon-den-ban-hoc")).get("breadcrumb")).hasSize(2); // home + article
    jdbc.sql("UPDATE category SET enabled = true WHERE id = 11").update();
    pub("categories/goc-lam-viec").andExpect(status().isOk()).andExpect(jsonPath("$.indexable").isBoolean())
        .andExpect(jsonPath("$.cacheTags[0]").value("sl:category:11"));
    pub("categories/khong-co").andExpect(status().isNotFound());
  }
}
