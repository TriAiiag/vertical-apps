import { test, expect } from '@playwright/test';

test('order tracking works', async ({ page }) => {
  // No external mocks needed – we want to test the internal tracking API
  await page.goto('/track/order_123');
  await expect(page.locator('text=Delivered')).toBeVisible();
});
