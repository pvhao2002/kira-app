package com.kira.smartlife.discovery.search;

import com.kira.smartlife.catalog.BestOffer;
import com.kira.smartlife.catalog.EligibilityFilter;
import com.kira.smartlife.common.DomainException;
import com.kira.smartlife.discovery.ParsedQuery;
import com.kira.smartlife.discovery.QueryParser;
import com.kira.smartlife.discovery.VnNormalizer;
import com.kira.smartlife.discovery.search.LexicalRetriever.DocHit;
import com.kira.smartlife.discovery.search.LexicalRetriever.ProductHit;
import com.kira.smartlife.discovery.search.LexicalRetriever.Terms;
import com.kira.smartlife.discovery.search.SearchDtos.ArticleItem;
import com.kira.smartlife.discovery.search.SearchDtos.CollectionItem;
import com.kira.smartlife.discovery.search.SearchDtos.FiltersApplied;
import com.kira.smartlife.discovery.search.SearchDtos.Group;
import com.kira.smartlife.discovery.search.SearchDtos.ProductItem;
import com.kira.smartlife.discovery.search.SearchDtos.Reason;
import com.kira.smartlife.discovery.search.SearchDtos.SearchResponse;
import com.kira.smartlife.discovery.search.SearchDtos.Suggestion;
import com.kira.smartlife.publishing.ArticlePageAssembler;
import com.kira.smartlife.publishing.dto.PublicDtos.Image;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Parse → merge facets → retrieve per group → page (spec §8.3). Products and guides are separate groups: price and
 * stock bind only products, so an article mentioning "500k" never enters a price-filtered list (§8.1).
 * Task 4.6 adds the semantic list next to {@link LexicalRetriever} and fuses both with RRF in {@link #rank}.
 */
@Service
public class SearchService {

  public static final List<String> TYPES = List.of("PRODUCT", "ARTICLE", "COLLECTION");

  /** Request-side facets; null means "not given". */
  public record Request(String q, String type, String category, BigDecimal minPrice, Boolean minExclusive,
                        BigDecimal maxPrice, Boolean maxExclusive, Boolean inStock, String sort, String cursor,
                        int size) {}

  private final LexicalRetriever lexical;
  private final CursorCodec cursors;
  private final ArticlePageAssembler assembler;
  private final JdbcClient jdbc;
  private final Clock clock;

  public SearchService(LexicalRetriever lexical, CursorCodec cursors, ArticlePageAssembler assembler,
                       JdbcClient jdbc, Clock clock) {
    this.lexical = lexical;
    this.cursors = cursors;
    this.assembler = assembler;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  public SearchResponse search(Request r) {
    ParsedQuery pq = QueryParser.parse(r.q());
    FiltersApplied fa = merge(pq, r);
    Long categoryId = r.category() == null ? null
        : jdbc.sql("SELECT id FROM category WHERE slug = ? AND enabled").param(r.category()).query(Long.class)
            .optional().orElse(-1L); // unknown category: matches nothing, not everything

    List<String> alts = new ArrayList<>(pq.lexicalTokens());
    alts.addAll(expansions(pq.lexicalTokens()));
    String typed = String.join(" ", pq.lexicalTokens());
    boolean accented = pq.lexicalTokens().stream().anyMatch(VnNormalizer::hasDiacritics);
    boolean hasText = !alts.isEmpty() || !pq.modelCodes().isEmpty();
    boolean filtered = fa.minPrice() != null || fa.maxPrice() != null || fa.inStock() || !fa.variantAttrs().isEmpty()
        || categoryId != null;
    Terms terms = new Terms(List.copyOf(alts), pq.modelCodes(), accented ? typed : VnNormalizer.fold(typed), accented,
        false, !hasText && filtered);

    String queryHash = sha(VnNormalizer.normalize(pq.rawTrimmed()));
    List<Group> groups = new ArrayList<>();
    for (String type : r.type() == null ? TYPES : List.of(r.type())) {
      String filterHash = sha(type + "|" + fa.category() + "|" + fa.minPrice() + "|" + fa.minExclusive() + "|"
          + fa.maxPrice() + "|" + fa.maxExclusive() + "|" + fa.inStock() + "|" + new TreeMap<>(fa.variantAttrs()));
      String sort = type.equals("PRODUCT") ? r.sort() : "relevance";
      int offset = r.cursor() == null ? 0 : cursors.decode(r.cursor(), queryHash, filterHash, sort).offset();
      List<?> ranked = switch (type) {
        case "PRODUCT" -> withTrigram(terms, hasText, t -> lexical.products(t, filter(fa), categoryId, sort));
        case "ARTICLE" -> withTrigram(terms, hasText, t -> lexical.articles(t, categoryId));
        default -> withTrigram(terms, hasText, lexical::collections);
      };
      groups.add(page(type, ranked, offset, r.size(), fa, queryHash, filterHash, sort));
    }
    return new SearchResponse(fa, groups, false);
  }

  /** Trigram only when exact + FTS found fewer than three: a typo shortcut, never a topic change (§8.1). */
  private static <T> List<T> withTrigram(Terms t, boolean hasText, Function<Terms, List<T>> run) {
    if (!hasText) return t.browse() ? run.apply(t) : List.of();
    List<T> hits = run.apply(t);
    if (hits.size() >= 3 || t.typo().isBlank()) return hits;
    return run.apply(new Terms(t.alts(), t.codes(), t.typo(), t.accented(), true, false));
  }

  private Group page(String type, List<?> ranked, int offset, int size, FiltersApplied fa, String queryHash,
                     String filterHash, String sort) {
    int total = Math.min(ranked.size(), LexicalRetriever.CAP);
    List<?> slice = ranked.subList(Math.min(offset, total), Math.min(offset + size, total));
    boolean more = offset + size < total;
    String next = more ? cursors.encode(queryHash, filterHash, sort, offset + size, clock.instant()) : null;
    boolean truncated = ranked.size() > LexicalRetriever.CAP && !more;
    List<?> items = switch (type) {
      case "PRODUCT" -> products(slice.stream().map(ProductHit.class::cast).toList(), fa);
      case "ARTICLE" -> slice.stream().map(DocHit.class::cast)
          .map(d -> new ArticleItem(d.id(), d.slug(), d.title(), d.summary(), d.publishedAt())).toList();
      default -> slice.stream().map(DocHit.class::cast)
          .map(d -> new CollectionItem(d.id(), d.slug(), d.title(), d.summary())).toList();
    };
    return new Group(type, items, next, truncated);
  }

  private List<ProductItem> products(List<ProductHit> hits, FiltersApplied fa) {
    Map<Long, Image> images = assembler.productImages(hits.stream().map(h -> h.offer().productId())
        .toArray(Long[]::new));
    return hits.stream().map(h -> {
      BestOffer o = h.offer();
      List<Reason> reasons = new ArrayList<>();
      if (h.tier() == 0) reasons.add(Reason.EXACT_MODEL);
      if (h.titleMatch()) reasons.add(Reason.TITLE_MATCH);
      if (o.matchedBy() == BestOffer.MatchedBy.PRICE) reasons.add(Reason.WITHIN_BUDGET);
      if (o.matchedBy() == BestOffer.MatchedBy.BAND) reasons.add(Reason.WITHIN_BUDGET_BAND);
      if (fa.inStock()) reasons.add(Reason.IN_STOCK);
      return new ProductItem(o.productId(), h.slug(), h.name(), images.get(o.productId()), o.variantId(), h.variantCode(),
          o.offerId(),
          o.priceVnd(), o.priceCheckedAt(), o.priceBand(), List.copyOf(reasons));
    }).toList();
  }

  /**
   * A facet chosen by hand wins over the same bound read from the text (§8.3 A), with a note saying so. min > max,
   * or an empty open range, is 422: a bound is never dropped to find more.
   */
  private static FiltersApplied merge(ParsedQuery pq, Request r) {
    List<String> notes = new ArrayList<>(pq.notes());
    BigDecimal min = pq.minPrice();
    boolean minEx = pq.minExclusive();
    BigDecimal max = pq.maxPrice();
    boolean maxEx = pq.maxExclusive();
    if (r.minPrice() != null) {
      if (min != null) notes.add("MIN_PRICE_FROM_FILTER");
      min = r.minPrice();
      minEx = Boolean.TRUE.equals(r.minExclusive());
    }
    if (r.maxPrice() != null) {
      if (max != null) notes.add("MAX_PRICE_FROM_FILTER");
      max = r.maxPrice();
      maxEx = Boolean.TRUE.equals(r.maxExclusive());
    }
    if (min != null && max != null) {
      int c = min.compareTo(max);
      if (c > 0 || (c == 0 && (minEx || maxEx))) {
        throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PRICE_RANGE",
            "Khoảng giá không hợp lệ: giá thấp nhất lớn hơn giá cao nhất.");
      }
    }
    boolean inStock = pq.inStock() || Boolean.TRUE.equals(r.inStock());
    String query = String.join(" ", pq.lexicalTokens().isEmpty() ? List.of() : List.of(pq.semanticText()));
    return new FiltersApplied(query, r.type(), r.category(), min, minEx, max, maxEx, pq.softPrice(), inStock,
        pq.variantAttrs(), pq.modelCodes(), pq.intents(), List.copyOf(notes));
  }

  private EligibilityFilter filter(FiltersApplied fa) {
    return new EligibilityFilter(null, fa.variantAttrs(), fa.minPrice(), fa.minExclusive(), fa.maxPrice(),
        fa.maxExclusive(), fa.inStock(), clock.instant(), assembler.defaultCampaign());
  }

  /**
   * One step of ACTIVE synonyms: a rule applies when its term occurs in the query as consecutive tokens, by the same
   * accent rule as the FTS (a typed accent must match; an unaccented token matches the folded word).
   */
  private List<String> expansions(List<String> tokens) {
    if (tokens.isEmpty()) return List.of();
    Set<String> out = new LinkedHashSet<>();
    // ponytail: reads the ACTIVE rules on every search (dozens of rows); cache them, evicted on SYNONYM_CHANGED, if
    // search p95 shows it.
    jdbc.sql("SELECT term_norm, expansions FROM synonym_rule WHERE state = 'ACTIVE'").query(rs -> {
      String[] words = rs.getString(1).split(" ");
      for (int i = 0; i + words.length <= tokens.size(); i++) {
        boolean all = true;
        for (int k = 0; k < words.length && all; k++) {
          String t = tokens.get(i + k);
          all = t.equals(words[k]) || (!VnNormalizer.hasDiacritics(t) && t.equals(VnNormalizer.fold(words[k])));
        }
        if (all) {
          out.addAll(List.of((String[]) rs.getArray(2).getArray()));
          return;
        }
      }
    });
    return List.copyOf(out);
  }

  /**
   * Prefix suggestions over public titles, codes and brands, plus approved synonym terms (§9.1). Never reads query
   * logs or calls a model.
   */
  public List<Suggestion> suggest(String q, int limit) {
    String norm = VnNormalizer.normalize(q);
    // Accent rule as in search: a typed accent matches the accented title only ("bạn g" never suggests "Bàn gấp").
    boolean accented = VnNormalizer.hasDiacritics(norm);
    String fold = accented ? norm : VnNormalizer.fold(norm);
    if (fold.length() < 2) {
      throw new DomainException(HttpStatus.UNPROCESSABLE_ENTITY, "QUERY_TOO_SHORT", "Gõ ít nhất 2 ký tự.");
    }
    String esc = fold.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    String title = accented ? "d.title_norm" : "d.title_fold";
    String match = "(%1$s LIKE :p OR %1$s LIKE :wp OR d.model_norm LIKE :p OR d.model_norm LIKE :wp)".formatted(title);
    List<Suggestion> out = new ArrayList<>(jdbc.sql("""
            SELECT kind, text, path FROM (
              SELECT 'PRODUCT' AS kind, p.name AS text, '/san-pham/' || p.slug AS path, p.id AS id
                FROM search_document d JOIN product p ON p.id = d.entity_id AND p.visibility = 'PUBLIC'
               WHERE d.is_public AND d.entity_type = 'PRODUCT' AND %1$s
              UNION ALL
              SELECT 'ARTICLE', r.title, '/bai-viet/' || a.slug, a.id
                FROM search_document d JOIN article a ON a.id = d.entity_id AND a.state = 'PUBLISHED'
                JOIN article_revision r ON r.id = a.published_revision_id
               WHERE d.is_public AND d.entity_type = 'ARTICLE' AND %1$s
              UNION ALL
              SELECT 'COLLECTION', c.title, '/bo-suu-tap/' || c.slug, c.id
                FROM search_document d JOIN collection c ON c.id = d.entity_id AND c.state = 'PUBLIC'
               WHERE d.is_public AND d.entity_type = 'COLLECTION' AND %1$s
            ) s ORDER BY length(text), text, id LIMIT :limit""".formatted(match))
        .param("p", esc + "%").param("wp", "% " + esc + "%").param("limit", limit)
        .query((rs, n) -> new Suggestion(rs.getString(1), rs.getString(2), rs.getString(3))).list());
    jdbc.sql("SELECT term_norm FROM synonym_rule WHERE state = 'ACTIVE' ORDER BY length(term_norm), id")
        .query(String.class).list().stream()
        .filter(t -> {
          String c = accented ? t : VnNormalizer.fold(t);
          return c.startsWith(fold) || c.contains(" " + fold);
        })
        .limit(Math.max(0, limit - out.size()))
        .forEach(t -> out.add(new Suggestion("QUERY", t, null)));
    return out;
  }

  private static String sha(String s) {
    try {
      byte[] h = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(h, 0, 12);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
