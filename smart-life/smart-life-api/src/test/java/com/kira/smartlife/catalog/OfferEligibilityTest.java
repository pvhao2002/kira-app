package com.kira.smartlife.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.kira.smartlife.catalog.BestOffer.CtaMode;
import com.kira.smartlife.catalog.BestOffer.MatchedBy;
import com.kira.smartlife.support.PostgresTestBase;
import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.LongStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.jdbc.Sql;

/** AC07, AC08 and the §5.2 rules on the §15.1 fixture. */
@Sql(scripts = "/fixtures/core.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class OfferEligibilityTest extends PostgresTestBase {

  @Autowired OfferEligibility eligibility;

  long campaignId;

  @BeforeEach
  void campaign() {
    campaignId = jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
  }

  /** Small builder so each test states only the constraints it cares about. */
  class F {
    Long locked;
    Map<String, String> attrs = Map.of();
    BigDecimal min;
    boolean minEx;
    BigDecimal max;
    boolean maxEx;
    boolean inStock;

    F under(long v) { max = BigDecimal.valueOf(v); maxEx = true; return this; }
    F atMost(long v) { max = BigDecimal.valueOf(v); maxEx = false; return this; }
    F above(long v) { min = BigDecimal.valueOf(v); minEx = true; return this; }
    F inStock() { inStock = true; return this; }
    F attrs(Map<String, String> a) { attrs = a; return this; }
    F locked(long v) { locked = v; return this; }

    EligibilityFilter build() {
      return new EligibilityFilter(locked, attrs, min, minEx, max, maxEx, inStock, NOW, campaignId);
    }
  }

  F f() {
    return new F();
  }

  Optional<BestOffer> best(long productId, F f) {
    return eligibility.best(productId, f.build());
  }

  Set<Long> fixtureMatches(F f) {
    Set<Long> ids = new TreeSet<>();
    LongStream.rangeClosed(101, 109).forEach(id -> best(id, f).ifPresent(b -> ids.add(b.productId())));
    return ids;
  }

  long product(String bandMin, String bandMax, String bandVerifiedAt) {
    long p = jdbc.sql("INSERT INTO product (slug, name, visibility) VALUES (?, 'T', 'PUBLIC') RETURNING id")
        .param("t-" + System.nanoTime()).query(Long.class).single();
    jdbc.sql("""
            INSERT INTO variant (product_id, code, is_default, price_band_min_vnd, price_band_max_vnd,
                                 price_band_verified_at)
            VALUES (?, 'default', true, ?::bigint, ?::bigint, ?::timestamptz)""")
        .params(p, bandMin, bandMax, bandVerifiedAt).update();
    return p;
  }

  long variantOf(long productId) {
    return jdbc.sql("SELECT id FROM variant WHERE product_id = ? AND is_default").param(productId)
        .query(Long.class).single();
  }

  long offer(long productId, long variantId, Long price, String basis, String stock, String checkedAt) {
    return jdbc.sql("""
            INSERT INTO offer (variant_id, product_id, shop_id, source, external_ref, price_vnd, price_basis, stock,
                               checked_at)
            VALUES (?, ?, 1, 'TEST', ?, ?, ?, ?, ?::timestamptz) RETURNING id""")
        .params(variantId, productId, "t-" + System.nanoTime(), price, basis, stock, checkedAt)
        .query(Long.class).single();
  }

  // --- AC07 -----------------------------------------------------------------------------------------------------

  @Test
  void underFiveHundredKExclusiveInStock() {
    assertThat(fixtureMatches(f().under(500_000).inStock())).containsExactly(101L);
  }

  @Test
  void atMostFiveHundredKInStock() {
    assertThat(fixtureMatches(f().atMost(500_000).inStock())).containsExactly(101L, 102L);
  }

  @Test
  void product103And104NeverMatchInStockFilters() {
    assertThat(best(103, f().under(500_000).inStock())).isEmpty();
    assertThat(best(103, f().atMost(500_000).inStock())).isEmpty();
    assertThat(best(104, f().under(500_000).inStock())).isEmpty();
    assertThat(best(104, f().atMost(500_000).inStock())).isEmpty();
  }

  @Test
  void under500kWithoutStockIncludes105ByBand() {
    assertThat(fixtureMatches(f().under(500_000))).contains(101L, 105L).doesNotContain(102L, 104L);
    BestOffer b = best(105, f().under(500_000)).orElseThrow();
    assertThat(b.matchedBy()).isEqualTo(MatchedBy.BAND);
    assertThat(b.priceVnd()).isNull();
    assertThat(b.priceBand().minVnd()).isEqualByComparingTo("350000");
    assertThat(b.priceBand().maxVnd()).isEqualByComparingTo("420000");
    assertThat(b.ctaMode()).isEqualTo(CtaMode.VIEW_PRICE);
  }

  @Test
  void freshPriceMatchIsPriceWithScaleZero() {
    BestOffer b = best(101, f().under(500_000).inStock()).orElseThrow();
    assertThat(b.matchedBy()).isEqualTo(MatchedBy.PRICE);
    assertThat(b.priceVnd()).isEqualTo(new BigDecimal("459000"));
    assertThat(b.offerId()).isEqualTo(401L);
    assertThat(b.linkId()).isEqualTo(601L);
    assertThat(b.ctaMode()).isEqualTo(CtaMode.BUY);
  }

  // --- price band ------------------------------------------------------------------------------------------------

  @Test
  void bandNotUsedWhenFreshPriceExists() {
    long p = product("300000", "400000", "2026-12-15T00:00:00Z");
    offer(p, variantOf(p), 600_000L, "STANDARD", "IN_STOCK", "2026-12-18T01:00:00Z");
    assertThat(best(p, f().under(500_000))).isEmpty();
  }

  @Test
  void bandPartlyAboveBudgetRejected() {
    long p = product("450000", "550000", "2026-12-15T00:00:00Z");
    assertThat(best(p, f().under(500_000))).isEmpty();
  }

  @Test
  void bandLowerBoundDecidesAbove() {
    long p = product("350000", "420000", "2026-12-15T00:00:00Z");
    assertThat(best(p, f().above(300_000))).isPresent();
    assertThat(best(p, f().above(350_000))).isEmpty(); // "trên" is exclusive
  }

  @Test
  void expiredBandIgnored() {
    long p = product("300000", "400000", "2026-11-17T00:00:00Z"); // more than 30 days before asOf
    assertThat(best(p, f().under(500_000))).isEmpty();
    assertThat(best(p, f()).orElseThrow().priceBand()).isNull();
  }

  @Test
  void bandNeverSatisfiesInStock() {
    assertThat(best(105, f().under(500_000).inStock())).isEmpty();
  }

  @Test
  void bandWithFreshStockOnSameOfferMatchesInStock() {
    long p = product("300000", "400000", "2026-12-15T00:00:00Z");
    offer(p, variantOf(p), null, "STANDARD", "IN_STOCK", "2026-12-18T01:00:00Z"); // stock proven, price unknown
    BestOffer b = best(p, f().under(500_000).inStock()).orElseThrow();
    assertThat(b.matchedBy()).isEqualTo(MatchedBy.BAND);
  }

  @Test
  void futureTimestampsAreNeverFresh() {
    long p = product("300000", "400000", "2030-01-01T00:00:00Z");
    offer(p, variantOf(p), 100_000L, "STANDARD", "IN_STOCK", "2030-01-01T00:00:00Z");
    assertThat(best(p, f().under(500_000))).isEmpty();
    assertThat(best(p, f().inStock())).isEmpty();
  }

  // --- AC08 and variant integrity ----------------------------------------------------------------------------------

  @Test
  void whiteInStockUnder500kExcludes103() {
    assertThat(best(103, f().attrs(Map.of("color", "trắng")).inStock().under(500_000))).isEmpty();
    // Without the stock filter the white variant itself matches, with its own offer and no CTA (out of stock).
    BestOffer white = best(103, f().attrs(Map.of("color", "trắng")).under(500_000)).orElseThrow();
    assertThat(white.variantId()).isEqualTo(203L);
    assertThat(white.ctaMode()).isEqualTo(CtaMode.NONE);
  }

  @Test
  void bandOfOneVariantNeverCombinedWithLinkOfAnother() {
    long p = product("300000", "400000", "2026-12-15T00:00:00Z");
    long other = jdbc.sql("INSERT INTO variant (product_id, code) VALUES (?, 'khac') RETURNING id").param(p)
        .query(Long.class).single();
    long o = offer(p, other, 450_000L, "STANDARD", "IN_STOCK", "2026-12-10T00:00:00Z"); // stale
    jdbc.sql("""
            INSERT INTO affiliate_link (offer_id, campaign_id, url, seq, starts_at)
            VALUES (?, ?, 'https://s.shopee.vn/khac', 1, '2026-12-01T00:00:00Z')""").params(o, campaignId).update();

    BestOffer b = best(p, f().under(500_000)).orElseThrow();
    assertThat(b.matchedBy()).isEqualTo(MatchedBy.BAND);
    assertThat(b.variantId()).isEqualTo(variantOf(p));
    assertThat(b.offerId()).isNull();
    assertThat(b.linkId()).isNull();
    assertThat(b.ctaMode()).isEqualTo(CtaMode.NONE);
  }

  @Test
  void lockedVariantNeverSwapped() {
    assertThat(best(103, f().locked(203).inStock())).isEmpty();
    assertThat(best(103, f().locked(213).inStock()).orElseThrow().variantId()).isEqualTo(213L);
  }

  @Test
  void confirmedOutOfStockOfferRankedAfterAvailableOnes() {
    BestOffer b = best(103, f()).orElseThrow();
    assertThat(b.variantId()).isEqualTo(213L);
    assertThat(b.ctaMode()).isEqualTo(CtaMode.BUY);
  }

  // --- CTA and offer choice ----------------------------------------------------------------------------------------

  @Test
  void staleOfferWithoutPriceFilterShowsViewPrice() {
    BestOffer b = best(104, f()).orElseThrow();
    assertThat(b.priceVnd()).isNull();
    assertThat(b.priceCheckedAt()).isNull();
    assertThat(b.matchedBy()).isEqualTo(MatchedBy.NONE);
    assertThat(b.linkId()).isEqualTo(604L);
    assertThat(b.ctaMode()).isEqualTo(CtaMode.VIEW_PRICE);
  }

  @Test
  void expiredLinkGivesCtaNone() {
    BestOffer b = best(109, f()).orElseThrow();
    assertThat(b.offerId()).isEqualTo(409L);
    assertThat(b.linkId()).isNull();
    assertThat(b.affiliateUrl()).isNull();
    assertThat(b.ctaMode()).isEqualTo(CtaMode.NONE);
  }

  @Test
  void voucherPriceIgnoredForPriceFilter() {
    long p = product(null, null, null);
    offer(p, variantOf(p), 400_000L, "VOUCHER", "IN_STOCK", "2026-12-18T01:00:00Z");
    assertThat(best(p, f().under(500_000))).isEmpty();
    assertThat(best(p, f()).orElseThrow().priceVnd()).isNull(); // a voucher price is not the general price
  }

  @Test
  void tieBreakPriceThenFreshnessThenId() {
    long p = product(null, null, null);
    long v = variantOf(p);
    offer(p, v, 500_000L, "STANDARD", "IN_STOCK", "2026-12-18T02:30:00Z");
    offer(p, v, 450_000L, "STANDARD", "IN_STOCK", "2026-12-18T01:00:00Z");
    long fresher = offer(p, v, 450_000L, "STANDARD", "IN_STOCK", "2026-12-18T02:00:00Z");
    offer(p, v, 450_000L, "STANDARD", "IN_STOCK", "2026-12-18T02:00:00Z"); // same, higher id
    assertThat(best(p, f()).orElseThrow().offerId()).isEqualTo(fresher);
  }

  @Test
  void hiddenProductNeverMatches() {
    jdbc.sql("UPDATE product SET visibility = 'HIDDEN' WHERE id = 107").update();
    try {
      assertThat(best(107, f())).isEmpty();
    } finally {
      jdbc.sql("UPDATE product SET visibility = 'PUBLIC' WHERE id = 107").update();
    }
  }
}
