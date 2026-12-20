import {canonical, jsonLd, productJsonLd} from './seo';
import type {ProductPage} from './api';

const product = (over: Partial<ProductPage>): ProductPage => ({
  id: 1, slug: 'den-ban', name: 'Đèn bàn LED', brand: 'Xiaomi', modelCode: null, description: 'Đèn học', limitations: null,
  image: null, variants: [], selectedVariantId: null, priceVnd: null, priceCheckedAt: null, priceBand: null,
  ctaMode: 'VIEW_PRICE', affiliateUrl: 'https://s.shopee.vn/x', linkEndsAt: null, placementKey: 'product:1',
  articles: [], breadcrumb: [], seo: {title: 'Đèn', description: 'Đèn', canonicalPath: '/san-pham/den-ban', ogImage: null},
  indexable: true, ...over
});

describe('seo', () => {
  it('canonicalStripsUtm', () => {
    expect(canonical('/bai-viet/chon-den?utm_source=fb&page=2&utm_medium=x'))
      .toBe('https://smartlife.kira.id.vn/bai-viet/chon-den?page=2');
    expect(canonical('/chu-de/hoc-tap')).toBe('https://smartlife.kira.id.vn/chu-de/hoc-tap');
  });

  it('jsonLdEscapesScriptClose', () => {
    const out = jsonLd({headline: 'A </script><script>alert(1)</script>'});
    expect(out).not.toContain('</script>');
    expect(out).not.toContain('<');
    expect(JSON.parse(out).headline).toBe('A </script><script>alert(1)</script>');
  });

  it('noOfferJsonLdFromBand', () => {
    const band = {minVnd: 350000, maxVnd: 420000, verifiedAt: '2026-12-18T02:00:00Z'};
    expect(productJsonLd(product({priceBand: band}))).toBeNull();
    const fresh = productJsonLd(product({priceVnd: 459000, priceCheckedAt: '2026-12-18T02:00:00Z', ctaMode: 'BUY'})) as {offers: {price: string; priceCurrency: string}};
    expect(fresh.offers.price).toBe('459000');
    expect(fresh.offers.priceCurrency).toBe('VND');
  });
});
