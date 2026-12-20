package com.kira.smartlife.catalog;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.kira.smartlife.support.PostgresTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class CatalogSchemaTest extends PostgresTestBase {

  long productId;
  long variantId;
  long offerId;
  long campaignId;

  @BeforeEach
  void seed() {
    String slug = "p-" + System.nanoTime();
    productId = jdbc.sql("INSERT INTO product (slug, name, brand, model_code) VALUES (?, 'P', 'Logitech', 'G304') RETURNING id")
        .param(slug).query(Long.class).single();
    variantId = variant(productId, "v1", false);
    long shopId = jdbc.sql("INSERT INTO shop (platform, external_id, display_name) VALUES ('shopee', ?, 'S') RETURNING id")
        .param(slug).query(Long.class).single();
    offerId = jdbc.sql("""
            INSERT INTO offer (variant_id, product_id, shop_id, source, external_ref) VALUES (?, ?, ?, 'TEST', ?)
            RETURNING id""").params(variantId, productId, shopId, slug).query(Long.class).single();
    campaignId = jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
  }

  private long variant(long product, String code, boolean isDefault) {
    return jdbc.sql("INSERT INTO variant (product_id, code, is_default) VALUES (?, ?, ?) RETURNING id")
        .params(product, code, isDefault).query(Long.class).single();
  }

  private void link(String url, String startsAt, String endsAt) {
    jdbc.sql("""
            INSERT INTO affiliate_link (offer_id, campaign_id, url, seq, starts_at, ends_at)
            VALUES (?, ?, ?, (SELECT coalesce(max(seq), 0) + 1 FROM affiliate_link WHERE offer_id = ?),
                    ?::timestamptz, ?::timestamptz)""")
        .params(offerId, campaignId, url, offerId, startsAt, endsAt).update();
  }

  @Test
  void overlappingActiveLinksForSameOfferCampaignRejected() {
    link("https://s.shopee.vn/a", "2026-12-01T00:00:00Z", null);
    assertThatThrownBy(() -> link("https://s.shopee.vn/b", "2026-12-10T00:00:00Z", null))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void adjacentIntervalsAllowed() {
    link("https://s.shopee.vn/a", "2026-12-01T00:00:00Z", "2026-12-10T00:00:00Z");
    assertThatCode(() -> link("https://s.shopee.vn/b", "2026-12-10T00:00:00Z", null)).doesNotThrowAnyException();
  }

  @Test
  void secondDefaultVariantRejected() {
    variant(productId, "d1", true);
    assertThatThrownBy(() -> variant(productId, "d2", true)).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void negativePriceRejected() {
    assertThatThrownBy(() -> jdbc.sql("UPDATE offer SET price_vnd = -1 WHERE id = ?").param(offerId).update())
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void nullPriceAllowed() {
    assertThatCode(() -> jdbc.sql("UPDATE offer SET price_vnd = NULL WHERE id = ?").param(offerId).update())
        .doesNotThrowAnyException();
  }

  @Test
  void httpLinkRejected() {
    assertThatThrownBy(() -> link("http://s.shopee.vn/a", "2026-12-01T00:00:00Z", null))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void modelCodeMayRepeatAcrossBrands() {
    assertThatCode(() -> jdbc.sql("""
            INSERT INTO product (slug, name, brand, model_code) VALUES (?, 'Other', 'Razer', 'G304')""")
        .param("q-" + System.nanoTime()).update()).doesNotThrowAnyException();
  }

  @Test
  void partialPriceBandRejected() {
    assertThatThrownBy(() -> jdbc.sql("UPDATE variant SET price_band_min_vnd = 100000 WHERE id = ?")
        .param(variantId).update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void bandMinAboveMaxRejected() {
    assertThatThrownBy(() -> jdbc.sql("""
            UPDATE variant SET price_band_min_vnd = 500000, price_band_max_vnd = 400000, price_band_verified_at = now()
             WHERE id = ?""").param(variantId).update()).isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void offerVariantMustBelongToProduct() {
    long otherProduct = jdbc.sql("INSERT INTO product (slug, name) VALUES (?, 'X') RETURNING id")
        .param("x-" + System.nanoTime()).query(Long.class).single();
    assertThatThrownBy(() -> jdbc.sql("UPDATE offer SET product_id = ? WHERE id = ?").params(otherProduct, offerId).update())
        .isInstanceOf(DataIntegrityViolationException.class);
  }
}
