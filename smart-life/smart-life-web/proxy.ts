import {NextResponse, type NextRequest} from 'next/server';
import {API_ORIGIN} from '@/lib/api';
import {site} from '@/lib/site';

/**
 * An ISR page cannot pick its own HTTP status, so the status is decided here, before the cache (spec §10.3):
 * 308 for an old slug, 410 for an archived article, 503 + Retry-After when the API is unreachable and no cached copy
 * can exist. 404 goes through: the page answers it with notFound().
 *
 * "Can a cached copy exist" = this process served the path before. The product page is never cached, so it always
 * gets the 503. ponytail: per-process maps, right for the single P0 instance; after a restart during an outage, pages
 * cached on disk answer 503 until the API is back. Upgrade: persist `served` beside .next/cache, or a shared store
 * with replicas.
 */
const ANSWER_MS = 30_000;
const DOWN_MS = 5_000; // one probe per 5 s while the API is down, not one 2 s timeout per request
const MAX_ENTRIES = 5000;
const RETRY_AFTER_S = 120;
const NEVER_CACHED = '/san-pham/';
let downUntil = 0;

type Status = {status: number; redirectPath?: string | null};
const answers = new Map<string, {at: number; s: Status}>();
const served = new Set<string>();

function remember<V>(map: Map<string, V>, key: string, value: V) {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_ENTRIES) map.delete(map.keys().next().value!);
}

function markServed(path: string) {
  served.delete(path);
  served.add(path);
  if (served.size > MAX_ENTRIES) served.delete(served.values().next().value!);
}

/** Only a same-site path, with the request's query kept; built on the public origin, never the Host header. */
function redirectTo(path: string | null | undefined, req: NextRequest) {
  if (!path || !/^\/(?![/\\])/.test(path)) return null;
  const u = new URL(path, site.origin);
  u.search = req.nextUrl.search;
  return u;
}

async function probe(path: string): Promise<Status> {
  const hit = answers.get(path);
  if (hit && Date.now() - hit.at < ANSWER_MS) return hit.s;
  if (Date.now() < downUntil) return {status: 503};
  let s: Status;
  try {
    const res = await fetch(`${API_ORIGIN}/api/v1/public/status?path=${encodeURIComponent(path)}`,
      {cache: 'no-store', signal: AbortSignal.timeout(1500), headers: {accept: 'application/json'}});
    if (res.status >= 500) return down();
    s = res.ok ? (await res.json()) as Status : {status: 404}; // 422: not a path we publish
  } catch {
    return down(); // timeout or refused; remembered 5 s only, never as a page answer
  }
  remember(answers, path, {at: Date.now(), s});
  return s;
}

function down(): Status {
  downUntil = Date.now() + DOWN_MS;
  return {status: 503};
}

function page(status: number, title: string, text: string, headers: Record<string, string> = {}) {
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title} | ${site.name}</title></head>
<body style="font-family:system-ui,sans-serif;color:#1F2328;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.6">
<h1 style="font-size:1.75rem">${title}</h1><p>${text}</p><p><a href="/" style="color:#0F5F59">Về trang chủ</a></p></body></html>`;
  return new NextResponse(html, {status, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers}});
}

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const s = await probe(path);
  switch (s.status) {
    case 200:
      markServed(path);
      return NextResponse.next();
    case 308: {
      const to = redirectTo(s.redirectPath, req);
      return to ? NextResponse.redirect(to, 308) : NextResponse.next();
    }
    case 410:
      return page(410, 'Bài viết đã được gỡ', 'Bài viết này đã được gỡ vĩnh viễn và sẽ không quay lại.');
    case 503: {
      if (!path.startsWith(NEVER_CACHED) && served.has(path)) return NextResponse.next(); // stale copy is served
      return page(503, 'Trang đang tạm gián đoạn', 'Máy chủ nội dung chưa phản hồi. Bạn thử lại sau ít phút.',
        {'retry-after': String(RETRY_AFTER_S)});
    }
    default:
      return NextResponse.next();
  }
}

export const config = {matcher: ['/', '/bai-viet/:slug', '/bo-suu-tap/:slug', '/chu-de/:slug', '/san-pham/:slug']};
