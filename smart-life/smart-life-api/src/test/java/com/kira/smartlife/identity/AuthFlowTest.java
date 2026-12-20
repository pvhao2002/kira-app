package com.kira.smartlife.identity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.support.PostgresTestBase;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

@ExtendWith(OutputCaptureExtension.class)
class AuthFlowTest extends PostgresTestBase {

  @Autowired ObjectMapper json;

  private String newUser() {
    String email = "auth-" + java.util.UUID.randomUUID() + "@example.com";
    createUser(email, "EDITOR");
    return email;
  }

  @Test
  void loginWithoutCsrfIs403() throws Exception {
    String email = newUser();
    mvc.perform(post("/api/v1/admin/auth/login").contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("CSRF_INVALID"));
  }

  @Test
  void loginRotatesSessionId() throws Exception {
    String email = newUser();
    AdminSession first = login(email);

    MvcResult again = loginRequest(email, PASSWORD, "10.1.1.1", first.session());
    assertThat(again.getResponse().getStatus()).isEqualTo(200);
    Cookie rotated = again.getResponse().getCookie("SL_ADMIN");

    assertThat(rotated.getValue()).isNotEqualTo(first.session().getValue());
    mvc.perform(get("/api/v1/admin/auth/me").cookie(first.session())).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/v1/admin/auth/me").cookie(rotated)).andExpect(status().isOk());
  }

  @Test
  void meReturnsRoleAndCsrfToken() throws Exception {
    String email = newUser();
    AdminSession s = login(email);
    mvc.perform(get("/api/v1/admin/auth/me").with(s))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(email))
        .andExpect(jsonPath("$.role").value("EDITOR"))
        .andExpect(jsonPath("$.csrfToken").isNotEmpty());
  }

  @Test
  void logoutRevokesServerSide() throws Exception {
    long id = createUser("logout-" + java.util.UUID.randomUUID() + "@example.com", "EDITOR");
    String email = jdbc.sql("SELECT email_norm FROM admin_user WHERE id = ?").param(id).query(String.class).single();
    AdminSession s = login(email);

    mvc.perform(post("/api/v1/admin/auth/logout").with(s)).andExpect(status().isNoContent());

    mvc.perform(get("/api/v1/admin/auth/me").cookie(s.session())).andExpect(status().isUnauthorized());
    assertThat(jdbc.sql("SELECT count(*) FROM spring_session WHERE principal_name = ?")
        .param(Long.toString(id)).query(Long.class).single()).isZero();
  }

  @Test
  void sixthFailedLoginIs429WithRetryAfter() throws Exception {
    String email = newUser();
    for (int i = 0; i < 5; i++) {
      assertThat(loginRequest(email, "wrong", "10.2.2.2").getResponse().getStatus()).isEqualTo(401);
    }
    MvcResult sixth = loginRequest(email, "wrong", "10.2.2.2");
    assertThat(sixth.getResponse().getStatus()).isEqualTo(429);
    assertThat(Long.parseLong(sixth.getResponse().getHeader("Retry-After"))).isPositive();
    // Even the right password waits out the window.
    assertThat(loginRequest(email, PASSWORD, "10.2.2.2").getResponse().getStatus()).isEqualTo(429);
    // Another source is counted on its own.
    assertThat(loginRequest(email, PASSWORD, "10.3.3.3").getResponse().getStatus()).isEqualTo(200);
  }

  @Test
  void parallelWrongLoginsGetAtMostFiveGuesses() throws Exception {
    String email = newUser();
    var statuses = java.util.stream.IntStream.range(0, 20).parallel().mapToObj(i -> {
      try {
        return loginRequest(email, "wrong-" + i, "10.7.7.7").getResponse().getStatus();
      } catch (Exception e) {
        throw new RuntimeException(e);
      }
    }).toList();
    assertThat(statuses.stream().filter(s -> s == 401).count()).isLessThanOrEqualTo(5);
    assertThat(statuses).allMatch(s -> s == 401 || s == 429);
  }

  @Test
  void wrongEmailAndWrongPasswordSameMessage() throws Exception {
    String email = newUser();
    MvcResult wrongPassword = loginRequest(email, "wrong", "10.4.4.4");
    MvcResult wrongEmail = loginRequest("nobody-" + java.util.UUID.randomUUID() + "@example.com", PASSWORD, "10.4.4.4");

    JsonNode a = json.readTree(wrongPassword.getResponse().getContentAsString());
    JsonNode b = json.readTree(wrongEmail.getResponse().getContentAsString());
    assertThat(wrongPassword.getResponse().getStatus()).isEqualTo(401).isEqualTo(wrongEmail.getResponse().getStatus());
    assertThat(a.get("code")).isEqualTo(b.get("code"));
    assertThat(a.get("message").asText()).isEqualTo(b.get("message").asText()).isEqualTo("Email hoặc mật khẩu không đúng.");
  }

  @Test
  void disabledUserGetsTheSameGenericError() throws Exception {
    String email = newUser();
    jdbc.sql("UPDATE admin_user SET enabled = false WHERE email_norm = ?").param(email).update();
    MvcResult res = loginRequest(email, PASSWORD, "10.5.5.5");
    assertThat(res.getResponse().getStatus()).isEqualTo(401);
    assertThat(res.getResponse().getContentAsString()).contains("Email hoặc mật khẩu không đúng.");
  }

  @Test
  void logsContainNoPasswordOrCookie(CapturedOutput output) throws Exception {
    String email = newUser();
    loginRequest(email, "Sai-mat-khau-987", "10.6.6.6");
    AdminSession s = login(email);
    mvc.perform(get("/api/v1/admin/auth/me").with(s));

    assertThat(output.getAll())
        .doesNotContain("Sai-mat-khau-987")
        .doesNotContain(PASSWORD)
        .doesNotContain(s.session().getValue())
        .doesNotContain(s.xsrf().getValue());
  }
}
