import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/ai/anthropic-proxy', async (route) => {
    await route.fulfill({ status: 200, body: JSON.stringify({ summary: "E2E MOCK" }) });
  });
});

test('products page loads', async ({ page }) => {
  await page.goto('/store');
  await expect(page.locator('[data-testid="product-grid"]')).toBeVisible();
});

test('guest can add to cart', async ({ page }) => {
  await page.goto('/store');
  await page.locator('[data-testid="add-to-cart"]').first().click();
  await expect(page.locator('[data-testid="cart-count"]')).not.toHaveText('0');
});
