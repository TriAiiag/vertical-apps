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
  // F-9 fix (r220), two defects found in the old assertion:
  // 1. `not.toHaveText('0')` was vacuous — the badge renders 'Cart' (empty)
  //    or `₹N` (items), never '0', so it could not fail.
  // 2. A single click races React hydration on this heavy dev-mode page: the
  //    SSR'd button is visible but inert until listeners attach, so a
  //    pre-hydration click is silently dropped. The vacuous assertion had
  //    been masking that race all along.
  // The rupee form proves the click mutated the cart store and the
  // subscribed header re-rendered; toPass retries the lost-click case.
  await expect(async () => {
    await page.locator('[data-testid="add-to-cart"]').first().click();
    await expect(page.locator('[data-testid="cart-count"]')).toHaveText(/^₹/, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
});
