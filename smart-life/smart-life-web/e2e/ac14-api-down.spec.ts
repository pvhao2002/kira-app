import {expect, test} from '@playwright/test';

// AC-14: API unreachable and the page was never served here → 503 with Retry-After, readable Vietnamese text.
test('never-served page answers 503 with Retry-After', async ({request}) => {
  const res = await request.get('/bai-viet/e2e-chon-den');
  expect(res.status()).toBe(503);
  expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0);
  expect(await res.text()).toContain('Trang đang tạm gián đoạn');
});
