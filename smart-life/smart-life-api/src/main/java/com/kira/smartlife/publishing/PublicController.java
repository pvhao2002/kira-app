package com.kira.smartlife.publishing;

import com.kira.smartlife.catalog.BestOffer;
import com.kira.smartlife.catalog.EligibilityFilter;
import com.kira.smartlife.catalog.OfferEligibility;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.common.Jsonb;
import com.kira.smartlife.editorial.ArticleService;
import com.kira.smartlife.editorial.admin.CollectionAdminController;
import com.kira.smartlife.publishing.ArticlePageAssembler.CardRequest;
import com.kira.smartlife.publishing.dto.PublicDtos.ArticlePage;
import com.kira.smartlife.publishing.dto.PublicDtos.ArticleSummary;
import com.kira.smartlife.publishing.dto.PublicDtos.Author;
import com.kira.smartlife.publishing.dto.PublicDtos.Card;
import com.kira.smartlife.publishing.dto.PublicDtos.CategoryPage;
import com.kira.smartlife.publishing.dto.PublicDtos.CategoryRef;
import com.kira.smartlife.publishing.dto.PublicDtos.CollectionItem;
import com.kira.smartlife.publishing.dto.PublicDtos.CollectionPage;
import com.kira.smartlife.publishing.dto.PublicDtos.CollectionRef;
import com.kira.smartlife.publishing.dto.PublicDtos.Crumb;
import com.kira.smartlife.publishing.dto.PublicDtos.HomePage;
import com.kira.smartlife.publishing.dto.PublicDtos.ProductPage;
import com.kira.smartlife.publishing.dto.PublicDtos.Redirect;
import com.kira.smartlife.publishing.dto.PublicDtos.Seo;
import com.kira.smartlife.publishing.dto.PublicDtos.Variant;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public read API for the Next.js site (spec §9.1). Visibility is decided here from the source rows on every request
 * (never from a cache or the outbox), so an unpublished article disappears at commit. Spring Security's default
 * {@code Cache-Control: no-store} covers these responses; Next.js owns page caching.
 */
@RestController
@RequestMapping("/api/v1/public")
public class PublicController {

  private static final String PRODUCT_PREFIX = "/san-pham/";

  private final JdbcClient jdbc;
  private final Jsonb jsonb;
  private final ArticlePageAssembler assembler;
  private final OfferEligibility eligibility;
  private final IndexPolicy index;
  private final Clock clock;

  public PublicController(JdbcClient jdbc, Jsonb jsonb, ArticlePageAssembler assembler, OfferEligibility eligibility,
                          IndexPolicy index, Clock clock) {
    this.jdbc = jdbc;
    this.jsonb = jsonb;
    this.assembler = assembler;
    this.eligibility = eligibility;
    this.index = index;
    this.clock = clock;
  }

  @GetMapping("/home")
  HomePage home() {
    List<CategoryRef> categories = jdbc.sql("""
            SELECT slug, name FROM category WHERE enabled AND parent_id IS NULL ORDER BY sort_order, id""")
        .query((rs, row) -> new CategoryRef(rs.getString("slug"), rs.getString("name"))).list();
    List<ArticleSummary> latest = jdbc.sql(PublicQueries.SUMMARY
            + " WHERE a.state = 'PUBLISHED' ORDER BY a.published_at DESC, a.id DESC LIMIT 12")
        .query(PublicQueries::summary).list();
    List<CollectionRef> collections = jdbc.sql("""
            SELECT slug, title FROM collection WHERE state = 'PUBLIC' ORDER BY updated_at DESC, id DESC LIMIT 6""")
        .query((rs, row) -> new CollectionRef(rs.getString("slug"), rs.getString("title"))).list();
    return new HomePage(categories, latest, collections, List.of("sl:home"));
  }

  @GetMapping("/categories/{slug}")
  CategoryPage category(@PathVariable @Size(max = 120) String slug,
                        @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                        @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
    var c = jdbc.sql("SELECT id, slug, name, intro FROM category WHERE slug = ? AND enabled").param(slug).query()
        .listOfRows().stream().findFirst().orElseThrow(PublicController::notFound);
    long id = ((Number) c.get("id")).longValue();
    List<CategoryRef> children = jdbc.sql("""
            SELECT slug, name FROM category WHERE parent_id = ? AND enabled ORDER BY sort_order, id""")
        .param(id).query((rs, row) -> new CategoryRef(rs.getString("slug"), rs.getString("name"))).list();
    List<ArticleSummary> articles = jdbc.sql(PublicQueries.SUMMARY + """
             JOIN content_category cc ON cc.article_id = a.id AND cc.category_id = ?
            WHERE a.state = 'PUBLISHED' ORDER BY a.published_at DESC, a.id DESC LIMIT ? OFFSET ?""")
        .params(id, size, (long) page * size).query(PublicQueries::summary).list();
    return new CategoryPage(id, (String) c.get("slug"), (String) c.get("name"), (String) c.get("intro"),
        assembler.categoryCrumbs(id), children, articles, page, size, index.categoryIndexable(id),
        List.of("sl:category:" + id));
  }

  @GetMapping("/articles/{slug}")
  ResponseEntity<?> article(@PathVariable @Size(max = 120) String slug) {
    var a = jdbc.sql("SELECT id, state, published_revision_id FROM article WHERE slug = ?").param(slug).query()
        .listOfRows().stream().findFirst();
    if (a.isEmpty()) {
      return redirectOr404(ArticleService.PUBLIC_PREFIX + slug);
    }
    switch ((String) a.get().get("state")) {
      case "PUBLISHED" -> {
        ArticlePage page = assembler.article(((Number) a.get().get("id")).longValue(),
            ((Number) a.get().get("published_revision_id")).longValue());
        return ResponseEntity.ok(page);
      }
      case "ARCHIVED" -> throw new DomainException(HttpStatus.GONE, "GONE", "Bài viết đã được gỡ vĩnh viễn.");
      default -> throw notFound(); // DRAFT, UNPUBLISHED: may come back, so 404 (spec §10.3)
    }
  }

  @GetMapping("/products/{slug}")
  ProductPage product(@PathVariable @Size(max = 120) String slug,
                      @RequestParam(name = "variant", required = false) @Size(max = 60) String variantCode) {
    var p = jdbc.sql("""
            SELECT id, slug, name, brand, model_code, description, limitations,
                   (SELECT pc.category_id FROM product_category pc WHERE pc.product_id = product.id AND pc.is_primary)
                     AS category_id
              FROM product WHERE slug = ? AND visibility = 'PUBLIC'""")
        .param(slug).query().listOfRows().stream().findFirst().orElseThrow(PublicController::notFound);
    long id = ((Number) p.get("id")).longValue();
    List<Variant> variants = jdbc.sql("""
            SELECT id, code, label, spec_json::text AS spec FROM variant WHERE product_id = ? AND enabled
             ORDER BY is_default DESC, id""")
        .param(id).query((rs, row) -> new Variant(rs.getLong("id"), rs.getString("code"), rs.getString("label"),
            jsonb.read(rs.getString("spec")))).list();
    Long locked = variantCode == null ? null
        : variants.stream().filter(v -> v.code().equals(variantCode)).map(Variant::id).findFirst().orElse(null);
    Optional<BestOffer> bo = eligibility.best(id, new EligibilityFilter(locked, Map.of(), null, false, null, false,
        false, clock.instant(), assembler.defaultCampaign()));
    List<ArticleSummary> articles = jdbc.sql(PublicQueries.SUMMARY + """
            WHERE a.state = 'PUBLISHED'
              AND EXISTS (SELECT 1 FROM placement pl WHERE pl.revision_id = a.published_revision_id AND pl.product_id = ?)
            ORDER BY a.published_at DESC, a.id DESC LIMIT 10""")
        .param(id).query(PublicQueries::summary).list();
    String name = (String) p.get("name");
    String description = (String) p.get("description");
    List<Crumb> crumbs = new ArrayList<>(assembler.categoryCrumbs(
        p.get("category_id") == null ? null : ((Number) p.get("category_id")).longValue()));
    crumbs.add(new Crumb(name, PRODUCT_PREFIX + slug));
    Seo seo = new Seo(name, description == null ? name : description.substring(0, Math.min(160, description.length())),
        PRODUCT_PREFIX + slug, null);
    return new ProductPage(id, slug, name, (String) p.get("brand"), (String) p.get("model_code"), description,
        (String) p.get("limitations"), assembler.productImages(new Long[] {id}).get(id), variants,
        bo.map(BestOffer::variantId).orElse(locked), bo.map(BestOffer::priceVnd).orElse(null),
        bo.map(BestOffer::priceCheckedAt).orElse(null), bo.map(BestOffer::priceBand).orElse(null),
        bo.map(BestOffer::ctaMode).orElse(BestOffer.CtaMode.NONE), bo.map(BestOffer::affiliateUrl).orElse(null),
        bo.map(BestOffer::linkEndsAt).orElse(null), "product:" + id, articles, crumbs, seo, index.productIndexable(id));
  }

  @GetMapping("/collections/{slug}")
  ResponseEntity<?> collection(@PathVariable @Size(max = 120) String slug) {
    var found = jdbc.sql("SELECT id, slug, title, intro FROM collection WHERE slug = ? AND state = 'PUBLIC'")
        .param(slug).query().listOfRows().stream().findFirst();
    if (found.isEmpty()) {
      return redirectOr404(CollectionAdminController.PUBLIC_PREFIX + slug);
    }
    var c = found.get();
    long id = ((Number) c.get("id")).longValue();
    long campaign = assembler.defaultCampaign();
    record Row(int rank, String reason, long productId, Long variantId) {}
    List<Row> rows = jdbc.sql("""
            SELECT rank, reason, product_id, variant_id FROM collection_item WHERE collection_id = ? ORDER BY rank""")
        .param(id).query((rs, n) -> new Row(rs.getInt("rank"), rs.getString("reason"), rs.getLong("product_id"),
            rs.getObject("variant_id", Long.class))).list();
    List<Card> cards = assembler.cards(rows.stream().map(r -> new CardRequest(r.productId(), r.variantId(),
        r.reason(), "collection:" + id + ":" + r.rank(), campaign)).toList());
    List<CollectionItem> items = cards.stream().map(card -> new CollectionItem(
        Integer.parseInt(card.placementKey().substring(card.placementKey().lastIndexOf(':') + 1)), card.reason(),
        card)).toList();
    return ResponseEntity.ok(new CollectionPage(id, (String) c.get("slug"), (String) c.get("title"),
        (String) c.get("intro"), items, List.of("sl:collection:" + id)));
  }

  @GetMapping("/authors")
  List<Author> authors() {
    return jdbc.sql("SELECT slug, display_name, bio FROM author_profile ORDER BY display_name, id")
        .query((rs, row) -> new Author(rs.getString("slug"), rs.getString("display_name"), rs.getString("bio"))).list();
  }

  public record PageStatus(int status, String redirectPath) {}

  /**
   * What HTTP status a page should answer with, decided before it is served: the web's proxy asks this, since an ISR
   * page cannot set 410 itself, and an unreachable API here means 503 there. Same rules as the page endpoints.
   */
  @GetMapping("/status")
  PageStatus status(@RequestParam @Size(max = 200) @jakarta.validation.constraints.Pattern(
                        regexp = "^/$|^/(bai-viet|bo-suu-tap|chu-de|san-pham)/[a-z0-9-]{1,120}$") String path) {
    if (path.equals("/")) {
      return new PageStatus(200, null);
    }
    String slug = path.substring(path.indexOf('/', 1) + 1);
    String state = switch (path.substring(0, path.indexOf('/', 1) + 1)) {
      case ArticleService.PUBLIC_PREFIX -> one("SELECT state FROM article WHERE slug = ?", slug);
      case CollectionAdminController.PUBLIC_PREFIX ->
          one("SELECT CASE WHEN state = 'PUBLIC' THEN 'PUBLISHED' ELSE state END FROM collection WHERE slug = ?", slug);
      case PRODUCT_PREFIX -> one("SELECT 'PUBLISHED' FROM product WHERE slug = ? AND visibility = 'PUBLIC'", slug);
      default -> one("SELECT 'PUBLISHED' FROM category WHERE slug = ? AND enabled", slug);
    };
    if (state == null) {
      return jdbc.sql("SELECT new_path FROM slug_redirect WHERE old_path = ?").param(path).query(String.class)
          .optional().map(to -> new PageStatus(308, to)).orElse(new PageStatus(404, null));
    }
    return switch (state) {
      case "PUBLISHED" -> new PageStatus(200, null);
      case "ARCHIVED" -> new PageStatus(path.startsWith(ArticleService.PUBLIC_PREFIX) ? 410 : 404, null);
      default -> new PageStatus(404, null); // DRAFT, UNPUBLISHED, HIDDEN: may come back
    };
  }

  private String one(String sql, String slug) {
    return jdbc.sql(sql).param(slug).query(String.class).optional().orElse(null);
  }

  /** 308 to where an old public path now lives (spec §10.3), or 404. */
  private ResponseEntity<Redirect> redirectOr404(String oldPath) {
    String target = jdbc.sql("SELECT new_path FROM slug_redirect WHERE old_path = ?").param(oldPath)
        .query(String.class).optional().orElseThrow(PublicController::notFound);
    return ResponseEntity.status(HttpStatus.PERMANENT_REDIRECT).location(URI.create(target)).body(new Redirect(target));
  }

  private static DomainException notFound() {
    return new DomainException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Không tìm thấy trang.");
  }
}
