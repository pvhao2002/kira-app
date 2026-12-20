import {expect, test} from '@playwright/test';

// AC-01: the article reads fully without JavaScript; disclosure stands before the first commercial link.
test.use({javaScriptEnabled: false});

test('article renders without JS, disclosure before the first affiliate link', async ({page}) => {
  const res = await page.goto('/bai-viet/e2e-chon-den');
  expect(res!.status()).toBe(200);
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Chọn đèn bàn học E2E');
  await expect(page.locator('meta[name="sl-revision"]')).toHaveAttribute('content', '9701');

  const cta = page.getByRole('link', {name: /Xem giá trên Shopee/});
  await expect(cta).toHaveAttribute('rel', /sponsored/);
  const order = await page.evaluate(() => {
    const d = document.querySelector('[data-testid="disclosure"]')!;
    const a = document.querySelector('a[rel~="sponsored"]')!;
    return d.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  expect(order).toBeTruthy();
  await expect(page.locator('main')).not.toContainText(/\d{3}\.\d{3}đ/); // no money on a cached page
});

test('old slug is 308, archived article is 410', async ({request}) => {
  const old = await request.get('/bai-viet/e2e-slug-cu', {maxRedirects: 0});
  expect(old.status()).toBe(308);
  expect(old.headers()['location']).toContain('/bai-viet/e2e-chon-den');
  expect((await request.get('/bai-viet/e2e-bai-da-go')).status()).toBe(410);
  expect((await request.get('/bai-viet/e2e-khong-co')).status()).toBe(404);
});

test('expired price shows no number and no Offer JSON-LD; thin product is noindex', async ({page}) => {
  await page.goto('/san-pham/e2e-ke-cu');
  await expect(page.getByTestId('price-box')).toContainText('Xem giá trên Shopee');
  await expect(page.getByTestId('price-box')).not.toContainText('399.000');
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.join('')).not.toContain('"Offer"');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

  await page.goto('/san-pham/e2e-den-ban');
  await expect(page.getByTestId('price-box')).toContainText(/459\.000đ · cập nhật \d{2}:\d{2} \d{2}\/\d{2}/);
  expect((await page.locator('script[type="application/ld+json"]').allTextContents()).join('')).toContain('"Offer"');
});
