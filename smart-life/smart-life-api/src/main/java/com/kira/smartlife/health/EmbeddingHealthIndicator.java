package com.kira.smartlife.health;

import com.kira.smartlife.config.SlProperties;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Reports the embedding model for dashboards only. It is not in the readiness group: search degrades to lexical when
 * the model is down (spec §14.1), so the API must stay ready.
 */
@Component("embedding")
public class EmbeddingHealthIndicator implements HealthIndicator {

  private final SlProperties props;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(1)).build();

  public EmbeddingHealthIndicator(SlProperties props) {
    this.props = props;
  }

  @Override
  public Health health() {
    if (!props.semanticEnabled()) {
      return Health.up().withDetail("semantic", "disabled").build();
    }
    try {
      HttpRequest req = HttpRequest.newBuilder(URI.create(props.embeddingUrl() + "/health"))
          .timeout(Duration.ofSeconds(1)).build();
      int status = http.send(req, HttpResponse.BodyHandlers.discarding()).statusCode();
      return status == 200 ? Health.up().build() : Health.down().withDetail("status", status).build();
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Health.down().build();
    } catch (Exception e) {
      return Health.down().withDetail("error", e.getClass().getSimpleName()).build();
    }
  }
}
