package com.kira.smartlife.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Import(ApiErrorTest.Boom.class)
class ApiErrorTest extends PostgresTestBase {

  @RestController
  static class Boom {
    @GetMapping("/api/v1/public/test-boom")
    String boom() {
      throw new IllegalStateException("com.kira.smartlife.Secret SELECT * FROM admin_user failed");
    }
  }

  @Test
  void unexpectedErrorLeaksNothing() throws Exception {
    String body = mvc.perform(get("/api/v1/public/test-boom"))
        .andExpect(status().isInternalServerError())
        .andExpect(jsonPath("$.status").value(500))
        .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
        .andExpect(jsonPath("$.traceId").isNotEmpty())
        .andExpect(jsonPath("$.fieldErrors").isArray())
        .andReturn().getResponse().getContentAsString();
    assertThat(body).doesNotContain("Exception", "com.kira", "SELECT");
  }

  @Test
  void unknownRouteIs404InSameShape() throws Exception {
    mvc.perform(get("/api/v1/public/does-not-exist"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("NOT_FOUND"))
        .andExpect(jsonPath("$.traceId").isNotEmpty());
  }
}
