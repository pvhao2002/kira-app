package com.kira.smartlife.media;

import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Object storage behind provider-neutral keys (spec §11): {@code tmp/} for uploads, {@code originals/} private,
 * {@code public/} served from {@code SL_MEDIA_ORIGIN}. Local disk in dev, R2 in production.
 */
public interface MediaStore {

  Pattern KEY = Pattern.compile("^(tmp|originals|public)/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\\.(jpg|png|webp)$");

  MediaProperties.Provider provider();

  /** A URL the browser can PUT the upload to until {@code ttl} runs out. */
  URI presignPut(String key, Duration ttl);

  /** The object, or empty when absent. Throws {@link TooLargeException} past {@code maxBytes}. */
  Optional<byte[]> read(String key, long maxBytes);

  void put(String key, byte[] bytes, String contentType);

  /** Deleting a missing object is not an error. */
  void delete(String key);

  static String checkKey(String key) {
    if (key == null || !KEY.matcher(key).matches()) {
      throw new IllegalArgumentException("Invalid media key");
    }
    return key;
  }

  class TooLargeException extends RuntimeException {
    public TooLargeException() {
      super("Object exceeds the size limit", null, false, false);
    }
  }
}
