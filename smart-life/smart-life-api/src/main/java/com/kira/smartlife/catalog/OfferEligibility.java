package com.kira.smartlife.catalog;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kira.smartlife.catalog.BestOffer.CtaMode;
import com.kira.smartlife.catalog.BestOffer.MatchedBy;
import com.kira.smartlife.catalog.BestOffer.PriceBand;
import com.kira.smartlife.config.SlProperties;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The single offer policy of spec §5.2, shared by product cards, product pages and search. Every condition (variant,
 * price or band, stock, link) is judged on one offer row of one variant, so a cheap out-of-stock variant can never
 * lend its price to an in-stock sibling, and a band is never paired with another variant's link.
 */
@Component
public class OfferEligibility {

  /** SQL plus its named parameters (all prefixed {@code el_}). */
  public record SqlFragment(String sql, Map<String, Object> params) {}

  private final JdbcClient jdbc;
  private final SlProperties props;
  private final ObjectMapper json;

  public OfferEligibility(JdbcClient jdbc, SlProperties props, ObjectMapper json) {
    this.jdbc = jdbc;
    this.props = props;
    this.json = json;
  }

  /**
   * A parenthesized subquery for {@code JOIN LATERAL <sql> bo ON true}, correlated to an outer {@code product p}. It
   * yields at most one row: variant_id, offer_id, price_vnd, price_checked_at, band_min, band_max, band_verified_at,
   * matched_by, link_id, affiliate_url, link_ends_at, cta_mode. No row means the product does not qualify.
   */
  public SqlFragment lateral(EligibilityFilter f) {
    Map<String, Object> params = new HashMap<>();
    params.put("el_as_of", Timestamp.from(f.asOf()));
    params.put("el_price_from", Timestamp.from(f.asOf().minus(props.priceMaxAge())));
    params.put("el_band_from", Timestamp.from(f.asOf().minus(props.priceBandMaxAge())));
    params.put("el_campaign", f.campaignId());

    String priceOk = bounds(f, "o.price_vnd", "o.price_vnd", params);
    String bandOk = bounds(f, "v.price_band_min_vnd", "v.price_band_max_vnd", params);

    StringBuilder where = new StringBuilder("v.product_id = p.id AND v.enabled");
    if (f.lockedVariantId() != null) {
      where.append(" AND v.id = :el_locked");
      params.put("el_locked", f.lockedVariantId());
    }
    if (!f.variantAttrs().isEmpty()) {
      // Values from the query are lower case; editors may type "Trắng".
      where.append(" AND CAST(lower(v.spec_json::text) AS jsonb) @> CAST(:el_attrs AS jsonb)");
      params.put("el_attrs", toJson(f.variantAttrs()));
    }
    if (f.inStock()) {
      // Stock is proven only by a fresh check of this very offer; a band never proves it.
      where.append(" AND o.stock = 'IN_STOCK' AND o.checked_at BETWEEN :el_price_from AND :el_as_of");
    }
    if (f.hasPriceBound()) {
      where.append(" AND ((x.fresh_price AND ").append(priceOk).append(")");
      // §5.2.3: the band counts only when the variant has no fresh price at all and the whole band fits. When stock
      // is filtered it is still proven by this same offer above; a band never proves it.
      where.append(" OR (NOT x.variant_has_fresh_price AND x.band_valid AND ").append(bandOk).append(")");
      where.append(")");
    }
    String matchedBy = f.hasPriceBound()
        ? "CASE WHEN x.fresh_price AND " + priceOk + " THEN 'PRICE' ELSE 'BAND' END"
        : "'NONE'";

    String sql = """
        (SELECT v.id AS variant_id, o.id AS offer_id,
                CASE WHEN x.fresh_price THEN o.price_vnd END AS price_vnd,
                CASE WHEN x.fresh_price THEN o.checked_at END AS price_checked_at,
                CASE WHEN x.band_valid THEN v.price_band_min_vnd END AS band_min,
                CASE WHEN x.band_valid THEN v.price_band_max_vnd END AS band_max,
                CASE WHEN x.band_valid THEN v.price_band_verified_at END AS band_verified_at,
                %s AS matched_by,
                l.id AS link_id, l.url AS affiliate_url, l.ends_at AS link_ends_at,
                CASE WHEN l.id IS NULL OR x.confirmed_out_of_stock THEN 'NONE'
                     WHEN x.fresh_price THEN 'BUY' ELSE 'VIEW_PRICE' END AS cta_mode
           FROM variant v
           LEFT JOIN offer o
                  ON o.variant_id = v.id AND o.status = 'ACTIVE'
                 AND (o.valid_until IS NULL OR o.valid_until > :el_as_of)
                 AND EXISTS (SELECT 1 FROM shop s WHERE s.id = o.shop_id AND s.status = 'APPROVED')
          CROSS JOIN LATERAL (SELECT
                coalesce(o.price_vnd IS NOT NULL AND o.price_basis = 'STANDARD'
                         AND o.checked_at BETWEEN :el_price_from AND :el_as_of, false) AS fresh_price,
                coalesce(o.stock = 'OUT_OF_STOCK' AND o.checked_at BETWEEN :el_price_from AND :el_as_of, false) AS confirmed_out_of_stock,
                coalesce(v.price_band_verified_at BETWEEN :el_band_from AND :el_as_of, false) AS band_valid,
                EXISTS (SELECT 1 FROM offer o2 JOIN shop s2 ON s2.id = o2.shop_id AND s2.status = 'APPROVED'
                         WHERE o2.variant_id = v.id AND o2.status = 'ACTIVE'
                           AND (o2.valid_until IS NULL OR o2.valid_until > :el_as_of)
                           AND o2.price_vnd IS NOT NULL AND o2.price_basis = 'STANDARD'
                           AND o2.checked_at BETWEEN :el_price_from AND :el_as_of) AS variant_has_fresh_price) x
           LEFT JOIN LATERAL (
                SELECT l.id, l.url, l.ends_at
                  FROM affiliate_link l
                  JOIN campaign c ON c.id = l.campaign_id AND c.enabled
                   AND c.starts_at <= :el_as_of AND (c.ends_at IS NULL OR c.ends_at > :el_as_of)
                 WHERE l.offer_id = o.id AND l.campaign_id = :el_campaign AND l.state = 'ACTIVE'
                   AND l.starts_at <= :el_as_of AND (l.ends_at IS NULL OR l.ends_at > :el_as_of)
                 ORDER BY l.seq DESC
                 LIMIT 1) l ON true
          WHERE %s
          ORDER BY x.confirmed_out_of_stock,
                   CASE WHEN x.fresh_price THEN o.price_vnd END ASC NULLS LAST,
                   o.checked_at DESC NULLS LAST, o.id ASC NULLS LAST, v.is_default DESC, v.id
          LIMIT 1)""".formatted(matchedBy, where);
    return new SqlFragment(sql, params);
  }

  public Optional<BestOffer> best(long productId, EligibilityFilter f) {
    SqlFragment frag = lateral(f);
    Map<String, Object> params = new HashMap<>(frag.params());
    params.put("el_product", productId);
    return jdbc.sql("SELECT p.id AS product_id, bo.* FROM product p JOIN LATERAL " + frag.sql() + " bo ON true"
            + " WHERE p.id = :el_product AND p.visibility = 'PUBLIC'")
        .params(params)
        .query(OfferEligibility::map)
        .optional();
  }

  /** Reads one row produced with {@link #lateral} (plus {@code product_id}). */
  public static BestOffer map(ResultSet rs, int row) throws SQLException {
    PriceBand band = rs.getBigDecimal("band_min") == null ? null
        : new PriceBand(rs.getBigDecimal("band_min"), rs.getBigDecimal("band_max"), instant(rs, "band_verified_at"));
    return new BestOffer(rs.getLong("product_id"), rs.getLong("variant_id"), rs.getObject("offer_id", Long.class),
        rs.getBigDecimal("price_vnd"), instant(rs, "price_checked_at"), band,
        MatchedBy.valueOf(rs.getString("matched_by")), rs.getObject("link_id", Long.class),
        rs.getString("affiliate_url"), instant(rs, "link_ends_at"), CtaMode.valueOf(rs.getString("cta_mode")));
  }

  /** "dưới X" and "trên X" are exclusive, "không quá X" and "từ X" inclusive; min checks the lower column. */
  private static String bounds(EligibilityFilter f, String lowerCol, String upperCol, Map<String, Object> params) {
    StringBuilder sb = new StringBuilder("true");
    if (f.minPrice() != null) {
      sb.append(" AND ").append(lowerCol).append(f.minExclusive() ? " > " : " >= ").append(":el_min");
      params.put("el_min", f.minPrice());
    }
    if (f.maxPrice() != null) {
      sb.append(" AND ").append(upperCol).append(f.maxExclusive() ? " < " : " <= ").append(":el_max");
      params.put("el_max", f.maxPrice());
    }
    return "(" + sb + ")";
  }

  private static Instant instant(ResultSet rs, String col) throws SQLException {
    Timestamp ts = rs.getTimestamp(col);
    return ts == null ? null : ts.toInstant();
  }

  private String toJson(Map<String, String> attrs) {
    try {
      return json.writeValueAsString(attrs);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException(e);
    }
  }
}
