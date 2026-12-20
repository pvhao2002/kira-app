package com.kira.smartlife.config;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.validation.annotation.Validated;

/**
 * Smart Life settings (spec §14.1). application.yml maps each {@code SL_*} env var to {@code sl.*} explicitly, so the
 * messages below name the env var the operator has to set.
 */
@Validated
@ConfigurationProperties("sl")
public record SlProperties(
    @NotBlank(message = "SL_DB_URL is required") String dbUrl,
    @DefaultValue("http://localhost:3000") String publicOrigin,
    @DefaultValue("http://localhost:4200") String adminOrigin,
    @DefaultValue("http://localhost:8090/media") String mediaOrigin,
    @DefaultValue("http://localhost:8080") String apiInternalUrl,
    @DefaultValue("http://localhost:3000") String webInternalUrl,
    String embeddingUrl,
    @DefaultValue("400ms") Duration embeddingQueryTimeout,
    @DefaultValue("e5-small-v1") String modelKey,
    @DefaultValue("384") int modelDim,
    @DefaultValue("false") boolean semanticEnabled,
    @DefaultValue("MANUAL") AffiliateMode affiliateMode,
    @DefaultValue({"shopee.vn", "s.shopee.vn"}) List<String> affiliateAllowedHosts,
    @DefaultValue("false") boolean trackingEnabled,
    @DefaultValue("PT24H") Duration priceMaxAge,
    @DefaultValue("P30D") Duration priceBandMaxAge,
    @Min(value = 1, message = "SL_JOB_CONCURRENCY must be at least 1") @DefaultValue("4") int jobConcurrency,
    String revalidationSecretFile) {

  public enum AffiliateMode { MANUAL, ADAPTER }

  @AssertTrue(message = "SL_EMBEDDING_URL is required when SL_SEMANTIC_ENABLED=true")
  public boolean isEmbeddingConfigured() {
    return !semanticEnabled || (embeddingUrl != null && !embeddingUrl.isBlank());
  }

  // Adapter mode is P1 (spec §5.3): no adapter secrets exist yet, so MANUAL needs none and ADAPTER cannot start.
  @AssertTrue(message = "SL_AFFILIATE_MODE=ADAPTER is not available in P0; use MANUAL")
  public boolean isAffiliateModeSupported() {
    return affiliateMode != AffiliateMode.ADAPTER;
  }
}
