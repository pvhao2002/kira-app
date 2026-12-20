import type {ProductPage} from '@/lib/api';
import {vnd, vnDay, vnTimeDay} from '@/lib/format';

type Price = Pick<ProductPage, 'priceVnd' | 'priceCheckedAt' | 'priceBand'>;

/** Product page only (dynamic, no-store): money never reaches a cached page (spec §3.2, §10.1). */
export function PriceBox({price}: {price: Price}) {
  if (price.priceVnd != null && price.priceCheckedAt) {
    return (
      <p className="text-ink">
        <strong className="text-2xl font-bold">{vnd(price.priceVnd)}đ</strong>
        <span className="text-muted"> · cập nhật {vnTimeDay(price.priceCheckedAt)}</span>
      </p>
    );
  }
  if (price.priceBand) {
    const b = price.priceBand;
    return (
      <p className="text-ink">
        <strong className="text-lg font-semibold">Tầm giá {vnd(b.minVnd)}–{vnd(b.maxVnd)}đ</strong>
        {b.verifiedAt && <span className="text-muted"> · kiểm {vnDay(b.verifiedAt)}</span>}
      </p>
    );
  }
  return <p className="text-muted">Xem giá trên Shopee</p>;
}
