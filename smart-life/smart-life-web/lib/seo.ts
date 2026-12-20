import type {ArticlePage, Crumb, ProductPage} from './api';
import {site} from './site';

/** Absolute canonical on the trusted origin, without utm_* (spec §10.3). */
export function canonical(path: string): string {
  const url = new URL(path, site.origin);
  for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
  return url.toString();
}

/** JSON for a <script type="application/ld+json">: `<` escaped so content can never close the tag (spec §13.4). */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function organizationJsonLd() {
  return {'@context': 'https://schema.org', '@type': 'Organization', name: site.name, url: site.origin,
    email: site.contactEmail};
}

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({'@type': 'ListItem', position: i + 1, name: c.name, item: canonical(c.path)}))
  };
}

export function articleJsonLd(a: ArticlePage) {
  return {
    '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.summary ?? undefined,
    datePublished: a.publishedAt, dateModified: a.updatedAt, mainEntityOfPage: canonical(a.seo.canonicalPath),
    author: a.author ? {'@type': 'Person', name: a.author.displayName, url: canonical(`/bien-tap#${a.author.slug}`)} : undefined,
    publisher: {'@type': 'Organization', name: site.name, url: site.origin},
    image: a.seo.ogImage?.sources.at(-1)?.url
  };
}

/** The API sends priceVnd only while the check is fresh (sl.price-max-age); the web keeps no second clock. */
export function isFreshPrice(p: Pick<ProductPage, 'priceVnd' | 'priceCheckedAt'>): boolean {
  return p.priceVnd != null && p.priceCheckedAt != null;
}

/**
 * Product + Offer only with a fresh checked price; a band is an editorial estimate and never becomes an Offer price
 * (spec §10.3). We introduce, not sell: no seller claim, no rating.
 */
export function productJsonLd(p: ProductPage) {
  if (!isFreshPrice(p)) return null;
  return {
    '@context': 'https://schema.org', '@type': 'Product', name: p.name, brand: p.brand ? {'@type': 'Brand', name: p.brand} : undefined,
    mpn: p.modelCode ?? undefined, description: p.description ?? undefined, image: p.image?.sources.at(-1)?.url,
    offers: {'@type': 'Offer', price: String(p.priceVnd), priceCurrency: 'VND', url: canonical(p.seo.canonicalPath)}
  };
}
