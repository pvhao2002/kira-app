package com.matchmind.it;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Remember me (V53): a cookie that signs the browser in again until Sign out, logout-all or a password change. */
class RememberMeIT extends IntegrationTestBase {

    private MockHttpServletResponse signIn(String user, String password, boolean remember) throws Exception {
        return mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(
            Map.of("username", user, "password", password, "remember", remember)))).andReturn().getResponse();
    }

    private static String cookieValue(MockHttpServletResponse res) {
        String header = res.getHeader("Set-Cookie");
        assertThat(header).as("Set-Cookie").startsWith("mm_remember=");
        return header.substring("mm_remember=".length(), header.indexOf(';'));
    }

    private MockHttpServletResponse resume(String token) throws Exception {
        var req = post("/api/v1/auth/resume");
        if (token != null) req.cookie(new Cookie("mm_remember", token));
        return mvc.perform(req).andReturn().getResponse();
    }

    private String newUser() throws Exception {
        String name = "rm" + UUID.randomUUID().toString().substring(0, 8);
        adminPost("/api/v1/users", Map.of("username", name, "password", "remember-password-1", "role", "VIEWER"));
        return name;
    }

    @Test
    void aRememberedBrowserGetsANewSessionUntilItSignsOut() throws Exception {
        String user = newUser();
        assertThat(signIn(user, "remember-password-1", false).getHeader("Set-Cookie")).isNull();

        MockHttpServletResponse login = signIn(user, "remember-password-1", true);
        assertThat(login.getStatus()).isEqualTo(200);
        assertThat(login.getHeader("Set-Cookie")).contains("Path=/api/v1/auth", "HttpOnly", "Secure", "SameSite=Strict", "Max-Age=");
        String token = cookieValue(login);
        assertThat(db.queryForObject("SELECT count(*) FROM remember_tokens t JOIN users u ON u.id = t.user_id WHERE u.username = ?",
            Integer.class, user)).isEqualTo(1);

        MockHttpServletResponse resumed = resume(token);
        assertThat(resumed.getStatus()).isEqualTo(200);
        assertThat(cookieValue(resumed)).isEqualTo(token);
        JsonNode body = json.readTree(resumed.getContentAsString());
        assertThat(body.get("user").get("username").asText()).isEqualTo(user);
        String jwt = body.get("accessToken").asText();
        assertThat(mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + jwt)).andReturn().getResponse().getStatus())
            .isEqualTo(200);

        MockHttpServletResponse out = mvc.perform(post("/api/v1/auth/logout").header("Authorization", "Bearer " + jwt)
            .cookie(new Cookie("mm_remember", token))).andReturn().getResponse();
        assertThat(out.getStatus()).isEqualTo(204);
        assertThat(out.getHeader("Set-Cookie")).startsWith("mm_remember=;").contains("Max-Age=0");
        MockHttpServletResponse after = resume(token);
        assertThat(after.getStatus()).isEqualTo(401);
        assertThat(after.getContentAsString()).contains("REMEMBER_INVALID");
        assertThat(after.getHeader("Set-Cookie")).contains("Max-Age=0");
    }

    @Test
    void logoutAllAndPasswordChangesEndRememberedSignIns() throws Exception {
        String user = newUser();
        String a = cookieValue(signIn(user, "remember-password-1", true));
        String jwt = json.readTree(resume(a).getContentAsString()).get("accessToken").asText();
        mvc.perform(post("/api/v1/auth/logout-all").header("Authorization", "Bearer " + jwt));
        assertThat(resume(a).getStatus()).isEqualTo(401);

        String b = cookieValue(signIn(user, "remember-password-1", true));
        String jwt2 = json.readTree(resume(b).getContentAsString()).get("accessToken").asText();
        mvc.perform(post("/api/v1/auth/change-password").header("Authorization", "Bearer " + jwt2)
            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(
                Map.of("currentPassword", "remember-password-1", "newPassword", "remember-password-2"))));
        assertThat(resume(b).getStatus()).isEqualTo(401);
        assertThat(db.queryForObject("SELECT count(*) FROM remember_tokens t JOIN users u ON u.id = t.user_id WHERE u.username = ?",
            Integer.class, user)).isZero();
    }

    @Test
    void resumeNeedsAKnownCookieAndOnlyReadsItThere() throws Exception {
        assertThat(resume(null).getStatus()).isEqualTo(401);
        assertThat(resume("not-a-real-token").getStatus()).isEqualTo(401);
        String user = newUser();
        String token = cookieValue(signIn(user, "remember-password-1", true));
        // The cookie is no bearer token: other endpoints ignore it.
        assertThat(mvc.perform(get("/api/v1/auth/me").cookie(new Cookie("mm_remember", token))).andReturn().getResponse().getStatus())
            .isEqualTo(401);
        assertThat(db.queryForObject("SELECT octet_length(token_hash) FROM remember_tokens t JOIN users u ON u.id = t.user_id "
            + "WHERE u.username = ?", Integer.class, user)).isEqualTo(32);
    }
}
