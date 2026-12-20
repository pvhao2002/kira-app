package com.kira.smartlife.media;

import jakarta.validation.constraints.AssertTrue;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/** {@code SL_MEDIA_PROVIDER}, {@code SL_MEDIA_DIR}, {@code SL_R2_*} (spec §14.1). */
@Validated
@ConfigurationProperties("sl.media")
public record MediaProperties(@DefaultValue("LOCAL") Provider provider, @DefaultValue("./media-data") String dir,
                              String r2Bucket, String r2Endpoint, String r2SecretFile) {

  public enum Provider { LOCAL, R2 }

  @AssertTrue(message = "SL_MEDIA_PROVIDER=r2 needs SL_R2_BUCKET, SL_R2_ENDPOINT and SL_R2_SECRET_FILE")
  public boolean isR2Configured() {
    return provider != Provider.R2 || (notBlank(r2Bucket) && notBlank(r2Endpoint) && notBlank(r2SecretFile));
  }

  private static boolean notBlank(String s) {
    return s != null && !s.isBlank();
  }
}
