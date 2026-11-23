import { test, expect } from '@playwright/test';

test('tracking page offers recovery without a guest phone lookup form', async ({ page }) => {
    await page.goto('/track');
    await expect(page.getByText('Guest OTP recovery is unavailable.', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: /Sign in with OTP/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /My account orders/ })).toHaveAttribute('href', '/account');
    await expect(page.locator('input[type="tel"]')).toHaveCount(0);
});
