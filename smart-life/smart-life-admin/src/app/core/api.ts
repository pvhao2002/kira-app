import {HttpClient, HttpErrorResponse, HttpHeaders, HttpParams, HttpResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {map, Observable, retry, tap, throwError, timer} from 'rxjs';

export const API = '/api/v1';

export type Role = 'EDITOR' | 'REVIEWER' | 'ADMIN';
export type ArticleState = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';
export type WorkflowState = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'SCHEDULED' | 'PUBLISHED';

export interface Me {id: number; email: string; role: Role; csrfToken: string | null;}
export interface Page<T> {items: T[]; page: number; size: number;}
export interface ApiError {
  status: number; code: string; message: string; traceId?: string;
  fieldErrors?: {field: string; message: string}[]; current?: unknown;
}

export interface Seo {title: string | null; description: string | null; ogImageMediaId: number | null;}
export interface Revision {
  id: number; seq: number; workflowState: WorkflowState; title: string; summary: string | null; blocks: unknown[];
  seo: Seo | null; scheduledAt: string | null; reviewChecklist: unknown; reviewerId: number | null;
  reviewedAt: string | null; updatedAt: string;
}
export interface Article {
  id: number; slug: string; type: 'GUIDE' | 'LIST'; authorId: number; state: ArticleState;
  publishedRevisionId: number | null; firstPublishedAt: string | null; publishedAt: string | null;
  primaryCategoryId: number | null; categoryIds: number[]; version: number; revision: Revision;
}
export interface ArticleListItem {
  id: number; slug: string; state: ArticleState; title: string; workflowState: WorkflowState; updatedAt: string;
  version: number;
}
export interface ArticleWrite {
  slug?: string | null; title: string; type: 'GUIDE' | 'LIST'; authorId: number; summary: string | null;
  blocks: unknown[]; seo: Seo | null; primaryCategoryId: number | null; categoryIds: number[];
}
export type ArticleAction = 'submit' | 'reject' | 'approve' | 'schedule' | 'cancel-schedule' | 'publish' | 'unpublish'
  | 'restore' | 'archive';
export interface ActionBody {revisionId?: number; reason?: string; checklist?: string[]; scheduledAt?: string;}
export interface Author {id: number; slug: string; displayName: string;}
export interface Category {
  id: number; parentId: number | null; slug: string; name: string; intro: string | null; sortOrder: number;
  enabled: boolean; version: number;
}
export interface CategoryWrite {parentId: number | null; slug: string; name: string; intro: string | null; sortOrder: number;}
export interface CollectionItem {productId: number; variantId: number | null; reason: string; rank: number;}
export interface Collection {
  id: number; slug: string; title: string; intro: string | null; state: 'PUBLIC' | 'HIDDEN'; version: number;
  items: CollectionItem[];
}
export type CollectionWrite = Omit<Collection, 'id' | 'version' | 'slug'> & {slug?: string | null};

// Catalog and affiliate (Task 2.3–2.5); money is whole VND, sent as numbers well inside 2^53.
export type Visibility = 'PUBLIC' | 'HIDDEN';
export interface Product {
  id: number; slug: string; name: string; brand: string | null; modelCode: string | null; description: string | null;
  limitations: string | null; attributes: unknown; visibility: Visibility; verifiedAt: string | null;
  primaryCategoryId: number | null; categoryIds: number[]; version: number;
}
export type ProductWrite = Omit<Product, 'id' | 'visibility' | 'version'>;
export interface PriceBand {minVnd: number; maxVnd: number; verifiedAt: string | null;}
export interface Variant {
  id: number; productId: number; code: string; label: string | null; spec: unknown; isDefault: boolean; enabled: boolean;
  priceBand: PriceBand | null; version: number;
}
export type VariantWrite = Omit<Variant, 'id' | 'enabled' | 'version'>;
export type Stock = 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
export type PriceBasis = 'STANDARD' | 'VOUCHER' | 'MEMBER' | 'BUNDLE';
export interface Offer {
  id: number; variantId: number; productId: number; shopId: number; source: string; externalRef: string;
  shopOfferRef: string | null; priceVnd: number | null; stock: Stock; priceBasis: PriceBasis; checkedAt: string | null;
  validUntil: string | null; status: 'ACTIVE' | 'INACTIVE' | 'REVOKED'; version: number;
}
export interface OfferWrite {
  variantId: number; shopId: number; externalRef: string; shopOfferRef: string | null; priceVnd: number | null;
  stock: Stock; priceBasis: PriceBasis; checkedAt: string | null; validUntil: string | null;
}
export interface Shop {id: number; platform: string; externalId: string; displayName: string; status: 'APPROVED' | 'BLOCKED';}
export interface Campaign {
  id: number; code: string; provider: string; externalRef: string | null; startsAt: string; endsAt: string | null;
  enabled: boolean; version: number;
}
export type CampaignWrite = Omit<Campaign, 'id' | 'enabled' | 'version'>;
/** `url` is the full affiliate URL: never rendered, only masked (spec §13: not exposed after save). */
export interface AffiliateLink {
  id: number; offerId: number; campaignId: number; url: string; seq: number; state: 'ACTIVE' | 'INACTIVE' | 'REVOKED';
  approvedBy: number | null; startsAt: string; endsAt: string | null; version: number;
}
export interface ImportPreview {
  batchId: number; fileHash: string; diff: {line: number; externalRef: string; action: string}[];
  errors: {line: number; field: string; code: string}[];
}
export interface ImportResult {batchId: number; created: number; updated: number; unchanged: number;}
export type MediaStatus = 'PENDING' | 'READY' | 'DELETED' | 'REVOKED';
export interface MediaAsset {
  id: number; provider: string; objectKey: string; status: MediaStatus; mimeType: string; sizeBytes: number | null;
  sha256: string | null; width: number | null; height: number | null; widths: number[]; rights: string | null;
  rightsExpireAt: string | null; alt: string | null; version: number;
}
export interface MediaUpload {assetId: number; uploadUrl: string; objectKey: string;}
export interface Synonym {
  id: number; term: string; expansions: string[]; scope: string; state: 'DRAFT' | 'ACTIVE'; updatedAt: string; version: number;
}
export interface SynonymWrite {term: string; expansions: string[];}

interface WriteOptions {
  /** The resource whose last-read ETag goes in If-Match; the response's ETag is stored back under it. */
  etagOf?: string;
  /**
   * If-Match for an action on a list row, from the version that row shows. Its response ETag is not stored, so
   * a form open on the same record keeps the version it was read at and still gets its 412.
   */
  version?: number;
  /** One key per user action (`newKey()`); a request that carries one is retried on transient failures. */
  key?: string;
}

const TRANSIENT = new Set([0, 502, 503, 504]);

/**
 * The one way the Back Office talks to the API. The session and XSRF-TOKEN cookies are same-origin; Angular's built-in
 * XSRF interceptor sends the cookie back as X-XSRF-TOKEN on every write.
 */
@Injectable({providedIn: 'root'})
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly etags = new Map<string, string>();

  get<T>(path: string, query: object = {}): Observable<T> {
    return this.http.get<T>(API + path, {params: params(query), observe: 'response', withCredentials: true})
      .pipe(tap(r => this.remember(path, r)), map(r => r.body as T));
  }

  write<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body: unknown, o: WriteOptions = {}): Observable<T> {
    let headers = new HttpHeaders();
    const etag = o.version != null ? `"${o.version}"` : o.etagOf && this.etags.get(o.etagOf);
    if (etag) headers = headers.set('If-Match', etag);
    if (o.key) headers = headers.set('Idempotency-Key', o.key);
    return this.http.request<T>(method, API + path, {body, headers, observe: 'response', withCredentials: true}).pipe(
      // Only a keyed request is safe to send twice: the server answers a replay with the first result.
      retry({count: o.key ? 2 : 0, delay: (e: HttpErrorResponse, n) => TRANSIENT.has(e.status) ? timer(n * 500) : throwError(() => e)}),
      tap(r => o.version == null && this.remember(o.etagOf ?? path, r)),
      map(r => r.body as T));
  }

  /** Call once per click and keep it while that same action is retried. */
  newKey(): string {
    return crypto.randomUUID();
  }

  /** After a 412 the user chose to keep their own edit: the next write is made against the server's version. */
  acceptVersion(path: string, version: number): void {
    this.etags.set(path, `"${version}"`);
  }

  private remember(path: string, r: HttpResponse<unknown>): void {
    const etag = r.headers.get('ETag');
    if (etag) this.etags.set(path, etag);
  }
}

function params(query: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  return p;
}

const MAX_MESSAGE = 300;
export const SERVER_UNAVAILABLE = 'Không kết nối được máy chủ. Vui lòng thử lại.';

/** The error body only when it follows the API contract; proxy pages and network failures give null. */
export function apiError(e: unknown): ApiError | null {
  const body = (e as {error?: unknown} | null)?.error;
  if (!body || typeof body !== 'object') return null;
  const {code, message} = body as Record<string, unknown>;
  return typeof code === 'string' && typeof message === 'string' ? body as ApiError : null;
}

/** The API's Vietnamese message, or the fallback. */
export function apiErrorMessage(e: unknown, fallback = SERVER_UNAVAILABLE): string {
  const body = apiError(e);
  const message = body?.message?.trim();
  return !body || !message || body.code === 'INTERNAL_ERROR' || message.length > MAX_MESSAGE ? fallback : message;
}

/** `{field: message}` from a 422, for errors under the matching inputs. */
export function fieldErrors(e: unknown): Record<string, string> {
  return Object.fromEntries((apiError(e)?.fieldErrors ?? []).map(f => [f.field, f.message]));
}
