import {expect, test} from '@playwright/test';

// AC-21: 360 px wide, no horizontal scroll; the keyboard reaches the CTA and its focus is visible.
test.use({viewport: {width: 360, height: 780}});

for (const path of ['/', '/bai-viet/e2e-chon-den', '/san-pham/e2e-den-ban', '/chu-de/e2e-goc-hoc', '/tim-kiem?q=d%C3%A8n%20d%C6%B0%E1%BB%9Bi%20500k']) {
  test(`no horizontal scroll at 360 px: ${path}`, async ({page}) => {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}

test('Tab reaches the CTA with a visible focus ring', async ({page}) => {
  await page.goto('/bai-viet/e2e-chon-den');
  const cta = page.getByRole('link', {name: /Xem giá trên Shopee/});
  for (let i = 0; i < 40 && !(await cta.evaluate(el => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(cta).toBeFocused();
  const outline = await cta.evaluate(el => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth);
  expect(outline).not.toMatch(/^none|0px$/);
});
