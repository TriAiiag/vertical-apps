import { test, expect } from '@playwright/test';

test('track order page loads', async ({ page }) => {
  await page.goto('/track');
  await expect(page.locator('form')).toBeVisible();
});
