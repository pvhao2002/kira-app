import {notFound, permanentRedirect} from 'next/navigation';
import {cache} from 'react';

/** Mirrors smart-life-api PublicDtos (spec §9.1). Cards carry no price; only ProductPage does. */
export type CtaMode = 'BUY' | 'VIEW_PRICE' | 'NONE';
export type Crumb = {name: string; path: string};
export type Source = {width: number; url: string};
export type Image = {alt: string; width: number | null; height: number | null; sources: Source[]};
export type Seo = {title: string; description: string; canonicalPath: string; ogImage: Image | null};
export type Author = {slug: string; displayName: string; bio: string | null};
export type ArticleSummary = {slug: string; title: string; summary: string | null; publishedAt: string};
export type Card = {
  productId: number; slug: string; name: string; variantLabel: string | null; image: Image | null;
  reason: string | null; limitation: string | null; ctaMode: CtaMode; affiliateUrl: string | null;
  linkEndsAt: string | null; placementKey: string;
};
export type PriceBand = {minVnd: number; maxVnd: number; verifiedAt: string | null};
export type Variant = {id: number; code: string; label: string | null; spec: Record<string, unknown> | null};
export type Block = {type: string; blockId: string} & Record<string, unknown>;
export type ArticlePage = {
  id: number; slug: string; revisionId: number; title: string; summary: string | null; author: Author | null;
  publishedAt: string; updatedAt: string; seo: Seo; breadcrumb: Crumb[]; blocks: Block[]; related: ArticleSummary[];
  cacheTags: string[];
};
export type ProductPage = {
  id: number; slug: string; name: string; brand: string | null; modelCode: string | null; description: string | null;
  limitations: string | null; image: Image | null; variants: Variant[]; selectedVariantId: number | null;
  priceVnd: number | null; priceCheckedAt: string | null; priceBand: PriceBand | null; ctaMode: CtaMode;
  affiliateUrl: string | null; linkEndsAt: string | null; placementKey: string; articles: ArticleSummary[];
  breadcrumb: Crumb[]; seo: Seo; indexable: boolean;
};
export type CategoryRef = {slug: string; name: string};
export type CategoryPage = {
  id: number; slug: string; name: string; intro: string | null; breadcrumb: Crumb[]; children: CategoryRef[];
  articles: ArticleSummary[]; page: number; size: number; indexable: boolean; cacheTags: string[];
};
export type CollectionItem = {rank: number; reason: string | null; card: Card};
export type CollectionPage = {id: number; slug: string; title: string; intro: string | null; items: CollectionItem[]; cacheTags: string[]};
export type CollectionRef = {slug: string; title: string};
export type HomePage = {categories: CategoryRef[]; latest: ArticleSummary[]; collections: CollectionRef[]; cacheTags: string[]};

export const API_ORIGIN = (process.env.SL_API_INTERNAL_URL ?? 'http://localhost:8092').replace(/\/+$/, '');
const TIMEOUT_MS = 5000;

/** Seconds per page type (spec §10.1); the product page never caches. */
export const TTL = {home: 600, category: 1800, article: 86400, collection: 3600} as const;

export class ApiUnavailable extends Error {
  constructor(readonly status: number) {
    super(`public API answered ${status}`);
  }
}

type Cache = {revalidate: number; tags: string[]} | 'no-store';

/** GET a public DTO. 404/410 become notFound() (proxy.ts already answered 410), 308 a permanent redirect. */
export async function getPublic<T>(path: string, cache: Cache): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_ORIGIN}/api/v1/public${path}`, {
      ...(cache === 'no-store' ? {cache: 'no-store' as const} : {next: cache}),
      headers: {accept: 'application/json'},
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch {
    throw new ApiUnavailable(0); // timeout or refused: never a 404 (spec §10.3)
  }
  if (res.status === 308) permanentRedirect(((await res.json()) as {redirectPath: string}).redirectPath);
  if (res.status === 404 || res.status === 410) notFound();
  if (!res.ok) throw new ApiUnavailable(res.status);
  return (await res.json()) as T;
}

/** cache(): generateMetadata and the page share one read per request (a fetch with `signal` is not deduped). */
export const api = {
  home: cache(() => getPublic<HomePage>('/home', {revalidate: TTL.home, tags: ['sl:home']})),
  category: cache((slug: string, page: number) =>
    getPublic<CategoryPage>(`/categories/${encodeURIComponent(slug)}?page=${page}&size=20`,
      {revalidate: TTL.category, tags: [`sl:category-slug:${slug}`]})),
  article: cache((slug: string) =>
    getPublic<ArticlePage>(`/articles/${encodeURIComponent(slug)}`,
      {revalidate: TTL.article, tags: [`sl:article-slug:${slug}`]})),
  collection: cache((slug: string) =>
    getPublic<CollectionPage>(`/collections/${encodeURIComponent(slug)}`,
      {revalidate: TTL.collection, tags: [`sl:collection-slug:${slug}`]})),
  product: cache((slug: string, variant?: string) =>
    getPublic<ProductPage>(`/products/${encodeURIComponent(slug)}${variant ? `?variant=${encodeURIComponent(variant)}` : ''}`,
      'no-store')),
  authors: cache(() => getPublic<Author[]>('/authors', {revalidate: TTL.home, tags: ['sl:authors']}))
};
