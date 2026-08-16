import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/ai/anthropic-proxy', async (route) => {
    await route.fulfill({ status: 200, body: JSON.stringify({ summary: "E2E MOCK" }) });
  });
});

test('track order page loads', async ({ page }) => {
  await page.goto('/track');
  await expect(page.locator('form')).toBeVisible();
});
