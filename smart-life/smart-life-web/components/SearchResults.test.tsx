import {act, fireEvent, render, screen} from '@testing-library/react';
import type {ProductResult, SearchGroup} from '@/lib/search';
import {SearchResults} from './SearchResults';

const product = (id: number, over: Partial<ProductResult> = {}): ProductResult => ({
  id, slug: `sp-${id}`, name: `Sản phẩm ${id}`, image: null, matchedVariantId: id, matchedVariantCode: 'default', matchedOfferId: null,
  priceVnd: null, priceCheckedAt: null, priceBand: null, reasonCodes: [], ...over
});

describe('SearchResults', () => {
  it('loadMoreSkipsAlreadyShownIds', async () => {
    const group: SearchGroup = {type: 'PRODUCT', items: [product(1), product(2)], nextCursor: 'c1', truncated: false};
    const loadMore = vi.fn(async () => ({type: 'PRODUCT', items: [product(2), product(3)], nextCursor: null,
      truncated: false} as SearchGroup));
    render(<SearchResults group={group} loadMore={loadMore}/>);
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Xem thêm'})); });
    expect(loadMore).toHaveBeenCalledWith('c1');
    expect(screen.getAllByRole('heading', {level: 3}).map(h => h.textContent))
      .toEqual(['Sản phẩm 1', 'Sản phẩm 2', 'Sản phẩm 3']);
    expect(screen.queryByRole('button', {name: 'Xem thêm'})).toBeNull();
  });

  it('bandResultShowsTamGiaLabel', () => {
    const group: SearchGroup = {type: 'PRODUCT', truncated: false, nextCursor: null, items: [product(105, {
      priceBand: {minVnd: 350000, maxVnd: 420000, verifiedAt: '2026-12-12T03:00:00Z'},
      reasonCodes: ['WITHIN_BUDGET_BAND']})]};
    const {container} = render(<SearchResults group={group} loadMore={vi.fn()}/>);
    expect(container.textContent).toContain('Tầm giá 350.000–420.000đ');
    expect(container.textContent).toContain('Tầm giá trong ngân sách');
  });

  it('expiredCursorAsksToSearchAgain', async () => {
    const group: SearchGroup = {type: 'ARTICLE', truncated: false, nextCursor: 'old', items: [
      {id: 1, slug: 'a', title: 'Bài A', summary: null, publishedAt: '2026-12-10T03:00:00Z'}]};
    render(<SearchResults group={group} loadMore={async () => { throw new Error('CURSOR_EXPIRED'); }}/>);
    await act(async () => { fireEvent.click(screen.getByRole('button', {name: 'Xem thêm'})); });
    expect(screen.getByRole('status').textContent).toContain('Kết quả đã cũ');
  });
});
