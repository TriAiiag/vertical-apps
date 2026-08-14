import { test, expect } from '@playwright/test';

test('guest checkout with mocked payment', async ({ page }) => {
  // Mock only external payment provider
  await page.route('**/api/payment/razorpay/**', async (route) => {
    await route.fulfill({ status: 200, body: JSON.stringify({ status: 'captured' }) });
  });

  // Let all internal API calls (cart, orders) hit your local server
  await page.goto('/store');
  await page.click('text=Add to Cart');
  await page.click('text=Checkout');
  await page.fill('input[name="customer_name"]', 'Test User');
  await page.fill('input[name="phone"]', '9999999999');
  await page.fill('input[name="address"]', 'Test Address');
  await page.click('button[type="submit"]');
  await expect(page.locator('text=Order Placed')).toBeVisible();
});
