package com.kira.smartlife.catalog;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * The one result per product (spec §5.2.6). {@code priceVnd} is null unless a fresh STANDARD price exists;
 * {@code priceBand} is set only while the band is within SL_PRICE_BAND_MAX_AGE and is never a price.
 */
public record BestOffer(long productId, long variantId, Long offerId, BigDecimal priceVnd, Instant priceCheckedAt,
                        PriceBand priceBand, MatchedBy matchedBy, Long linkId, String affiliateUrl,
                        Instant linkEndsAt, CtaMode ctaMode) {

  /** How a price constraint was met: by a fresh price, by the editorial band, or there was no price constraint. */
  public enum MatchedBy { PRICE, BAND, NONE }

  /** BUY: fresh price and a live link. VIEW_PRICE: live link, no fresh price. NONE: no live link, or out of stock. */
  public enum CtaMode { BUY, VIEW_PRICE, NONE }

  public record PriceBand(BigDecimal minVnd, BigDecimal maxVnd, Instant verifiedAt) {}
}
