import {render} from '@testing-library/react';
import type {Card} from '@/lib/api';
import {ProductCard} from './ProductCard';

const now = new Date('2026-12-19T03:00:00Z');
const card = (over: Partial<Card> = {}): Card => ({
  productId: 1, slug: 'den-ban-led', name: 'Đèn bàn LED chống cận', variantLabel: 'Màu trắng', image: null,
  reason: 'Ánh sáng đều, không nhấp nháy khi đọc lâu', limitation: 'Chân đế hơi nặng', ctaMode: 'BUY',
  affiliateUrl: 'https://s.shopee.vn/abc', linkEndsAt: null, placementKey: 'article:1:b1', ...over
});

describe('ProductCard', () => {
  it('cardNeverRendersPriceDigits', () => {
    const {container} = render(<ProductCard card={card({name: 'Đèn 2 chế độ'})} now={now}/>);
    expect(container.textContent).not.toMatch(/\d{1,3}(\.\d{3})+\s?(đ|₫)|\d+\s?(đ|₫)/);
    expect(container.textContent).toContain('Xem giá trên Shopee');
  });

  it('linkEndingWithin48hFallsBackToProductPage', () => {
    const soon = render(<ProductCard card={card({linkEndsAt: '2026-12-21T02:59:00Z'})} now={now}/>);
    expect(soon.getByRole('link', {name: /chi tiết/i}).getAttribute('href')).toBe('/san-pham/den-ban-led');
    soon.unmount();
    const later = render(<ProductCard card={card({linkEndsAt: '2026-12-21T03:00:00Z'})} now={now}/>);
    expect(later.getByRole('link', {name: /Shopee/}).getAttribute('href')).toBe('https://s.shopee.vn/abc');
  });

  it('sponsoredRelOnAffiliateCta', () => {
    const {getByRole} = render(<ProductCard card={card()} now={now}/>);
    const rel = getByRole('link', {name: /Shopee/}).getAttribute('rel')!.split(' ');
    expect(rel).toEqual(expect.arrayContaining(['sponsored', 'nofollow', 'noopener']));
  });

  it('outOfStockHidesCta', () => {
    const {queryByRole, container} = render(<ProductCard card={card({ctaMode: 'NONE'})} now={now}/>);
    expect(queryByRole('link', {name: /Shopee/})).toBeNull();
    expect(container.textContent).toContain('Tạm hết hàng');
  });
});
