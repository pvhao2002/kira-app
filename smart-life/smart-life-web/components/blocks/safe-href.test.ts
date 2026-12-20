import {isAffiliate, safeHref} from './safe-href';

it('unsafeHrefsRenderAsText', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.com', '/\\evil.com', '/\tx', 42]) {
    expect(safeHref(bad)).toBeNull();
  }
  expect(safeHref('/bai-viet/x')).toBe('/bai-viet/x');
  expect(safeHref('https://vi.wikipedia.org/wiki/LED')).toBe('https://vi.wikipedia.org/wiki/LED');
});

it('shopeeHostsAreAffiliate', () => {
  expect(isAffiliate('https://s.shopee.vn/abc')).toBe(true);
  expect(isAffiliate('https://shopee.vn/x')).toBe(true);
  expect(isAffiliate('https://notshopee.vn/x')).toBe(false);
  expect(isAffiliate('/bai-viet/x')).toBe(false);
});
