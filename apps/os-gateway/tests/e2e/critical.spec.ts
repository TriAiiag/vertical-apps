import { test, expect } from '@playwright/test';

test.describe('Critical E2E Flows', () => {
  test('1. Storefront loads correctly', async ({ page }) => {
    await page.goto('/store');
    await expect(page.getByRole('link', { name: 'Jayeone Farms' }).first()).toBeVisible();
  });

  test('2. Can navigate to the Live Farm feed', async ({ page }) => {
    await page.goto('/store/live');
    await expect(page.getByText(/Live/i).first()).toBeVisible();
  });

  test('3. Admin Dashboard Hub loads correctly', async ({ page }) => {
    // Initialize localStorage to bypass FarmerAppShell mode choice modal
    await page.goto('/store');
    await page.evaluate(() => localStorage.setItem('farmer_mode', 'dashboard'));

    await page.goto('/admin');
    
    // Handle AdminGate login with robust waiting
    const passwordInput = page.locator('input[type="password"]');
    try {
      await passwordInput.waitFor({ state: 'visible', timeout: 15000 });
      await passwordInput.fill(process.env.E2E_ADMIN_PASSWORD || '');
      await page.click('button[type="submit"]');
      await expect(passwordInput).toBeHidden({ timeout: 10000 });
    } catch (e) {
      // Login skipped (already authenticated or gate bypassed)
    }
    
    await expect(page.getByText(/Farmer Hub/i).first()).toBeVisible();
  });

  test('4. AI Training Lab is accessible', async ({ page }) => {
    // Initialize localStorage to bypass FarmerAppShell mode choice modal
    await page.goto('/store');
    await page.evaluate(() => localStorage.setItem('farmer_mode', 'dashboard'));

    await page.goto('/admin');
    
    // Handle AdminGate login with robust waiting
    const passwordInput = page.locator('input[type="password"]');
    try {
      await passwordInput.waitFor({ state: 'visible', timeout: 15000 });
      await passwordInput.fill(process.env.E2E_ADMIN_PASSWORD || '');
      await page.click('button[type="submit"]');
      await expect(passwordInput).toBeHidden({ timeout: 10000 });
    } catch (e) {
      // Login skipped (already authenticated or gate bypassed)
    }

    const trainingBtn = page.getByText('Training Lab');
    await expect(trainingBtn).toBeVisible();
    await trainingBtn.click();
    await expect(page.getByText(/Lab Sample|AI Training Lab/i).first()).toBeVisible();
  });




  test('5. Farmer Onboarding loads correctly', async ({ page }) => {
    await page.goto('/onboard');
    await expect(page.getByText(/Identity|Crops|Boundary/i).first()).toBeVisible();
  });
});

