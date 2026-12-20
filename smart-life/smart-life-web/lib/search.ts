import type {Image} from './api';

/** Mirrors smart-life-api SearchDtos (spec §9.1, §9.2). Only product items carry price fields. */
export type Reason = 'EXACT_MODEL' | 'TITLE_MATCH' | 'WITHIN_BUDGET' | 'WITHIN_BUDGET_BAND' | 'IN_STOCK' | 'SEMANTIC_MATCH';
export type PriceBand = {minVnd: number; maxVnd: number; verifiedAt: string | null};
export type ProductResult = {
  id: number; slug: string; name: string; image: Image | null; matchedVariantId: number; matchedVariantCode: string; matchedOfferId: number | null;
  priceVnd: number | null; priceCheckedAt: string | null; priceBand: PriceBand | null; reasonCodes: Reason[];
};
export type ArticleResult = {id: number; slug: string; title: string; summary: string | null; publishedAt: string | null};
export type CollectionResult = {id: number; slug: string; title: string; intro: string | null};
export type GroupType = 'PRODUCT' | 'ARTICLE' | 'COLLECTION';
export type SearchGroup =
  | {type: 'PRODUCT'; items: ProductResult[]; nextCursor: string | null; truncated: boolean}
  | {type: 'ARTICLE'; items: ArticleResult[]; nextCursor: string | null; truncated: boolean}
  | {type: 'COLLECTION'; items: CollectionResult[]; nextCursor: string | null; truncated: boolean};
export type FiltersApplied = {
  query: string; type: GroupType | null; category: string | null; minPrice: number | null; minExclusive: boolean;
  maxPrice: number | null; maxExclusive: boolean; softPrice: number | null; inStock: boolean;
  variantAttrs: Record<string, string>; modelCodes: string[]; intents: string[]; notes: string[];
};
export type SearchResponse = {filtersApplied: FiltersApplied; groups: SearchGroup[]; degraded: boolean};
export type Suggestion = {kind: 'PRODUCT' | 'ARTICLE' | 'COLLECTION' | 'QUERY'; text: string; path: string | null};
export type SearchError = {status: number; code: string; message: string};

/** Search request params the site forwards to the API; nothing else is passed through. */
export const SEARCH_PARAMS = ['q', 'type', 'category', 'minPrice', 'minExclusive', 'maxPrice', 'maxExclusive',
  'inStock', 'sort', 'cursor', 'size'] as const;

export function pickParams(from: URLSearchParams | Record<string, string | string[] | undefined>): URLSearchParams {
  const out = new URLSearchParams();
  for (const k of SEARCH_PARAMS) {
    const v = from instanceof URLSearchParams ? from.get(k) : from[k];
    const one = Array.isArray(v) ? v[0] : v;
    if (typeof one === 'string' && one !== '') out.set(k, one.slice(0, 1000));
  }
  return out;
}

export const REASON_LABEL: Record<Reason, string> = {
  EXACT_MODEL: 'Đúng mã', TITLE_MATCH: 'Khớp tên', WITHIN_BUDGET: 'Trong ngân sách',
  WITHIN_BUDGET_BAND: 'Tầm giá trong ngân sách', IN_STOCK: 'Còn hàng', SEMANTIC_MATCH: 'Phù hợp nhu cầu'
};
