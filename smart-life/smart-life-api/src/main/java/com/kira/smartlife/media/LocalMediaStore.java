package com.kira.smartlife.media;

import com.kira.smartlife.common.DomainException;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Dev storage on disk. "Presigned" PUTs go to {@code /api/v1/admin/media/local-upload}, signed with a key that lives
 * only as long as the process. Only {@code public/} is served, at {@code /media/public/**}.
 */
@Component
@ConditionalOnProperty(name = "sl.media.provider", havingValue = "LOCAL", matchIfMissing = true)
public class LocalMediaStore implements MediaStore, WebMvcConfigurer {

  public static final String UPLOAD_PATH = "/api/v1/admin/media/local-upload";
  static final String UPLOAD_SUBPATH = "/local-upload";

  private final Path root;
  private final Clock clock;
  private final byte[] signingKey = new byte[32];

  public LocalMediaStore(MediaProperties props, Clock clock) throws IOException {
    this.root = Files.createDirectories(Path.of(props.dir()).toAbsolutePath().normalize());
    this.clock = clock;
    new SecureRandom().nextBytes(signingKey);
  }

  @Override
  public MediaProperties.Provider provider() {
    return MediaProperties.Provider.LOCAL;
  }

  @Override
  public URI presignPut(String key, Duration ttl) {
    long expires = clock.instant().plus(ttl).getEpochSecond();
    return UriComponentsBuilder.fromPath(UPLOAD_PATH).queryParam("key", MediaStore.checkKey(key))
        .queryParam("expires", expires).queryParam("sig", sign(key, expires)).build().toUri();
  }

  /** Called by the upload endpoint: the signature, the expiry and a {@code tmp/} key are all required. */
  public void acceptUpload(String key, long expires, String sig, InputStream body, long maxBytes) {
    boolean valid = key != null && key.startsWith("tmp/") && MediaStore.KEY.matcher(key).matches()
        && sig != null && MessageDigest.isEqual(sign(key, expires).getBytes(StandardCharsets.UTF_8),
        sig.getBytes(StandardCharsets.UTF_8))
        && clock.instant().getEpochSecond() <= expires;
    if (!valid) {
      throw new DomainException(HttpStatus.FORBIDDEN, "UPLOAD_URL_INVALID", "Đường dẫn tải lên không hợp lệ hoặc đã hết hạn.");
    }
    byte[] bytes;
    try {
      bytes = body.readNBytes((int) maxBytes + 1);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    if (bytes.length > maxBytes) {
      throw new DomainException(HttpStatus.PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE", "Tệp quá lớn.");
    }
    put(key, bytes, null);
  }

  @Override
  public Optional<byte[]> read(String key, long maxBytes) {
    Path p = path(key);
    try {
      if (Files.size(p) > maxBytes) {
        throw new TooLargeException();
      }
      return Optional.of(Files.readAllBytes(p));
    } catch (NoSuchFileException e) {
      return Optional.empty();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  @Override
  public void put(String key, byte[] bytes, String contentType) {
    Path p = path(key);
    try {
      Files.createDirectories(p.getParent());
      Path tmp = Files.createTempFile(p.getParent(), ".up-", ".part");
      Files.write(tmp, bytes);
      Files.move(tmp, p, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  @Override
  public void delete(String key) {
    try {
      Files.deleteIfExists(path(key));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  @Override
  public void addResourceHandlers(ResourceHandlerRegistry registry) {
    registry.addResourceHandler("/media/public/**").addResourceLocations(root.resolve("public").toUri().toString());
  }

  private Path path(String key) {
    Path p = root.resolve(MediaStore.checkKey(key)).normalize();
    if (!p.startsWith(root)) {
      throw new IllegalArgumentException("Invalid media key");
    }
    return p;
  }

  private String sign(String key, long expires) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(signingKey, "HmacSHA256"));
      return HexFormat.of().formatHex(mac.doFinal((key + "\n" + expires).getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException | InvalidKeyException e) {
      throw new IllegalStateException(e);
    }
  }
}
