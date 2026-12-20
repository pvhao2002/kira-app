package com.kira.smartlife.discovery;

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
import org.springframework.test.web.servlet.ResultActions;

class SynonymAdminTest extends PostgresTestBase {

  @Autowired ObjectMapper json;
  AdminSession reviewer;
  AdminSession editor;

  @BeforeEach
  void sessions() throws Exception {
    reviewer = loginAs("REVIEWER");
    editor = loginAs("EDITOR");
  }

  private JsonNode create(String term, String... expansions) throws Exception {
    String body = json.writeValueAsString(java.util.Map.of("term", term, "expansions", expansions));
    return json.readTree(mvc.perform(post("/api/v1/admin/synonyms").with(editor)
            .contentType(MediaType.APPLICATION_JSON).content(body))
        .andExpect(status().isCreated()).andExpect(header().string("ETag", "\"1\""))
        .andReturn().getResponse().getContentAsString());
  }

  private ResultActions activate(JsonNode rule) throws Exception {
    return mvc.perform(post("/api/v1/admin/synonyms/" + rule.get("id").asLong() + "/activate").with(reviewer)
        .header("If-Match", "\"" + rule.get("version").asLong() + "\""));
  }

  private String unique() {
    return Long.toString(System.nanoTime(), 36);
  }

  @Test
  void createdRuleIsDraftAndNormalized() throws Exception {
    String t = unique();
    JsonNode rule = create("  Đèn   " + t.toUpperCase() + " ", "Đèn Học " + t, "đèn học " + t);
    org.assertj.core.api.Assertions.assertThat(rule.get("state").asText()).isEqualTo("DRAFT");
    org.assertj.core.api.Assertions.assertThat(rule.get("term").asText()).isEqualTo("đèn " + t);
    // Expansions are normalized and de-duplicated.
    org.assertj.core.api.Assertions.assertThat(rule.get("expansions")).hasSize(1);
    mvc.perform(get("/api/v1/admin/synonyms?state=DRAFT&q=" + t).with(editor))
        .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value(rule.get("id").asLong()));
  }

  @Test
  void cycleRejected() throws Exception {
    String t = unique();
    activate(create("a" + t, "b" + t)).andExpect(status().isOk()).andExpect(jsonPath("$.state").value("ACTIVE"));
    activate(create("b" + t, "c" + t)).andExpect(status().isOk());
    // c -> a closes a -> b -> c -> a.
    activate(create("c" + t, "a" + t)).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("SYNONYM_CYCLE"));
    // A rule that expands to its own term is a cycle too.
    mvc.perform(post("/api/v1/admin/synonyms").with(editor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"term\":\"d" + t + "\",\"expansions\":[\"D" + t + "\"]}"))
        .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("SYNONYM_CYCLE"));
  }

  @Test
  void duplicateActiveTermRejected() throws Exception {
    String t = unique();
    activate(create("x" + t, "y" + t)).andExpect(status().isOk());
    activate(create("X" + t, "z" + t)).andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("SYNONYM_TERM_ACTIVE"));
  }

  @Test
  void staleIfMatchReturns412AndEditorCannotActivate() throws Exception {
    JsonNode rule = create("m" + unique(), "n" + unique());
    long id = rule.get("id").asLong();
    String update = "{\"term\":\"m2" + unique() + "\",\"expansions\":[\"n2\"]}";
    mvc.perform(patch("/api/v1/admin/synonyms/" + id).with(editor).header("If-Match", "\"1\"")
        .contentType(MediaType.APPLICATION_JSON).content(update)).andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"2\""));
    mvc.perform(patch("/api/v1/admin/synonyms/" + id).with(editor).header("If-Match", "\"1\"")
        .contentType(MediaType.APPLICATION_JSON).content(update)).andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.current.version").value(2));
    mvc.perform(post("/api/v1/admin/synonyms/" + id + "/activate").with(editor).header("If-Match", "\"2\""))
        .andExpect(status().isForbidden());
  }

  @Test
  void activeRuleIsReviewerOnlyAndStillChecked() throws Exception {
    String t = unique();
    activate(create("p" + t, "q" + t)).andExpect(status().isOk());
    JsonNode rule = create("q" + t, "r" + t);
    activate(rule).andExpect(status().isOk());
    long id = rule.get("id").asLong();
    String closesCycle = "{\"term\":\"q" + t + "\",\"expansions\":[\"p" + t + "\"]}";
    mvc.perform(patch("/api/v1/admin/synonyms/" + id).with(editor).header("If-Match", "\"2\"")
        .contentType(MediaType.APPLICATION_JSON).content(closesCycle)).andExpect(status().isForbidden());
    mvc.perform(patch("/api/v1/admin/synonyms/" + id).with(reviewer).header("If-Match", "\"2\"")
        .contentType(MediaType.APPLICATION_JSON).content(closesCycle)).andExpect(status().isUnprocessableEntity())
        .andExpect(jsonPath("$.code").value("SYNONYM_CYCLE"));
  }

  @Test
  void deactivatingADraftChangesNothingAndLikeWildcardsAreLiteral() throws Exception {
    JsonNode rule = create("w" + unique(), "v" + unique());
    mvc.perform(post("/api/v1/admin/synonyms/" + rule.get("id").asLong() + "/deactivate").with(reviewer)
        .header("If-Match", "\"1\"")).andExpect(status().isOk()).andExpect(header().string("ETag", "\"1\""));
    mvc.perform(get("/api/v1/admin/synonyms").param("q", "_").with(editor))
        .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
  }

  @Test
  void punctuationOnlyTermIs422AndTermsUseTheSearchNormalizer() throws Exception {
    mvc.perform(post("/api/v1/admin/synonyms").with(editor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"term\":\"!!!\",\"expansions\":[\"x\"]}"))
        .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("SYNONYM_EMPTY"));
    JsonNode r = create("Cáp  USB-C!", "Dây sạc");
    org.assertj.core.api.Assertions.assertThat(r.get("term").asText()).isEqualTo("cáp usb-c");
  }
}
