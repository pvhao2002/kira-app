package com.kira.smartlife.catalog;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

class CategoryTreeTest extends PostgresTestBase {

  @Autowired ObjectMapper json;
  AdminSession reviewer;

  @BeforeEach
  void login() throws Exception {
    reviewer = loginAs("REVIEWER");
  }

  private long create(Long parentId) throws Exception {
    String body = "{\"slug\":\"cm-" + System.nanoTime() + "\",\"name\":\"Mục\""
        + (parentId == null ? "" : ",\"parentId\":" + parentId) + "}";
    String res = mvc.perform(post("/api/v1/admin/categories").with(reviewer).contentType(MediaType.APPLICATION_JSON)
        .content(body)).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
    return json.readTree(res).get("id").asLong();
  }

  @Test
  void cycleRejected() throws Exception {
    long a = create(null);
    long b = create(a);
    mvc.perform(patch("/api/v1/admin/categories/" + a).with(reviewer).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"slug\":\"cm-a-" + System.nanoTime() + "\",\"name\":\"A\",\"parentId\":" + b + "}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("CATEGORY_CYCLE"));
  }

  @Test
  void depthOverThreeRejected() throws Exception {
    long a = create(null);
    long b = create(a);
    long c = create(b);
    mvc.perform(post("/api/v1/admin/categories").with(reviewer).contentType(MediaType.APPLICATION_JSON)
            .content("{\"slug\":\"cm-d-" + System.nanoTime() + "\",\"name\":\"D\",\"parentId\":" + c + "}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("CATEGORY_TOO_DEEP"));

    // Moving a two-level subtree under a two-level chain would also make four levels.
    long x = create(null);
    long y = create(x);
    create(y);
    mvc.perform(patch("/api/v1/admin/categories/" + x).with(reviewer).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"slug\":\"cm-x-" + System.nanoTime() + "\",\"name\":\"X\",\"parentId\":" + a + "}"))
        .andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("CATEGORY_TOO_DEEP"));
  }
}
