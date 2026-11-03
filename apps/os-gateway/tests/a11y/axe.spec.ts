// r223 (#103): fail-closed runtime accessibility scan.
//
// History: the previous a11y lane wrapped its assertions in try/catch that
// logged "Skipping…" and PASSED — unreachable pages and critical violations
// were both invisible. This spec has NO try/catch by design:
//   - page.goto throws on navigation failure   -> unreachable = FAIL
//   - HTTP >= 400 asserted explicitly          -> error pages = FAIL
//   - violations are recorded, then judged by scripts/a11y_gate.py
//     (vacuity tripwire + baseline ratchet: new critical/serious block).
//
// Hermetic via the F-9 stack: playwright.config.ts boots the wire-protocol
// Supabase mock (tests/mock-supabase-server.mjs) + `next dev`, so this suite
// is secrets-independent and deterministic. Signed-out view of each route.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Representative public + admin surface (signed-out view). Add routes here
// as coverage grows — every added route must stay green or land with a
// baseline entry + justification.
const ROUTES: ReadonlyArray<{ name: string; path: string }> = [
  { name: 'home', path: '/' },
  { name: 'store', path: '/store' },
  { name: 'track', path: '/track' },
  { name: 'login', path: '/login' },
  { name: 'about', path: '/about' },
  { name: 'farmer-community', path: '/farmer/community' },
  { name: 'contact', path: '/contact' },
  { name: 'admin', path: '/admin' },
];

const RESULTS_DIR = join(__dirname, 'results');

test.describe('axe runtime accessibility scan (fail-closed, r223)', () => {
  for (const route of ROUTES) {
    test(`a11y: ${route.name} (${route.path})`, async ({ page }) => {
      const response = await page.goto(route.path);
      expect(response, `navigation to ${route.path} must return a response`).not.toBeNull();
      expect(
        response!.status(),
        `${route.path} must not serve an error page`,
      ).toBeLessThan(400);

      const results = await new AxeBuilder({ page }).analyze();

      mkdirSync(RESULTS_DIR, { recursive: true });
      writeFileSync(
        join(RESULTS_DIR, `${route.name}.json`),
        JSON.stringify(
          {
            route: route.path,
            name: route.name,
            status: response!.status(),
            violations: results.violations.map((v) => ({
              id: v.id,
              impact: v.impact ?? null,
              help: v.help,
              nodes: v.nodes.length,
              selectors: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
            })),
            incomplete: results.incomplete.length,
            passes: results.passes.length,
          },
          null,
          2,
        ),
      );
    });
  }
});
