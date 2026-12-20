package com.kira.smartlife.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.servlet.http.Cookie;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** One pinned pgvector container for the whole run; Flyway migrates it when the context starts. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(PostgresTestBase.FixedClock.class)
public abstract class PostgresTestBase {

  /** Same image as docker-compose.yml: tests run against what production runs. */
  public static final DockerImageName IMAGE = DockerImageName
      .parse("pgvector/pgvector:0.8.7-pg17@sha256:b513c48566e4777cd3370451400000c78eda6a08131d68f4c31d4a76f27bd8fd")
      .asCompatibleSubstituteFor("postgres");

  public static final Instant NOW = Instant.parse("2026-12-18T03:00:00Z");

  /** Local media store root for the whole run. */
  public static final java.nio.file.Path MEDIA_DIR = createMediaDir();

  private static java.nio.file.Path createMediaDir() {
    try {
      return java.nio.file.Files.createTempDirectory("sl-media-test-");
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>(IMAGE).withDatabaseName("smartlife");

  static {
    POSTGRES.start();
  }

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("SL_DB_URL", POSTGRES::getJdbcUrl);
    registry.add("SL_DB_USER", POSTGRES::getUsername);
    registry.add("SL_DB_PASSWORD", POSTGRES::getPassword);
    registry.add("sl.jobs.scheduling-enabled", () -> "false");
    registry.add("management.server.port", () -> "0");
    registry.add("sl.media.dir", () -> MEDIA_DIR.toString());
  }

  @Autowired protected MockMvc mvc;
  @Autowired protected JdbcClient jdbc;

  /** Cost 4 keeps tests fast; the app hashes new passwords at cost 12. */
  private static final BCryptPasswordEncoder FAST = new BCryptPasswordEncoder(4);
  public static final String PASSWORD = "Mat-khau-dung-123";

  protected long createUser(String email, String role) {
    return jdbc.sql("INSERT INTO admin_user (email_norm, password_hash, role) VALUES (?, ?, ?) RETURNING id")
        .params(email, FAST.encode(PASSWORD), role).query(Long.class).single();
  }

  /** A logged-in browser: the session cookie plus the double-submit CSRF cookie and header. */
  public record AdminSession(Cookie session, Cookie xsrf) implements RequestPostProcessor {
    @Override
    public MockHttpServletRequest postProcessRequest(MockHttpServletRequest req) {
      req.setCookies(session, xsrf);
      req.addHeader("X-XSRF-TOKEN", xsrf.getValue());
      return req;
    }
  }

  protected Cookie csrfCookie() throws Exception {
    return mvc.perform(get("/api/v1/admin/auth/csrf")).andExpect(status().isOk())
        .andReturn().getResponse().getCookie("XSRF-TOKEN");
  }

  protected MvcResult loginRequest(String email, String password, String ip, Cookie... extra) throws Exception {
    Cookie xsrf = csrfCookie();
    Cookie[] cookies = java.util.stream.Stream.concat(java.util.stream.Stream.of(xsrf), java.util.Arrays.stream(extra))
        .toArray(Cookie[]::new);
    return mvc.perform(post("/api/v1/admin/auth/login")
            .with(r -> { r.setRemoteAddr(ip); return r; })
            .cookie(cookies)
            .header("X-XSRF-TOKEN", xsrf.getValue())
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
        .andReturn();
  }

  protected AdminSession login(String email) throws Exception {
    MvcResult res = loginRequest(email, PASSWORD, "10.9.9.9");
    org.assertj.core.api.Assertions.assertThat(res.getResponse().getStatus()).isEqualTo(200);
    return new AdminSession(res.getResponse().getCookie("SL_ADMIN"), lastCookie(res, "XSRF-TOKEN"));
  }

  /** Login clears the old CSRF cookie and sets the rotated one: the last non-empty value wins in a browser. */
  protected static Cookie lastCookie(MvcResult res, String name) {
    return java.util.Arrays.stream(res.getResponse().getCookies())
        .filter(c -> c.getName().equals(name) && !c.getValue().isEmpty())
        .reduce((a, b) -> b).orElseThrow();
  }

  protected AdminSession loginAs(String role) throws Exception {
    String email = role.toLowerCase() + "-" + java.util.UUID.randomUUID() + "@example.com";
    createUser(email, role);
    return login(email);
  }

  @TestConfiguration
  public static class FixedClock {
    @Bean
    @Primary
    Clock testClock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }

    @Bean
    @Primary
    com.kira.smartlife.media.ImageProcessor.VipsRunner vipsInContainer() {
      return new VipsContainerRunner();
    }
  }
}
