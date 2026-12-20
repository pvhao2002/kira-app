package com.kira.smartlife.media;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Cloudflare R2 through its S3 API, path-style ({@code endpoint/bucket/key}). Every call, ours or the browser's, uses
 * a short presigned URL, so one signer covers it all. {@code SL_R2_SECRET_FILE} holds the access key id on line 1 and
 * the secret on line 2; neither is ever logged.
 */
@Component
@ConditionalOnProperty(name = "sl.media.provider", havingValue = "R2")
public class R2MediaStore implements MediaStore {

  private static final Duration CALL_TTL = Duration.ofMinutes(5);

  private final URI endpoint;
  private final String bucket;
  private final String accessKey;
  private final String secretKey;
  private final Clock clock;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  public R2MediaStore(MediaProperties props, Clock clock) throws IOException {
    List<String> lines = Files.readAllLines(Path.of(props.r2SecretFile()), StandardCharsets.UTF_8).stream()
        .map(String::strip).filter(s -> !s.isEmpty()).toList();
    if (lines.size() != 2) {
      throw new IllegalStateException("SL_R2_SECRET_FILE must hold the access key id and the secret on two lines");
    }
    this.endpoint = URI.create(props.r2Endpoint());
    this.bucket = props.r2Bucket();
    this.accessKey = lines.get(0);
    this.secretKey = lines.get(1);
    this.clock = clock;
  }

  @Override
  public MediaProperties.Provider provider() {
    return MediaProperties.Provider.R2;
  }

  @Override
  public URI presignPut(String key, Duration ttl) {
    return url("PUT", key, ttl);
  }

  @Override
  public Optional<byte[]> read(String key, long maxBytes) {
    HttpResponse<InputStream> res = send(HttpRequest.newBuilder(url("GET", key, CALL_TTL)).GET(),
        HttpResponse.BodyHandlers.ofInputStream());
    try (InputStream body = res.body()) {
      if (res.statusCode() == 404) {
        return Optional.empty();
      }
      check(res.statusCode(), "GET");
      byte[] bytes = body.readNBytes((int) maxBytes + 1);
      if (bytes.length > maxBytes) {
        throw new TooLargeException();
      }
      return Optional.of(bytes);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  @Override
  public void put(String key, byte[] bytes, String contentType) {
    HttpRequest.Builder req = HttpRequest.newBuilder(url("PUT", key, CALL_TTL))
        .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes));
    if (contentType != null) {
      req.header("Content-Type", contentType);
    }
    if (key.startsWith("public/")) {
      req.header("Cache-Control", "public, max-age=31536000, immutable"); // keys are content hashes
    }
    check(send(req, HttpResponse.BodyHandlers.discarding()).statusCode(), "PUT");
  }

  @Override
  public void delete(String key) {
    int status = send(HttpRequest.newBuilder(url("DELETE", key, CALL_TTL)).DELETE(),
        HttpResponse.BodyHandlers.discarding()).statusCode();
    if (status != 404) {
      check(status, "DELETE");
    }
  }

  private URI url(String method, String key, Duration ttl) {
    String host = endpoint.getPort() == -1 ? endpoint.getHost() : endpoint.getHost() + ":" + endpoint.getPort();
    return SigV4.presign(method, endpoint.getScheme(), host, "/" + bucket + "/" + MediaStore.checkKey(key), "auto",
        accessKey, secretKey, clock.instant(), ttl);
  }

  private <T> HttpResponse<T> send(HttpRequest.Builder req, HttpResponse.BodyHandler<T> handler) {
    try {
      return http.send(req.timeout(Duration.ofSeconds(30)).build(), handler);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("Interrupted while calling media storage", e);
    }
  }

  /** The status only: a signed URL or a provider body never reaches logs. */
  private static void check(int status, String method) {
    if (status / 100 != 2) {
      throw new IllegalStateException("Media storage " + method + " failed with HTTP " + status);
    }
  }
}
