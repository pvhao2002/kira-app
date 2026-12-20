package com.kira.smartlife.discovery.search;

import com.kira.smartlife.catalog.BestOffer;
import com.kira.smartlife.discovery.ParsedQuery;
import com.kira.smartlife.publishing.dto.PublicDtos.Image;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Public search contract (spec §9.1, §9.2). Article and collection items carry no price fields at all. */
public final class SearchDtos {

  private SearchDtos() {}

  public enum Reason { EXACT_MODEL, TITLE_MATCH, WITHIN_BUDGET, WITHIN_BUDGET_BAND, IN_STOCK, SEMANTIC_MATCH }

  /** What was applied after merging the text with the request's facets, so the UI can show and remove each. */
  public record FiltersApplied(String query, String type, String category, BigDecimal minPrice, boolean minExclusive,
                               BigDecimal maxPrice, boolean maxExclusive, BigDecimal softPrice, boolean inStock,
                               Map<String, String> variantAttrs, List<String> modelCodes,
                               Set<ParsedQuery.Intent> intents, List<String> notes) {}

  public record ProductItem(long id, String slug, String name, Image image, long matchedVariantId,
                            String matchedVariantCode,
                            Long matchedOfferId, BigDecimal priceVnd, Instant priceCheckedAt,
                            BestOffer.PriceBand priceBand, List<Reason> reasonCodes) {}

  public record ArticleItem(long id, String slug, String title, String summary, Instant publishedAt) {}

  public record CollectionItem(long id, String slug, String title, String intro) {}

  public record Group(String type, List<?> items, String nextCursor, boolean truncated) {}

  public record SearchResponse(FiltersApplied filtersApplied, List<Group> groups, boolean degraded) {}

  /** kind: PRODUCT, ARTICLE, COLLECTION (path set) or QUERY (an approved synonym term to search for). */
  public record Suggestion(String kind, String text, String path) {}
}
