import {pickParams} from '@/lib/search';
import {callSearchApi} from '@/lib/search-server';

/** Same-origin bridge for "Xem thêm": the browser never talks to the API directly. */
export async function GET(req: Request) {
  const r = await callSearchApi('/search', pickParams(new URL(req.url).searchParams));
  return Response.json(r.ok ? r.data : r.error, {status: r.ok ? 200 : r.error.status,
    headers: {'cache-control': 'no-store'}});
}
