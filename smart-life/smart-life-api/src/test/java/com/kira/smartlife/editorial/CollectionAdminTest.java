package com.kira.smartlife.editorial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class CollectionAdminTest extends ArticleTestBase {

  private String collection(String items) {
    return """
        {"title":"Đèn bàn dưới 500k","intro":"Chọn theo bàn học","state":"PUBLIC","items":%s}""".formatted(items);
  }

  @Test
  void createReadAndReplaceItems() throws Exception {
    JsonNode c = read(mvc.perform(post("/api/v1/admin/collections").with(reviewer)
        .contentType(MediaType.APPLICATION_JSON).content(collection("""
            [{"productId":101,"variantId":201,"reason":"Sáng đều","rank":1},{"productId":102,"reason":"Rẻ","rank":2}]""")))
        .andExpect(status().isCreated()));
    long id = c.get("id").asLong();
    assertThat(c.get("slug").asText()).startsWith("den-ban-duoi-500k");
    assertThat(c.get("items")).hasSize(2);
    mvc.perform(patch("/api/v1/admin/collections/" + id).with(reviewer).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON).content(collection("[{\"productId\":102,\"reason\":\"Rẻ\",\"rank\":1}]")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(1))
        .andExpect(jsonPath("$.version").value(2));
    mvc.perform(get("/api/v1/admin/collections/" + id).with(editor)).andExpect(status().isOk());
    assertThat(jdbc.sql("SELECT count(*) FROM outbox_event WHERE type = 'COLLECTION_CHANGED' AND aggregate_id = ?")
        .param(id).query(Long.class).single()).isEqualTo(2);
  }

  @Test
  void itemWithoutReasonRejected() throws Exception {
    mvc.perform(post("/api/v1/admin/collections").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content(collection("[{\"productId\":101,\"reason\":\" \",\"rank\":1}]")))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.fieldErrors[0].field").value("items[0].reason"));
  }

  @Test
  void duplicateRankRejected() throws Exception {
    mvc.perform(post("/api/v1/admin/collections").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content(collection("""
                [{"productId":101,"reason":"A","rank":1},{"productId":102,"reason":"B","rank":1}]""")))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.fieldErrors[0].field").value("items[1].rank"));
  }

  @Test
  void editorWriteIs403() throws Exception {
    mvc.perform(post("/api/v1/admin/collections").with(editor).contentType(MediaType.APPLICATION_JSON)
        .content(collection("[]"))).andExpect(status().isForbidden());
    mvc.perform(post("/api/v1/admin/authors").with(reviewer).contentType(MediaType.APPLICATION_JSON)
        .content("{\"displayName\":\"X\"}")).andExpect(status().isForbidden());
  }
}
