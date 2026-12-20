package com.kira.smartlife.publishing.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.kira.smartlife.catalog.BestOffer;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * The public read contract (spec §9.1): an allowlist. Nothing internal (notes, commission, emails, reviewer, versions,
 * embeddings) has a field here, so it cannot leak. Cards in articles and collections carry no price at all.
 */
public final class PublicDtos {

  private PublicDtos() {}

  public record Author(String slug, String displayName, String bio) {}

  public record Crumb(String name, String path) {}

  public record Seo(String title, String description, String canonicalPath, Image ogImage) {}

  public record Source(int width, String url) {}

  public record Image(String alt, Integer width, Integer height, List<Source> sources) {}

  /** A product CTA inside an article or collection. Deliberately priceless. */
  public record Card(long productId, String slug, String name, String variantLabel, Image image, String reason,
                     String limitation, BestOffer.CtaMode ctaMode, String affiliateUrl, Instant linkEndsAt,
                     String placementKey) {}

  public record ArticleSummary(String slug, String title, String summary, Instant publishedAt) {}

  public record ArticlePage(long id, String slug, long revisionId, String title, String summary, Author author,
                            Instant publishedAt, Instant updatedAt, Seo seo, List<Crumb> breadcrumb,
                            List<JsonNode> blocks, List<ArticleSummary> related, List<String> cacheTags) {}

  public record Variant(long id, String code, String label, JsonNode spec) {}

  public record ProductPage(long id, String slug, String name, String brand, String modelCode, String description,
                            String limitations, Image image, List<Variant> variants, Long selectedVariantId,
                            BigDecimal priceVnd, Instant priceCheckedAt, BestOffer.PriceBand priceBand,
                            BestOffer.CtaMode ctaMode, String affiliateUrl, Instant linkEndsAt, String placementKey,
                            List<ArticleSummary> articles, List<Crumb> breadcrumb, Seo seo, boolean indexable) {}

  public record CategoryRef(String slug, String name) {}

  public record CategoryPage(long id, String slug, String name, String intro, List<Crumb> breadcrumb,
                             List<CategoryRef> children, List<ArticleSummary> articles, int page, int size,
                             boolean indexable, List<String> cacheTags) {}

  public record CollectionItem(int rank, String reason, Card card) {}

  public record CollectionPage(long id, String slug, String title, String intro, List<CollectionItem> items,
                               List<String> cacheTags) {}

  public record CollectionRef(String slug, String title) {}

  public record HomePage(List<CategoryRef> categories, List<ArticleSummary> latest, List<CollectionRef> collections,
                         List<String> cacheTags) {}

  public record Redirect(String redirectPath) {}
}
