import {API_ORIGIN} from './api';
import type {SearchError} from './search';

/**
 * Search and suggest are per request and never cached: results carry fresh prices (spec §10.1). Only allowlisted
 * params are forwarded; the API's error body (code + Vietnamese message) is passed back as is.
 */
export async function callSearchApi<T>(path: '/search' | '/suggest', params: URLSearchParams):
  Promise<{ok: true; data: T} | {ok: false; error: SearchError}> {
  try {
    const res = await fetch(`${API_ORIGIN}/api/v1/public${path}?${params}`, {
      cache: 'no-store', headers: {accept: 'application/json'}, signal: AbortSignal.timeout(5000)
    });
    if (res.ok) return {ok: true, data: (await res.json()) as T};
    const body = (await res.json().catch(() => ({}))) as Partial<SearchError>;
    return {ok: false, error: {status: res.status, code: body.code ?? 'ERROR',
      message: res.status >= 500 ? UNAVAILABLE : body.message ?? UNAVAILABLE}};
  } catch {
    return {ok: false, error: {status: 503, code: 'UNAVAILABLE', message: UNAVAILABLE}};
  }
}

const UNAVAILABLE = 'Tìm kiếm đang tạm gián đoạn. Bạn thử lại sau ít phút.';
