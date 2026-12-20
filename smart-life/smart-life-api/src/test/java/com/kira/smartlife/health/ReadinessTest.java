package com.kira.smartlife.health;

import static org.assertj.core.api.Assertions.assertThat;

import com.kira.smartlife.support.PostgresTestBase;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalManagementPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;

/** Own container, because the second test stops it. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ReadinessTest {

  static final PostgreSQLContainer<?> DB = new PostgreSQLContainer<>(PostgresTestBase.IMAGE);

  static {
    DB.start();
  }

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry r) {
    r.add("SL_DB_URL", DB::getJdbcUrl);
    r.add("SL_DB_USER", DB::getUsername);
    r.add("SL_DB_PASSWORD", DB::getPassword);
    r.add("sl.jobs.scheduling-enabled", () -> "false");
    r.add("management.server.port", () -> "0");
    r.add("spring.datasource.hikari.connection-timeout", () -> "1000");
    // Semantic on, model unreachable: must not affect readiness.
    r.add("sl.semantic-enabled", () -> "true");
    r.add("sl.embedding-url", () -> "http://127.0.0.1:9");
  }

  @LocalManagementPort int managementPort;

  private int readiness() throws Exception {
    HttpRequest req = HttpRequest.newBuilder(
        URI.create("http://127.0.0.1:" + managementPort + "/actuator/health/readiness")).build();
    return HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.discarding()).statusCode();
  }

  @Test
  @Order(1)
  void embeddingDownKeepsReadinessUp() throws Exception {
    assertThat(readiness()).isEqualTo(200);
  }

  @Test
  @Order(2)
  void databaseDownMakesReadiness503() throws Exception {
    DB.stop();
    assertThat(readiness()).isEqualTo(503);
  }
}
