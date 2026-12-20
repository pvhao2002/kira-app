import Link from 'next/link';
import type {Card} from '@/lib/api';
import {Picture} from './Picture';

const HOUR_MS = 60 * 60 * 1000;
/** Article ISR (24 h) plus a day of stale serving: a cached page can be shown this long after it rendered. */
export const LINK_MARGIN_MS = 48 * HOUR_MS;

/** Straight to the affiliate link only when it outlives any cached copy of this render (spec §10.1). */
export function affiliateHref(card: Pick<Card, 'affiliateUrl' | 'linkEndsAt'>, now: Date): string | null {
  if (!card.affiliateUrl) return null;
  if (card.linkEndsAt && Date.parse(card.linkEndsAt) - now.getTime() < LINK_MARGIN_MS) return null;
  return card.affiliateUrl;
}

/**
 * A product inside an article or collection (cached pages): never any money, one reason, one limitation, a CTA that
 * says where it goes (spec §3.2). The "Hợp với / Cần lưu ý" slip is the site's signature element.
 */
export function ProductCard({card, now, rank}: {card: Card; now: Date; rank?: number}) {
  const out = affiliateHref(card, now);
  const detail = `/san-pham/${card.slug}`;
  return (
    <article className={`not-prose overflow-hidden rounded-xl border border-line bg-white font-sans ${card.image ? 'sm:grid sm:grid-cols-[176px_1fr]' : ''}`}>
      {card.image && (
        <Link href={detail} tabIndex={-1} aria-hidden="true" className="block border-line sm:border-r">
          <Picture image={card.image} sizes="(min-width: 640px) 176px, 100vw" ratio="4 / 3"/>
        </Link>
      )}
      <div className="flex flex-col gap-3 p-4">
        <h3 className="text-lg font-semibold leading-snug">
          {rank != null && <span className="mr-2 text-brand-strong">{rank}.</span>}
          <Link href={detail} className="link-quiet">{card.name}</Link>
          {card.variantLabel && <span className="block text-sm font-normal text-muted">Phiên bản: {card.variantLabel}</span>}
        </h3>
        {(card.reason || card.limitation) && (
          <dl className="grid gap-1.5 text-[0.9375rem] leading-relaxed">
            {card.reason && (
              <div className="rounded-lg bg-brand-soft px-3 py-2">
                <dt className="inline font-semibold text-brand-deep">Hợp với: </dt>
                <dd className="inline">{card.reason}</dd>
              </div>
            )}
            {card.limitation && (
              <div className="rounded-lg bg-warn-soft px-3 py-2">
                <dt className="inline font-semibold text-warn">Cần lưu ý: </dt>
                <dd className="inline">{card.limitation}</dd>
              </div>
            )}
          </dl>
        )}
        <div className="mt-auto">
          {card.ctaMode === 'NONE' ? (
            <p className="text-sm text-muted">Tạm hết hàng ở nơi bán đã kiểm. <Link href={detail}>Xem chi tiết sản phẩm</Link></p>
          ) : out ? (
            <a href={out} rel="sponsored nofollow noopener" target="_blank" className="btn-cta w-full sm:w-auto">
              Xem giá trên Shopee<span className="sr-only"> (mở tab mới)</span>
            </a>
          ) : (
            <Link href={detail} className="btn-cta w-full sm:w-auto">Xem chi tiết sản phẩm</Link>
          )}
        </div>
      </div>
    </article>
  );
}
