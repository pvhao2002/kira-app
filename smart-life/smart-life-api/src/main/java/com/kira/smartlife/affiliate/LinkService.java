package com.kira.smartlife.affiliate;

import com.kira.smartlife.audit.AuditLog;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.ETags;
import com.kira.smartlife.config.SlProperties;
import com.kira.smartlife.jobs.OutboxWriter;
import java.net.URI;
import java.net.URISyntaxException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Affiliate links are append-only per (offer, campaign): a new URL closes the open one and gets the next seq. */
@Service
public class LinkService {

  public record AffiliateLink(long id, long offerId, long campaignId, String url, int seq, String state,
                              Long approvedBy, Instant startsAt, Instant endsAt, long version) {}

  static final int MAX_URL = 2048;

  private final JdbcClient jdbc;
  private final SlProperties props;
  private final AuditLog audit;
  private final OutboxWriter outbox;

  public LinkService(JdbcClient jdbc, SlProperties props, AuditLog audit, OutboxWriter outbox) {
    this.jdbc = jdbc;
    this.props = props;
    this.audit = audit;
    this.outbox = outbox;
  }

  /**
   * Null when the URL is acceptable, otherwise the error code. Only https on an allow-listed host, compared exactly,
   * with no userinfo or port, so {@code https://shopee.vn@evil.com} and {@code shopee.vn.evil.com} both fail.
   */
  public static String urlProblem(String url, List<String> allowedHosts) {
    if (url == null || url.isBlank() || url.length() > MAX_URL) {
      return "LINK_URL_INVALID";
    }
    URI uri;
    try {
      uri = new URI(url.strip());
    } catch (URISyntaxException e) {
      return "LINK_URL_INVALID";
    }
    if (!"https".equalsIgnoreCase(uri.getScheme())) {
      return "LINK_NOT_HTTPS";
    }
    if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getPort() != -1) {
      return "LINK_URL_INVALID";
    }
    String host = uri.getHost().toLowerCase(Locale.ROOT);
    return allowedHosts.stream().anyMatch(h -> h.strip().equalsIgnoreCase(host)) ? null : "LINK_HOST_NOT_ALLOWED";
  }

  public void requireAllowed(String url) {
    String problem = urlProblem(url, props.affiliateAllowedHosts());
    if (problem != null) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, problem,
          "Link phải là https và thuộc tên miền được phép.");
    }
  }

  /**
   * Plan Task 2.3: lock the offer row so concurrent replaces queue up, set {@code ends_at = startsAt} on the open link,
   * insert {@code seq + 1}. Audit and outbox share this transaction.
   */
  @Transactional
  public AffiliateLink replace(long offerId, long campaignId, String newUrl, Instant startsAt, long actorId) {
    return replace(offerId, campaignId, newUrl, startsAt, null, actorId);
  }

  /** As above, with an end for the new link ({@code null} = open-ended). */
  @Transactional
  public AffiliateLink replace(long offerId, long campaignId, String newUrl, Instant startsAt, Instant endsAt,
                               long actorId) {
    requireAllowed(newUrl);
    if (endsAt != null && !endsAt.isAfter(startsAt)) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "LINK_PERIOD_INVALID",
          "Thời điểm hết hạn phải sau thời điểm bắt đầu.");
    }
    jdbc.sql("SELECT id FROM offer WHERE id = ? FOR UPDATE").param(offerId).query(Long.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "OFFER_NOT_FOUND",
            "Ưu đãi không tồn tại."));
    Timestamp start = Timestamp.from(startsAt);
    List<AffiliateLink> closing = jdbc.sql(SELECT + " " + """
             WHERE offer_id = ? AND campaign_id = ? AND state = 'ACTIVE' AND starts_at <= ?
               AND (ends_at IS NULL OR ends_at > ?)""")
        .params(offerId, campaignId, start, start).query(AffiliateLink.class).list();
    jdbc.sql("""
            UPDATE affiliate_link SET ends_at = ?, version = version + 1, updated_at = now()
             WHERE offer_id = ? AND campaign_id = ? AND state = 'ACTIVE' AND starts_at < ?
               AND (ends_at IS NULL OR ends_at > ?)""")
        .params(start, offerId, campaignId, start, start).update();
    // A link starting at this very instant never served anyone: it is superseded, not shortened to zero length.
    jdbc.sql("""
            UPDATE affiliate_link SET state = 'INACTIVE', version = version + 1, updated_at = now()
             WHERE offer_id = ? AND campaign_id = ? AND state = 'ACTIVE' AND starts_at = ?""")
        .params(offerId, campaignId, start).update();
    // A link scheduled to start after startsAt still overlaps; the exclusion constraint turns that into a 409.
    long id = jdbc.sql("""
            INSERT INTO affiliate_link (offer_id, campaign_id, url, seq, approved_by, starts_at, ends_at)
            VALUES (?, ?, ?, (SELECT coalesce(max(seq), 0) + 1 FROM affiliate_link WHERE offer_id = ? AND campaign_id = ?),
                    ?, ?, ?)
            RETURNING id""")
        .params(offerId, campaignId, newUrl.strip(), offerId, campaignId, actorId, start,
            endsAt == null ? null : Timestamp.from(endsAt))
        .query(Long.class).single();
    AffiliateLink created = find(id);

    Map<String, Object> before = new LinkedHashMap<>();
    before.put("closed", closing.stream().map(l -> Map.of("id", l.id(), "url", l.url())).toList());
    audit.record(actorId, "REPLACE", "AFFILIATE_LINK", id, before, created);
    for (AffiliateLink l : closing) {
      changed(l.id());
    }
    changed(id);
    return created;
  }

  @Transactional
  public AffiliateLink setState(long id, long expectedVersion, String state, long actorId) {
    AffiliateLink before = find(id);
    if (before.state().equals("REVOKED")) {
      throw new DomainException(HttpStatus.CONFLICT, "LINK_REVOKED", "Link đã bị thu hồi, không thể dùng lại.");
    }
    if (state.equals("ACTIVE")) {
      requireAllowed(before.url()); // the allow-list may have shrunk since the link was approved
    }
    int rows = jdbc.sql("""
            UPDATE affiliate_link SET state = ?, version = version + 1, updated_at = now()
             WHERE id = ? AND version = ? AND state <> 'REVOKED'""")
        .params(state, id, expectedVersion).update();
    if (rows == 0) {
      throw ETags.versionConflict(before);
    }
    AffiliateLink after = find(id);
    audit.record(actorId, state.equals("ACTIVE") ? "ACTIVATE" : "DEACTIVATE", "AFFILIATE_LINK", id, before, after);
    changed(id);
    return after;
  }

  private void changed(long linkId) {
    long version = jdbc.sql("SELECT version FROM affiliate_link WHERE id = ?").param(linkId).query(Long.class).single();
    outbox.append("LINK_CHANGED", linkId, version, Map.of("aggregateId", linkId, "version", version));
  }

  static final String SELECT = """
      SELECT id, offer_id, campaign_id, url, seq, state, approved_by, starts_at, ends_at, version FROM affiliate_link""";

  public AffiliateLink find(long id) {
    return jdbc.sql(SELECT + " WHERE id = ?").param(id).query(AffiliateLink.class).optional()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy link."));
  }

  public List<AffiliateLink> listByOffer(long offerId) {
    return jdbc.sql(SELECT + " WHERE offer_id = ? ORDER BY campaign_id, seq").param(offerId)
        .query(AffiliateLink.class).list();
  }
}
