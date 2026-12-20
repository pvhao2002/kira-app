import {callSearchApi} from '@/lib/search-server';

/** Same-origin bridge for SearchBox suggestions. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 100);
  const r = await callSearchApi('/suggest', new URLSearchParams({q}));
  return Response.json(r.ok ? r.data : [], {status: 200, headers: {'cache-control': 'no-store'}});
}
