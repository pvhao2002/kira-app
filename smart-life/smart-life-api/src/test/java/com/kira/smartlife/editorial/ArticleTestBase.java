package com.kira.smartlife.editorial;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.support.PostgresTestBase;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.ResultActions;

/** Article helpers over the admin HTTP API, on top of the §15.1 fixture (category 11, products 101–109). */
@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
public abstract class ArticleTestBase extends PostgresTestBase {

  public static final String FULL_CHECKLIST =
      "[\"INTENT_SOURCES\",\"EXPERIENCE_RIGHTS\",\"SEO_PRICE\",\"DISCLOSURE_LINK\",\"USEFUL_WITHOUT_CTA\"]";
  public static final String PRODUCT_BLOCKS = """
      [{"type":"heading","blockId":"h1","level":2,"text":"Chọn đèn bàn"},
       {"type":"product","blockId":"desk-choice-01","productId":101,"variantId":201,"selection":"BEST_ELIGIBLE",
        "note":"Kiểm tra chiều sâu chân đế."}]""";

  @Autowired protected ObjectMapper json;

  protected AdminSession reviewer;
  protected AdminSession editor;
  protected long authorId;

  @BeforeEach
  void editorialSessions() throws Exception {
    reviewer = loginAs("REVIEWER");
    editor = loginAs("EDITOR");
    authorId = jdbc.sql("INSERT INTO author_profile (slug, display_name, bio) VALUES (?, 'Lan Anh', 'Biên tập') RETURNING id")
        .param("tg-" + System.nanoTime()).query(Long.class).single();
  }

  protected JsonNode read(ResultActions res) throws Exception {
    return json.readTree(res.andReturn().getResponse().getContentAsString());
  }

  protected JsonNode createArticle(String title, String blocks, Long primaryCategoryId) throws Exception {
    String body = """
        {"title":"%s","type":"GUIDE","authorId":%d,"summary":"Tóm tắt","blocks":%s,"primaryCategoryId":%s}"""
        .formatted(title, authorId, blocks, primaryCategoryId);
    return read(mvc.perform(post("/api/v1/admin/articles").with(editor).contentType(MediaType.APPLICATION_JSON)
        .content(body)).andExpect(status().isCreated()));
  }

  protected JsonNode createArticle() throws Exception {
    return createArticle("Đèn bàn " + System.nanoTime(), PRODUCT_BLOCKS, 11L);
  }

  protected JsonNode getArticle(long id) throws Exception {
    return read(mvc.perform(get("/api/v1/admin/articles/" + id).with(editor)).andExpect(status().isOk()));
  }

  protected ResultActions patchArticle(long id, long version, String title) throws Exception {
    return mvc.perform(patch("/api/v1/admin/articles/" + id).with(editor).header("If-Match", "\"" + version + "\"")
        .contentType(MediaType.APPLICATION_JSON).content("""
            {"title":"%s","type":"GUIDE","authorId":%d,"summary":"Tóm tắt","blocks":%s,"primaryCategoryId":11}"""
            .formatted(title, authorId, PRODUCT_BLOCKS)));
  }

  protected ResultActions action(long id, String action, String body, AdminSession who, long version, String key)
      throws Exception {
    return mvc.perform(post("/api/v1/admin/articles/" + id + "/" + action).with(who)
        .header("If-Match", "\"" + version + "\"").header("Idempotency-Key", key)
        .contentType(MediaType.APPLICATION_JSON).content(body));
  }

  /** Runs one action with a fresh key and the article's current version; returns the response body. */
  protected JsonNode act(long id, String action, String body, AdminSession who) throws Exception {
    long version = getArticle(id).get("version").asLong();
    return read(action(id, action, body, who, version, UUID.randomUUID().toString()).andExpect(status().is2xxSuccessful()));
  }

  protected static String rev(long revisionId) {
    return "{\"revisionId\":" + revisionId + "}";
  }

  /** Created, submitted and approved; returns the article. */
  protected JsonNode approvedArticle(String title, String blocks, Long category) throws Exception {
    JsonNode a = createArticle(title, blocks, category);
    long id = a.get("id").asLong();
    long revisionId = a.get("revision").get("id").asLong();
    act(id, "submit", rev(revisionId), editor);
    act(id, "approve", "{\"revisionId\":" + revisionId + ",\"checklist\":" + FULL_CHECKLIST + "}", reviewer);
    return getArticle(id);
  }

  protected JsonNode approvedArticle() throws Exception {
    return approvedArticle("Đèn bàn " + System.nanoTime(), PRODUCT_BLOCKS, 11L);
  }

  protected JsonNode publishedArticle(String title, String blocks) throws Exception {
    JsonNode a = approvedArticle(title, blocks, 11L);
    act(a.get("id").asLong(), "publish", rev(a.get("revision").get("id").asLong()), reviewer);
    return getArticle(a.get("id").asLong());
  }
}
