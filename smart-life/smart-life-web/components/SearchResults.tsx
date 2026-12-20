'use client';

import Link from 'next/link';
import {useState} from 'react';
import {vnDate} from '@/lib/format';
import {REASON_LABEL, type SearchGroup} from '@/lib/search';
import {Picture} from './Picture';
import {PriceBox} from './PriceBox';

/**
 * One result group with "Xem thêm": the next page is appended minus any id already shown, since pages are
 * recomputed and data may move between them (spec §8.3 F). An expired cursor asks for a new search.
 */
async function fetchMore(query: string, type: SearchGroup['type'], cursor: string): Promise<SearchGroup> {
  const p = new URLSearchParams(query);
  p.set('type', type);
  p.set('cursor', cursor);
  const res = await fetch(`/api/search?${p}`);
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as {groups: SearchGroup[]}).groups[0];
}

export function SearchResults({group, query = '', loadMore = c => fetchMore(query, group.type, c)}: {
  group: SearchGroup; query?: string; loadMore?: (cursor: string) => Promise<SearchGroup>;
}) {
  const [items, setItems] = useState<SearchGroup['items']>(group.items);
  const [cursor, setCursor] = useState(group.nextCursor);
  const [truncated, setTruncated] = useState(group.truncated);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const more = async () => {
    if (!cursor) return;
    setBusy(true);
    setError('');
    try {
      const next = await loadMore(cursor);
      setItems(prev => {
        const seen = new Set(prev.map(i => i.id));
        return [...prev, ...next.items.filter(i => !seen.has(i.id))] as SearchGroup['items'];
      });
      setCursor(next.nextCursor);
      setTruncated(next.truncated);
    } catch {
      setError('Kết quả đã cũ hoặc tạm thời không tải được. Hãy tìm lại.');
      setCursor(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="font-sans">
      <ul className={group.type === 'PRODUCT' ? 'grid gap-3 sm:grid-cols-2' : 'divide-y divide-line border-y border-line'}>
        {items.map(i => <li key={i.id}><Item type={group.type} item={i}/></li>)}
      </ul>
      {cursor && (
        <button type="button" onClick={more} disabled={busy}
                className="mt-4 min-h-11 rounded-lg border border-line px-4 font-semibold text-ink hover:border-brand disabled:opacity-60">
          {busy ? 'Đang tải…' : 'Xem thêm'}
        </button>
      )}
      {truncated && !cursor && <p className="mt-4 text-sm text-muted">Thu hẹp tìm kiếm để xem thêm.</p>}
      <p role="status" className="mt-3 text-sm text-warn">{error}</p>
    </div>
  );
}

function Item({type, item}: {type: SearchGroup['type']; item: SearchGroup['items'][number]}) {
  if (type === 'PRODUCT' && 'matchedVariantId' in item) {
    return (
      <article className="flex h-full gap-3 rounded-xl border border-line p-3">
        {item.image && (
          <div className="w-24 shrink-0"><Picture image={item.image} sizes="96px" ratio="1 / 1" className="rounded-md"/></div>
        )}
        <div className="min-w-0">
          <h3 className="font-semibold leading-snug">
            <Link href={`/san-pham/${item.slug}?bien-the=${encodeURIComponent(item.matchedVariantCode)}`} className="link-quiet">{item.name}</Link>
          </h3>
          <div className="mt-1 text-sm"><PriceBox price={item}/></div>
          {item.reasonCodes.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Vì sao khớp">
              {item.reasonCodes.map(r => <li key={r} className="rounded bg-brand-soft px-2 py-0.5 text-xs text-brand-deep">{REASON_LABEL[r]}</li>)}
            </ul>
          )}
        </div>
      </article>
    );
  }
  if ('publishedAt' in item) {
    return (
      <div className="py-3">
        <h3 className="font-semibold leading-snug"><Link href={`/bai-viet/${item.slug}`} className="link-quiet">{item.title}</Link></h3>
        {item.summary && <p className="mt-1 font-serif text-muted">{item.summary}</p>}
        {item.publishedAt && <p className="mt-1 text-sm text-muted"><time dateTime={item.publishedAt}>{vnDate(item.publishedAt)}</time></p>}
      </div>
    );
  }
  if (!('intro' in item)) return null;
  return (
    <div className="py-3">
      <h3 className="font-semibold leading-snug"><Link href={`/bo-suu-tap/${item.slug}`} className="link-quiet">{item.title}</Link></h3>
      {item.intro && <p className="mt-1 font-serif text-muted">{item.intro}</p>}
    </div>
  );
}
