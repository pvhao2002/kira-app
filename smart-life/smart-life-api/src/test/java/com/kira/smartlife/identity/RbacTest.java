package com.kira.smartlife.identity;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Import(RbacTest.ReviewerProbe.class)
class RbacTest extends PostgresTestBase {

  @RestController
  static class ReviewerProbe {
    @PreAuthorize("hasRole('REVIEWER')")
    @GetMapping("/api/v1/admin/test-reviewer")
    String ok() {
      return "ok";
    }
  }

  @Test
  void editorCannotCallReviewerEndpoint() throws Exception {
    mvc.perform(get("/api/v1/admin/test-reviewer").with(loginAs("EDITOR")))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    mvc.perform(get("/api/v1/admin/test-reviewer").with(loginAs("REVIEWER"))).andExpect(status().isOk());
    // ADMIN > REVIEWER through the role hierarchy.
    mvc.perform(get("/api/v1/admin/test-reviewer").with(loginAs("ADMIN"))).andExpect(status().isOk());
  }

  @Test
  void anonymousAdminCallIs401() throws Exception {
    mvc.perform(get("/api/v1/admin/test-reviewer"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHENTICATED"));
  }

  @Test
  void onlyAdminManagesUsers() throws Exception {
    long target = createUser("target-" + java.util.UUID.randomUUID() + "@example.com", "EDITOR");
    mvc.perform(patch("/api/v1/admin/users/" + target).with(loginAs("REVIEWER")).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ADMIN\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void roleChangeRevokesSessions() throws Exception {
    String email = "promote-" + java.util.UUID.randomUUID() + "@example.com";
    long editorId = createUser(email, "EDITOR");
    AdminSession editor = login(email);
    mvc.perform(get("/api/v1/admin/auth/me").with(editor)).andExpect(status().isOk());

    mvc.perform(patch("/api/v1/admin/users/" + editorId).with(loginAs("ADMIN")).header("If-Match", "\"1\"")
            .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"REVIEWER\"}"))
        .andExpect(status().isOk())
        .andExpect(header().string("ETag", "\"2\""))
        .andExpect(jsonPath("$.role").value("REVIEWER"));

    mvc.perform(get("/api/v1/admin/auth/me").cookie(editor.session())).andExpect(status().isUnauthorized());
  }
}
