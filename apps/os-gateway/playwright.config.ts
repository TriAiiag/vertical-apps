import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  timeout: 60 * 1000,
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    navigationTimeout: 60 * 1000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // F-9 (r220): hermetic e2e — the dev server's Supabase env points at the
  // wire-protocol mock, so the suite is secrets-independent and deterministic.
  // The mock entry deliberately has NO reuseExistingServer: a zombie process
  // on its port must fail loudly, never be silently reused. Port 54399 avoids
  // the local `supabase start` gateway (config.toml reserves 54321).
  webServer: [
    {
      command: 'node tests/mock-supabase-server.mjs',
      url: 'http://127.0.0.1:54399/health',
      timeout: 30 * 1000,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 180 * 1000,
      // Spread process.env first so PATH survives and real .env.local Supabase
      // values are shadowed for Playwright-run dev servers. NOTE: this stays a
      // `next dev` flow — do not "optimize" to build+start, which would bake
      // the mock URL into the client bundle at build time.
      env: {
        ...process.env,
        NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54399',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'e2e-mock-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'e2e-mock-service-key',
      } as Record<string, string>,
    },
  ],
});
