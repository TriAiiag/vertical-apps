/**
 * L2 PERSONA SUITE — rural-network end-user simulation (r225, issue #103).
 *
 * WHAT THIS TIER IS (charter §11, ladder position L2)
 *   The owner question "can we simulate the end user?" answered with code:
 *   Playwright journeys run as a mid-range Android device (Pixel 5) on the
 *   degraded networks our actual users carry, against the same F-9 hermetic
 *   stack as tests/smoke/ (wire-protocol Supabase mock + next dev). Every
 *   journey asserts USER-VISIBLE truth (bilingual copy, disabled buttons,
 *   order numbers), never implementation internals.
 *
 * PERSONAS (CDP network emulation — affects localhost too, which is the
 * point: the page pays the same transfer cost the farmer's phone pays)
 *   rural-2g : 30 kbps down / 10 kbps up / 400 ms RTT  — rural Telangana Edge
 *   slow-3g  : 400 kbps down / 100 kbps up / 250 ms RTT — congested 3G
 *
 * HONEST SCOPE (what this tier does NOT claim — do not "fix" by deleting)
 *   - Cold page load under rural-2g is NOT tested: `next dev` serves a
 *     multi-MB unminified bundle, so a full 2G cold load costs minutes and
 *     measures the dev harness, not the product. The prod-build cold-load
 *     budget is a named follow-up (needs a build+start lane). What IS
 *     tested: the full money journey when the network DEGRADES to 2G
 *     mid-session — the documented rural reality (3G browse, Edge checkout).
 *   - Auth flows, real FCM, real WhatsApp: out of scope (tier-L5/owner).
 *   - The SW navigation-fallback gap (offline.html is precached but NOT
 *     served for navigation requests — the fetch handler only allowlists
 *     /api/public/products) is a KNOWN FINDING, deliberately asserted only
 *     at the API-cache layer here; see the r225 receipt.
 *
 * BUDGETS = ratchets (a11y-lane discipline): honest measurements with
 * margin, may only shrink. Provenance recorded per constant.
 */

import { test, expect, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';

// ─── Personas ────────────────────────────────────────────────────────────

const PERSONAS = {
  'rural-2g': { latency: 400, download: 30_000, upload: 10_000 },
  'slow-3g': { latency: 250, download: 400_000, upload: 100_000 },
} as const;

type PersonaName = keyof typeof PERSONAS;

type CdpSession = Awaited<ReturnType<BrowserContext['newCDPSession']>>;

/**
 * Budgets (ratchets — shrink only). Provenance: first hermetic local run
 * on this branch (r225, Pixel 5 emulation, dev-mode server): P1 cold-3G
 * storefront is compile-dominated on first hit; P2 2G interactions are
 * single-digit seconds once compiled. Margins below are deliberately wide
 * so CI runner variance cannot flake the gate; tighten when the
 * prod-build lane exists, not before.
 */
const BUDGETS = {
  storefrontVisibleSlow3gMs: 90_000,
  codJourney2gMs: 120_000,
} as const;

/** Mock RPC order UUID (mock-supabase-server.mjs) — the hermetic oracle. */
const MOCK_ORDER_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

// ─── Helpers ─────────────────────────────────────────────────────────────

async function personaContext(browser: Browser, persona?: PersonaName): Promise<{ context: BrowserContext; cdp: CdpSession | null; page: Page }> {
  const context = await browser.newContext({ ...devices['Pixel 5'] });
  if (!persona) return { context, cdp: null, page: await context.newPage() };
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await applyPersona(cdp, persona);
  return { context, cdp, page };
}

async function applyPersona(cdp: CdpSession, persona: PersonaName) {
  const p = PERSONAS[persona];
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: p.latency,
    downloadThroughput: p.download,
    uploadThroughput: p.upload,
  });
}

/** The money journey up to (not incl.) placing the order. Mobile + optional mid-session throttle. */
async function journeyToDetails(page: Page, opts: { throttleAfterLoad?: PersonaName; cdp?: CdpSession | null } = {}) {
  await page.goto('/store');
  await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 60_000 });

  // Degrade mid-session (the rural reality this tier exists for).
  if (opts.throttleAfterLoad && opts.cdp) {
    await applyPersona(opts.cdp, opts.throttleAfterLoad);
  }

  // Add to cart — hydration race under slow networks: retry the lost-click
  // case (same discipline as the F-9 smoke oracle; under 2G hydration takes
  // many seconds longer).
  await expect(async () => {
    await page.locator('[data-testid="add-to-cart"]').first().click();
    await expect(page.locator('[data-testid="cart-count"]')).toHaveText(/^₹/, { timeout: 10_000 });
  }).toPass({ timeout: 60_000 });

  // One tap adds 0.25 kg of fixture turmeric (₹62.50) — below the ₹100
  // minimum, and Playwright's click() waits for ENABLED, so the journey
  // would hang on the disabled Proceed button. One increment (0.50 kg =
  // ₹125.00) clears the minimum for every downstream journey.
  await page.getByRole('button', { name: /^Increase .* quantity$/i }).first().click();
  await expect(page.locator('[data-testid="cart-count"]')).toHaveText(/^₹125/, { timeout: 10_000 });

  // Open the drawer.
  await page.locator('[data-testid="cart-count"]').click();
  await expect(page.getByText('షాపింగ్ కార్ట్ / Shopping Cart')).toBeVisible({ timeout: 20_000 });

  // Proceed to checkout (fixture turmeric ₹250 clears the ₹100 minimum).
  await page.getByRole('button', { name: /Proceed to Checkout/i }).click();
  await expect(page.getByText('డెలివరీ వివరాలు / Delivery Details')).toBeVisible({ timeout: 20_000 });

  // Fill the guest COD form.
  await page.getByPlaceholder('Enter your full name').fill('Lakshmi Devi');
  await page.getByPlaceholder('9876543210').fill('9876543210');
  await page.getByPlaceholder('Flat/House No, Street, Area, City, PIN').fill('2-14, Main Road, Kondapur, Telangana 501301');
}

// ─── Journeys ────────────────────────────────────────────────────────────

test.describe('L2 persona: rural networks', () => {
  test('P1 [slow-3g] storefront catalog renders within budget on a mobile device', async ({ browser }) => {
    test.setTimeout(180_000);
    const { context, page } = await personaContext(browser, 'slow-3g');
    try {
      const t0 = Date.now();
      await page.goto('/store');
      await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 120_000 });
      const elapsed = Date.now() - t0;
      // Report + ratchet. First hit pays dev-compile; the budget covers it.
      console.log(`[persona] P1 storefront visible under slow-3g in ${elapsed}ms (budget ${BUDGETS.storefrontVisibleSlow3gMs}ms)`);
      expect(elapsed, `storefront budget (ratchet): ${elapsed}ms > ${BUDGETS.storefrontVisibleSlow3gMs}ms`).toBeLessThan(BUDGETS.storefrontVisibleSlow3gMs);
    } finally {
      await context.close();
    }
  });

  test('P2 [rural-2g] guest COD checkout completes end-to-end', async ({ browser }) => {
    test.setTimeout(240_000);
    const { context, page, cdp } = await personaContext(browser);
    try {
      const t0 = Date.now();
      await journeyToDetails(page, { throttleAfterLoad: 'rural-2g', cdp });

      // Bilingual money-path copy is part of the journey's truth (the
      // Telugu-first non-negotiable): the button label carries both.
      const placeBtn = page.getByRole('button', { name: /Place Order/i });
      await expect(placeBtn).toBeVisible({ timeout: 20_000 });
      await expect(placeBtn).toContainText('ఆర్డర్ చేయండి');
      await placeBtn.click();

      // Confirmation step: bilingual headline + the MOCK RPC's order UUID +
      // the server-verified total (₹125.00 for 0.50 kg fixture turmeric).
      await expect(page.getByText('ఆర్డర్ పూర్తయింది! (Order Placed!)')).toBeVisible({ timeout: BUDGETS.codJourney2gMs });
      await expect(page.getByText(MOCK_ORDER_ID)).toBeVisible({ timeout: 10_000 });
      await expect(page.getByText('₹125.00')).toBeVisible({ timeout: 10_000 });

      const elapsed = Date.now() - t0;
      console.log(`[persona] P2 COD journey (2G segment) completed in ${elapsed}ms total`);
    } finally {
      await context.close();
    }
  });

  test('P3 [offline] place-order is disabled with honest offline copy', async ({ browser }) => {
    test.setTimeout(180_000);
    const { context, page } = await personaContext(browser);
    try {
      await journeyToDetails(page);
      await context.setOffline(true);

      // useOnlineStatus reacts to the offline event; the button must go
      // disabled with honest "reconnect" copy — the money-safety guarantee:
      // no order can be half-placed while offline.
      const placeBtn = page.getByRole('button', { name: /Offline|Reconnect/i });
      await expect(placeBtn).toBeVisible({ timeout: 20_000 });
      await expect(placeBtn).toBeDisabled();
      await expect(placeBtn).toContainText('Offline — Reconnect to Order');

      // And the drawer keeps the user's cart and form (nothing lost).
      await expect(page.getByText('డెలివరీ వివరాలు / Delivery Details')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('P4 [reload] cart survives a page reload (localStorage persist)', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await personaContext(browser);
    try {
      await page.goto('/store');
      await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 60_000 });
      await expect(async () => {
        await page.locator('[data-testid="add-to-cart"]').first().click();
        await expect(page.locator('[data-testid="cart-count"]')).toHaveText(/^₹/, { timeout: 10_000 });
      }).toPass({ timeout: 60_000 });

      await page.reload();
      await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 60_000 });
      // Zustand persist rehydrates the badge after hydration.
      await expect(page.locator('[data-testid="cart-count"]')).toHaveText(/^₹/, { timeout: 30_000 });
    } finally {
      await context.close();
    }
  });

  test('P5 [offline] service-worker catalog cache answers while offline', async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page } = await personaContext(browser);
    try {
      // First load: SW registers. The page itself is not yet controlled.
      await page.goto('/store');
      await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 60_000 });
      await page.evaluate(() => navigator.serviceWorker.ready);

      // Reload: now controlled. The SW's stale-while-revalidate allowlist
      // caches /api/public/products PER EXACT URL (query string included) —
      // so the probe warms its own cache key while online, then goes
      // offline and asks again. This tests the real promise: a URL the
      // farmer already loaded keeps answering when the network drops.
      await page.reload();
      await expect(page.locator('[data-testid="product-grid"]')).toBeVisible({ timeout: 60_000 });
      const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
      expect(controlled, 'page must be SW-controlled after reload').toBe(true);

      const PROBE_URL = '/api/public/products?limit=10';
      const warm = await page.evaluate(async (url) => {
        const r = await fetch(url);
        return r.status;
      }, PROBE_URL);
      expect(warm, 'warm-up fetch must succeed online').toBe(200);

      // Offline: the same URL must answer from the SW cache
      // (stale-while-revalidate fallback path) — the offline-first promise.
      await context.setOffline(true);
      const probe = await page.evaluate(async (url) => {
        const r = await fetch(url);
        return { status: r.status, cache: r.headers.get('x-sw-cache') };
      }, PROBE_URL);
      expect(probe.status, 'catalog served from SW cache while offline').toBe(200);
      // KNOWN-GAP note: navigation requests get NO SW fallback (offline.html
      // is precached but unreachable) — asserted at API layer only; filed
      // as a finding in the r225 receipt.
      console.log(`[persona] P5 offline catalog probe: status=${probe.status} x-sw-cache=${probe.cache}`);
    } finally {
      await context.close();
    }
  });
});
