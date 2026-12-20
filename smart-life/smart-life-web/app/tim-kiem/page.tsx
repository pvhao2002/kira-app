import type {Metadata} from 'next';
import Link from 'next/link';
import {FiltersApplied} from '@/components/FiltersApplied';
import {SearchBox} from '@/components/SearchBox';
import {SearchResults} from '@/components/SearchResults';
import {pickParams, type GroupType, type SearchResponse} from '@/lib/search';
import {callSearchApi} from '@/lib/search-server';

/** Per request (fresh prices), never indexed, links still followed (spec §10.3). */
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title: 'Tìm kiếm', robots: {index: false, follow: true}};

const GROUP: Record<GroupType, string> = {PRODUCT: 'Sản phẩm', ARTICLE: 'Hướng dẫn', COLLECTION: 'Bộ sưu tập'};

type Props = {searchParams: Promise<Record<string, string | string[] | undefined>>};

export default async function SearchPage({searchParams}: Props) {
  const params = pickParams(await searchParams);
  params.delete('cursor'); // a shared link restarts the search instead of hitting an expired cursor
  const q = params.get('q') ?? '';
  const all = params.get('type') === 'all'; // chosen by hand: the site's own value, never sent to the API
  if (all) params.delete('type');
  const typeParam = params.get('type') as GroupType | null;
  const asked = q.trim() !== '' || ['minPrice', 'maxPrice', 'category', 'inStock'].some(k => params.has(k));
  const result = asked ? await callSearchApi<SearchResponse>('/search', params) : null;
  // A budget opens on products (spec §8.1): guides never pass a price filter anyway.
  const budget = result?.ok && (result.data.filtersApplied.minPrice != null || result.data.filtersApplied.maxPrice != null);
  const type = typeParam ?? (budget && !all ? 'PRODUCT' : null);
  const tabHref = (t: GroupType | null) => {
    const p = new URLSearchParams(params);
    p.set('type', t ?? 'all');
    if (t !== 'PRODUCT') p.delete('sort');
    return `/tim-kiem?${p}`;
  };

  return (
    <div className="wrap py-6 sm:py-10">
      <div className="max-w-4xl font-sans">
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">
          {q.trim() ? <>Kết quả cho “{q.trim()}”</> : 'Tìm kiếm'}
        </h1>
        <SearchBox key={q} defaultValue={q} className="mt-4 max-w-xl"/>

        {result && !result.ok && (
          <p role="alert" className="mt-6 rounded-lg bg-warn-soft px-4 py-3 text-warn">{result.error.message}</p>
        )}

        {result?.ok && (() => {
          const res = result.data;
          const total = res.groups.filter(g => !type || g.type === type).reduce((n, g) => n + g.items.length, 0);
          return (
            <>
              <div className="mt-5"><FiltersApplied filters={res.filtersApplied} params={params}/></div>
              <nav aria-label="Loại kết quả" className="mt-6 border-b border-line">
                <ul className="flex gap-1 overflow-x-auto">
                  {([null, 'PRODUCT', 'ARTICLE', 'COLLECTION'] as const).map(t => (
                    <li key={t ?? 'all'}>
                      <Link href={tabHref(t)} aria-current={type === t ? 'page' : undefined}
                            className={`inline-flex min-h-11 items-center border-b-2 px-3 no-underline ${type === t ? 'border-brand-strong font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                        {t ? GROUP[t] : 'Tất cả'}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              {total === 0 && (
                <p className="mt-6 text-muted">
                  Không có kết quả khớp mọi điều kiện. Thử bỏ bớt một điều kiện hoặc gõ từ khác, ví dụ tên loại sản phẩm.
                </p>
              )}
              {res.groups.filter(g => g.items.length > 0 && (!type || g.type === type)).map(g => (
                <section key={g.type} aria-labelledby={`g-${g.type}`} className="mt-8">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <h2 id={`g-${g.type}`} className="text-xl font-bold">{GROUP[g.type]}</h2>
                    {g.type === 'PRODUCT' && (
                      <form action="/tim-kiem" method="get" className="flex items-center gap-2 text-sm">
                        {[...params].filter(([k]) => k !== 'sort').map(([k, v]) => <input key={k} type="hidden" name={k} value={v}/>)}
                        <label htmlFor="sort" className="text-muted">Sắp xếp</label>
                        <select id="sort" name="sort" defaultValue={params.get('sort') ?? 'relevance'}
                                className="h-9 rounded-md border border-line bg-white px-2">
                          <option value="relevance">Phù hợp nhất</option>
                          <option value="price_asc">Giá thấp đến cao</option>
                          <option value="price_desc">Giá cao đến thấp</option>
                        </select>
                        <button type="submit" className="h-9 rounded-md border border-line px-3 font-semibold">Áp dụng</button>
                      </form>
                    )}
                  </div>
                  {/* keyed: a tab or chip link reuses this page, and old items or cursor must not survive it */}
                  <SearchResults key={`${g.type}|${params}`} group={g} query={params.toString()}/>
                </section>
              ))}
            </>
          );
        })()}

        {!asked && <p className="mt-6 text-muted">Gõ tên sản phẩm, mã model hoặc nhu cầu, ví dụ “quà cho bạn gái dưới 500k”.</p>}
      </div>
    </div>
  );
}
