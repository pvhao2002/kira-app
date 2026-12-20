package com.kira.smartlife.catalog;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;

/**
 * Constraints a single offer of a single variant must meet together (spec §5.2). Null prices mean "no bound";
 * {@code variantAttrs} must all match the variant's {@code spec_json}.
 */
public record EligibilityFilter(Long lockedVariantId, Map<String, String> variantAttrs, BigDecimal minPrice,
                                boolean minExclusive, BigDecimal maxPrice, boolean maxExclusive, boolean inStock,
                                Instant asOf, long campaignId) {

  public EligibilityFilter {
    variantAttrs = variantAttrs == null ? Map.of() : Map.copyOf(variantAttrs);
  }

  public boolean hasPriceBound() {
    return minPrice != null || maxPrice != null;
  }
}
