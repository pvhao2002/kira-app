package com.kira.smartlife.publishing;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kira.smartlife.catalog.BestOffer;
import com.kira.smartlife.catalog.EligibilityFilter;
import com.kira.smartlife.catalog.OfferEligibility;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.Jsonb;
import com.kira.smartlife.config.SlProperties;
import com.kira.smartlife.editorial.ArticleService;
import com.kira.smartlife.editorial.blocks.Block;
import com.kira.smartlife.editorial.blocks.BlockValidator;
import com.kira.smartlife.media.MediaService;
import com.kira.smartlife.publishing.dto.PublicDtos.ArticlePage;
import com.kira.smartlife.publishing.dto.PublicDtos.ArticleSummary;
import com.kira.smartlife.publishing.dto.PublicDtos.Author;
import com.kira.smartlife.publishing.dto.PublicDtos.Card;
import com.kira.smartlife.publishing.dto.PublicDtos.Crumb;
import com.kira.smartlife.publishing.dto.PublicDtos.Image;
import com.kira.smartlife.publishing.dto.PublicDtos.Seo;
import com.kira.smartlife.publishing.dto.PublicDtos.Source;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Builds public page DTOs. Product references resolve through the offer policy at read time, so a page keeps its
 * blocks while offers and links change underneath (spec §4.2.6). Rows are loaded in batches with {@code = ANY(:ids)}.
 */
@Component
public class ArticlePageAssembler {

  private static final Logger log = LoggerFactory.getLogger(ArticlePageAssembler.class);

  /** One CTA to resolve: which product (and variant, if pinned), why, and where it sits. */
  public record CardRequest(long productId, Long variantId, String reason, String placementKey, long campaignId) {}

  private record ProductRow(long id, String slug, String name, String limitations) {}

  private record MediaRow(long id, String objectKey, String sha, int width, int height, List<Integer> widths,
                          String alt) {}

  private final JdbcClient jdbc;
  private final Jsonb jsonb;
  private final ObjectMapper json;
  private final BlockValidator blocks;
  private final OfferEligibility eligibility;
  private final RelatedArticles related;
  private final SlProperties props;
  private final Clock clock;

  public ArticlePageAssembler(JdbcClient jdbc, Jsonb jsonb, ObjectMapper json, BlockValidator blocks,
                              OfferEligibility eligibility, RelatedArticles related, SlProperties props, Clock clock) {
    this.jdbc = jdbc;
    this.jsonb = jsonb;
    this.json = json;
    this.blocks = blocks;
    this.eligibility = eligibility;
    this.related = related;
    this.props = props;
    this.clock = clock;
  }

  /** The page for one revision of one article. Callers decide whether it may be shown. */
  public ArticlePage article(long articleId, long revisionId) {
    var row = jdbc.sql("""
            SELECT a.slug, a.published_at, a.first_published_at, r.title, r.summary, r.blocks_json::text AS blocks,
                   r.seo_json::text AS seo, au.slug AS author_slug, au.display_name, au.bio,
                   (SELECT cc.category_id FROM content_category cc WHERE cc.article_id = a.id AND cc.is_primary) AS category_id
              FROM article a JOIN article_revision r ON r.article_id = a.id AND r.id = ?
              JOIN author_profile au ON au.id = a.author_id
             WHERE a.id = ?""")
        .params(revisionId, articleId).query().listOfRows().stream().findFirst()
        .orElseThrow(() -> new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy bài viết."));
    String slug = (String) row.get("slug");
    String title = (String) row.get("title");
    String summary = (String) row.get("summary");
    Long categoryId = row.get("category_id") == null ? null : ((Number) row.get("category_id")).longValue();
    JsonNode seoJson = jsonb.read((String) row.get("seo"));

    List<Crumb> breadcrumb = new ArrayList<>(categoryCrumbs(categoryId));
    breadcrumb.add(new Crumb(title, ArticleService.PUBLIC_PREFIX + slug));
    Image ogImage = seoJson.hasNonNull("ogImageMediaId") ? images(List.of(seoJson.get("ogImageMediaId").asLong()))
        .get(seoJson.get("ogImageMediaId").asLong()) : null;
    Seo seo = new Seo(text(seoJson, "title", title), text(seoJson, "description", summary),
        ArticleService.PUBLIC_PREFIX + slug, ogImage);

    List<ArticleSummary> rel = List.of();
    if (categoryId != null) {
      try {
        rel = related.forArticle(articleId, categoryId);
      } catch (RuntimeException e) {
        log.warn("Related articles unavailable for article {}: {}", articleId, e.getClass().getSimpleName());
      }
    }
    Instant publishedAt = instant(row.get("first_published_at"));
    return new ArticlePage(articleId, slug, revisionId, title, summary,
        new Author((String) row.get("author_slug"), (String) row.get("display_name"), (String) row.get("bio")),
        publishedAt, instant(row.get("published_at")), seo, breadcrumb,
        resolveBlocks(articleId, revisionId, jsonb.read((String) row.get("blocks"))), rel,
        List.of("sl:article:" + articleId));
  }

  private List<JsonNode> resolveBlocks(long articleId, long revisionId, JsonNode raw) {
    List<Block> parsed;
    try {
      parsed = blocks.parse(raw);
    } catch (DomainException e) {
      // A referenced product or image went away after publish: render what still validates, never fail the page.
      parsed = new ArrayList<>();
      for (JsonNode one : raw) {
        try {
          parsed.addAll(blocks.parse(json.createArrayNode().add(one)));
        } catch (DomainException skip) {
          log.warn("Dropping invalid block in article {} revision {}", articleId, revisionId);
        }
      }
    }
    Map<String, Long> campaigns = new HashMap<>();
    jdbc.sql("SELECT block_id, campaign_id FROM placement WHERE revision_id = ? AND position = 0").param(revisionId)
        .query(rs -> { campaigns.put(rs.getString("block_id"), rs.getLong("campaign_id")); });
    long defaultCampaign = defaultCampaign();

    List<CardRequest> requests = new ArrayList<>();
    List<Long> mediaIds = new ArrayList<>();
    for (Block b : parsed) {
      if (b instanceof Block.ProductRef r) {
        requests.add(new CardRequest(r.productId(), r.variantId(), r.note(),
            "article:" + revisionId + ":" + r.blockId() + ":0", campaigns.getOrDefault(r.blockId(), defaultCampaign)));
      } else if (b instanceof Block.Image img) {
        mediaIds.add(img.mediaId());
      }
    }
    Map<String, Card> cards = new HashMap<>();
    for (Card c : cards(requests)) {
      cards.put(c.placementKey(), c);
    }
    Map<Long, Image> images = images(mediaIds);

    List<JsonNode> out = new ArrayList<>();
    for (Block b : parsed) {
      switch (b) {
        case Block.ProductRef r -> {
          Card card = cards.get("article:" + revisionId + ":" + r.blockId() + ":0");
          if (card != null) {
            out.add(typed("product", r.blockId()).set("card", json.valueToTree(card)));
          }
        }
        case Block.Image img -> {
          Image image = images.get(img.mediaId());
          if (image != null) {
            ObjectNode n = typed("image", img.blockId());
            n.set("image", json.valueToTree(new Image(img.alt(), image.width(), image.height(), image.sources())));
            n.put("caption", img.caption());
            out.add(n);
          }
        }
        case Block.CollectionRef c -> jdbc.sql("SELECT slug, title FROM collection WHERE id = ? AND state = 'PUBLIC'")
            .param(c.collectionId()).query().listOfRows().stream().findFirst().ifPresent(col -> {
              ObjectNode n = typed("collection", c.blockId());
              n.put("slug", (String) col.get("slug"));
              n.put("title", (String) col.get("title"));
              n.put("note", c.note());
              out.add(n);
            });
        default -> out.add(json.valueToTree(b));
      }
    }
    return out;
  }

  /** Cards in request order; a product that is no longer public is left out. */
  public List<Card> cards(List<CardRequest> requests) {
    if (requests.isEmpty()) {
      return List.of();
    }
    Long[] ids = requests.stream().map(CardRequest::productId).distinct().toArray(Long[]::new);
    Map<Long, ProductRow> products = new HashMap<>();
    jdbc.sql("SELECT id, slug, name, limitations FROM product WHERE id = ANY(:ids) AND visibility = 'PUBLIC'")
        .param("ids", ids).query(rs -> {
          products.put(rs.getLong("id"), new ProductRow(rs.getLong("id"), rs.getString("slug"), rs.getString("name"),
              rs.getString("limitations")));
        });
    Map<Long, Image> images = productImages(ids);
    Instant now = clock.instant();

    record Resolved(CardRequest r, ProductRow p, Optional<BestOffer> bo) {}
    List<Resolved> resolved = new ArrayList<>();
    for (CardRequest r : requests) {
      ProductRow p = products.get(r.productId());
      if (p != null) {
        // ponytail: one offer query per card (articles hold a handful); batch through OfferEligibility.lateral with
        // a VALUES list of (product, variant) if a page ever carries dozens.
        resolved.add(new Resolved(r, p, eligibility.best(r.productId(), new EligibilityFilter(r.variantId(),
            Map.of(), null, false, null, false, false, now, r.campaignId()))));
      }
    }
    Long[] variantIds = resolved.stream().flatMap(x -> x.bo().stream()).map(BestOffer::variantId).distinct()
        .toArray(Long[]::new);
    Map<Long, String> labels = new HashMap<>();
    if (variantIds.length > 0) {
      jdbc.sql("SELECT id, label FROM variant WHERE id = ANY(:ids) AND label IS NOT NULL").param("ids", variantIds)
          .query(rs -> { labels.put(rs.getLong("id"), rs.getString("label")); });
    }
    return resolved.stream().map(x -> new Card(x.p().id(), x.p().slug(), x.p().name(),
        x.bo().map(b -> labels.get(b.variantId())).orElse(null), images.get(x.p().id()), x.r().reason(),
        x.p().limitations(), x.bo().map(BestOffer::ctaMode).orElse(BestOffer.CtaMode.NONE),
        x.bo().map(BestOffer::affiliateUrl).orElse(null), x.bo().map(BestOffer::linkEndsAt).orElse(null),
        x.r().placementKey())).toList();
  }

  /** Home → each ancestor of the category → the category, as public hub paths. */
  public List<Crumb> categoryCrumbs(Long categoryId) {
    List<Crumb> crumbs = new ArrayList<>();
    crumbs.add(new Crumb("Trang chủ", "/"));
    if (categoryId != null) {
      jdbc.sql("""
              WITH RECURSIVE up(id, parent_id, slug, name, depth) AS (
                SELECT id, parent_id, slug, name, 0 FROM category WHERE id = ? AND enabled
                UNION ALL
                SELECT c.id, c.parent_id, c.slug, c.name, up.depth + 1 FROM category c JOIN up ON c.id = up.parent_id
                 WHERE up.depth < 5 AND c.enabled)
              SELECT slug, name FROM up ORDER BY depth DESC""")
          .param(categoryId).query(rs -> { crumbs.add(new Crumb(rs.getString("name"), "/chu-de/" + rs.getString("slug"))); });
    }
    return crumbs;
  }

  /** READY images whose rights have not expired, by media id. Revoked or expired ones are simply absent. */
  public Map<Long, Image> images(List<Long> mediaIds) {
    return loadImages("""
        SELECT m.id AS key_id, m.id, m.object_key, m.sha256, m.width, m.height, m.widths, m.alt FROM media_asset m
         WHERE m.id = ANY(:ids)""", mediaIds.stream().distinct().toArray(Long[]::new));
  }

  public Map<Long, Image> productImages(Long[] productIds) {
    return loadImages("""
        SELECT DISTINCT ON (mu.target_id) mu.target_id AS key_id, m.id, m.object_key, m.sha256, m.width, m.height,
               m.widths, coalesce(mu.alt, m.alt) AS alt
          FROM media_usage mu JOIN media_asset m ON m.id = mu.media_id
         WHERE mu.target_type = 'PRODUCT' AND mu.target_id = ANY(:ids)""", productIds);
  }

  private Map<Long, Image> loadImages(String select, Long[] ids) {
    Map<Long, Image> out = new HashMap<>();
    if (ids.length == 0) {
      return out;
    }
    String origin = props.mediaOrigin().replaceAll("/+$", "");
    String sql = select + " AND m.status = 'READY' AND (m.rights_expire_at IS NULL OR m.rights_expire_at > :now)"
        + (select.contains("DISTINCT ON") ? " ORDER BY mu.target_id, m.id" : "");
    jdbc.sql(sql).param("ids", ids).param("now", Timestamp.from(clock.instant())).query(rs -> {
      List<Source> sources = new ArrayList<>();
      for (Object w : (Object[]) rs.getArray("widths").getArray()) {
        int width = ((Number) w).intValue();
        sources.add(new Source(width,
            origin + "/" + MediaService.renditionKey(rs.getString("object_key"), rs.getString("sha256"), width)));
      }
      if (!sources.isEmpty()) {
        out.put(rs.getLong("key_id"), new Image(rs.getString("alt"), rs.getInt("width"), rs.getInt("height"), sources));
      }
    });
    return out;
  }

  public long defaultCampaign() {
    return jdbc.sql("SELECT id FROM campaign WHERE code = 'DEFAULT'").query(Long.class).single();
  }

  private ObjectNode typed(String type, String blockId) {
    ObjectNode n = json.createObjectNode();
    n.put("type", type);
    n.put("blockId", blockId);
    return n;
  }

  private static String text(JsonNode node, String field, String fallback) {
    return node != null && node.hasNonNull(field) && !node.get(field).asText().isBlank() ? node.get(field).asText()
        : fallback;
  }

  static Instant instant(Object ts) {
    return ts == null ? null : ((Timestamp) ts).toInstant();
  }
}
