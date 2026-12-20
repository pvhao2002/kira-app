package com.kira.smartlife.common;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Exercised through PATCH /admin/users/{id}, the first versioned write. */
class IfMatchTest extends PostgresTestBase {

  @Test
  void missingIfMatchIs428() throws Exception {
    long id = createUser("ifm-" + java.util.UUID.randomUUID() + "@example.com", "EDITOR");
    mvc.perform(patch("/api/v1/admin/users/" + id).with(loginAs("ADMIN"))
            .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
        .andExpect(status().isPreconditionRequired())
        .andExpect(jsonPath("$.code").value("PRECONDITION_REQUIRED"));
  }

  @Test
  void staleIfMatchIs412() throws Exception {
    long id = createUser("ifm-" + java.util.UUID.randomUUID() + "@example.com", "EDITOR");
    mvc.perform(patch("/api/v1/admin/users/" + id).with(loginAs("ADMIN")).header("If-Match", "\"99\"")
            .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
        .andExpect(status().isPreconditionFailed())
        .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"))
        .andExpect(jsonPath("$.traceId").isNotEmpty())
        .andExpect(jsonPath("$.current.version").value(1))
        .andExpect(jsonPath("$.current.enabled").value(true));
  }

  @Test
  void malformedIfMatchIs400() throws Exception {
    long id = createUser("ifm-" + java.util.UUID.randomUUID() + "@example.com", "EDITOR");
    mvc.perform(patch("/api/v1/admin/users/" + id).with(loginAs("ADMIN")).header("If-Match", "W/\"1\"")
            .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
        .andExpect(status().isBadRequest());
  }
}
