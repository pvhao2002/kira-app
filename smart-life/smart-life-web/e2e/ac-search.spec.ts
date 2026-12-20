import {expect, test} from '@playwright/test';

// Search on the real stack (seed + reindex): works without JS, products and guides apart, price only on products.
test.describe('without JS', () => {
  test.use({javaScriptEnabled: false});

  test('budget query lists the eligible product with its reason, guides apart, page is noindex', async ({page}) => {
    await page.goto('/tim-kiem?q=' + encodeURIComponent('đèn e2e dưới 500k'));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    const products = page.getByRole('region', {name: 'Sản phẩm'});
    await expect(products.getByRole('link', {name: 'Đèn bàn E2E chống chói'})).toBeVisible();
    await expect(products).toContainText('Trong ngân sách');
    await expect(products).not.toContainText('Kệ sách E2E'); // its price is 72 h old: unproven, so excluded
    await expect(page.getByRole('list', {name: 'Điều kiện đang áp dụng'})).toContainText('Dưới 500.000đ');
    // A budget opens on products; guides are one tab away and carry no price.
    await expect(page.getByRole('region', {name: 'Hướng dẫn'})).toHaveCount(0);
    await page.getByRole('link', {name: 'Tất cả'}).click();
    const guides = page.getByRole('region', {name: 'Hướng dẫn'});
    await expect(guides.getByRole('link', {name: 'Chọn đèn bàn học E2E'})).toBeVisible();
    await expect(guides).not.toContainText('đ ·');
  });

  test('header form submits to the search page', async ({page}) => {
    await page.goto('/');
    await page.getByRole('combobox').first().fill('e2e chống chói');
    await page.getByRole('button', {name: 'Tìm'}).first().click();
    await expect(page).toHaveURL(/\/tim-kiem\?q=e2e/);
    await expect(page.getByRole('link', {name: 'Đèn bàn E2E chống chói'})).toBeVisible();
  });

  test('inverted range explains itself instead of failing', async ({page}) => {
    await page.goto('/tim-kiem?q=' + encodeURIComponent('đèn từ 2 triệu đến 1 triệu'));
    await expect(page.getByRole('alert')).toContainText('Khoảng giá không hợp lệ');
  });
});

test('suggestions open, arrow keys pick one, Enter opens it', async ({page}) => {
  await page.goto('/');
  const box = page.getByRole('combobox').first();
  await box.fill('chọn đèn'); // accented: matches the guide title only
  await expect(page.getByRole('option').first()).toBeVisible();
  await box.press('ArrowDown');
  await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/bai-viet\/e2e-chon-den/);
});
