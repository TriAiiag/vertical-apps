// F-9 (r220, issue #103): hermetic e2e Supabase mock.
//
// WHY THIS FILE EXISTS
//   CI run #395 (PR #120) failed structurally: the e2e job's Supabase
//   Actions secrets were empty, the workflow's placeholder fallbacks made
//   the /store SSR catalog fetch fail, and the page rendered the honest
//   `empty-store` state instead of `product-grid` — so both checkout smoke
//   tests could never pass, on any PR, until the owner restored secrets.
//   "Green" silently meant "real DB reachable + >=1 active product row".
//
//   The catalog fetch is SERVER-SIDE (async Server Component ->
//   getSupabaseServerAdmin()), so Playwright's page.route() cannot
//   intercept it. Instead, playwright.config.ts points the dev server's
//   NEXT_PUBLIC_SUPABASE_URL at this wire-protocol PostgREST mock:
//   supabase-js's real request/response parsing stays in the loop, only
//   the network endpoint is swapped. Zero dependencies, no app-code changes.
//
// SCOPE (be honest about what is and is not covered)
//   Covered: the SSR REST surface + same-origin /api/* routes that proxy
//   to the admin client (products select, farmers .single(), RPCs).
//   NOT covered: browser-originated supabase-js calls — the app's CSP
//   (next.config.ts connect-src 'self' https://*.supabase.co ...) blocks
//   cross-origin calls to this mock in the browser. The mock still sends
//   CORS headers so future CSP-adjusted tests can opt in. Auth flows are
//   out of scope for the smoke tier (mock answers /auth/v1/* with 401).
//
// PORT: 54399. NOT 54321 — that is the local `supabase start` API gateway
//   (supabase/config.toml) and must never be squatted on. This entry must
//   NOT set reuseExistingServer: a zombie mock has to fail loudly, never
//   be silently reused.
//
// LOCAL-DEV NOTES (CI is unaffected: fresh runner, fresh checkout)
//   - webServer.env spreads process.env FIRST, so these mock values
//     shadow any real .env.local Supabase vars for Playwright runs.
//   - A dev server already listening on :3000 is reused WITHOUT the mock
//     env (reuseExistingServer: !CI) — stop it for a hermetic local run.
//   - If results look impossible after switching envs, `rm -rf .next`
//     (dev-compile inlines NEXT_PUBLIC_* into client chunks).
//
// KEEP THIS HERMETIC: the only permitted outbound traffic is none — the
//   farmers .single() returns 406 PGRST116 so the open-meteo weather fetch
//   is never issued (page.tsx + root layout.tsx both gate on it).
import http from 'node:http';

const PORT = 54399;
const HOST = '127.0.0.1';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
  'Access-Control-Allow-Headers':
    'Accept, Content-Type, Authorization, apikey, Prefer, profile, x-supabase-api-version, x-client-info',
};

const JSON_HEADERS = { 'Content-Type': 'application/json', ...CORS_HEADERS };

// Fixture contract (load-bearing, do not casually edit):
//   - `created_at` + `id`: ProductGrid derives its keyset cursor from the
//     last SSR row (product-grid.tsx) — rows must be distinct & sortable.
//   - `farmers` is an OBJECT (many-to-one embed), not an array.
//   - `price_per_unit` is integer PAISE (products route + card divide by
//     100): 25000 = Rs 250.
//   - `image`/`video_url` null: next/image remotePatterns only allow
//     unsplash/supabase hosts; null renders the honest emoji fallback.
const now = new Date().toISOString();
const PRODUCTS = [
  {
    id: 'p-e2e-001',
    name: 'Turmeric',
    name_telugu: 'పసుపు',
    description: 'E2E fixture: laboratory-verified turmeric rhizome.',
    price_per_unit: 25000,
    unit: 'kg',
    image: null,
    purity_score: 96.5,
    market_grade: 'A',
    last_scan_at: now,
    arbiter_status: 'verified',
    is_active: true,
    category: 'spices',
    video_url: null,
    stock_available: true,
    available_quantity: 50,
    acoustic_note: null,
    last_decision_id: null,
    is_price_surged: false,
    surge_reason: null,
    created_at: '2026-11-01T10:00:00.000Z',
    farmers: { id: 'f-e2e-001', name: 'E2E Mock Farmer' },
  },
  {
    id: 'p-e2e-002',
    name: 'Moong Dal',
    name_telugu: 'పెసర పప్పు',
    description: 'E2E fixture: split green gram, machine-graded.',
    price_per_unit: 18000,
    unit: 'kg',
    image: null,
    purity_score: 94.1,
    market_grade: 'A',
    last_scan_at: now,
    arbiter_status: 'verified',
    is_active: true,
    category: 'pulses',
    video_url: null,
    stock_available: true,
    available_quantity: 80,
    acoustic_note: null,
    last_decision_id: null,
    is_price_surged: false,
    surge_reason: null,
    created_at: '2026-10-31T10:00:00.000Z',
    farmers: { id: 'f-e2e-001', name: 'E2E Mock Farmer' },
  },
];

function send(res, status, body, extra = {}) {
  res.writeHead(status, { ...JSON_HEADERS, ...extra });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
  const path = url.pathname;
  const accept = String(req.headers.accept ?? '');

  if (req.method === 'OPTIONS') {
    send(res, 204, undefined);
    return;
  }

  // Readiness probe for Playwright's webServer.url.
  if (path === '/health') {
    send(res, 200, { ok: true });
    return;
  }

  // PostgREST .single() semantics for an empty fixture set: keyed by the
  // Accept header (NOT by table name) so ANY future .single() query gets
  // the faithful shape. supabase-js surfaces this as { data: null, error },
  // which both weather call sites (store page + root layout) handle by
  // skipping the open-meteo fetch entirely.
  if (path.startsWith('/rest/v1/') && accept.includes('application/vnd.pgrst.object+json')) {
    send(res, 406, {
      code: 'PGRST116',
      message: 'JSON object requested, multiple (or no) rows returned',
      details: 'The result contains 0 rows',
      hint: null,
    });
    return;
  }

  // PostgREST HEAD + Prefer: count=exact semantics (drift log showed
  // arbiter_decisions / orders count probes on the /store render path):
  // answer with Content-Range so supabase-js count queries parse cleanly.
  if (req.method === 'HEAD' && path.startsWith('/rest/v1/')) {
    const range = path.startsWith('/rest/v1/products') ? '0-1/2' : '*/0';
    send(res, 200, undefined, { 'Content-Range': range });
    return;
  }

  if (path.startsWith('/rest/v1/products')) {
    send(res, 200, PRODUCTS);
    return;
  }

  if (path.startsWith('/rest/v1/disease_detections')) {
    // /api/public/farms -> empty map pins -> FarmLiveAndBuy empty state.
    send(res, 200, []);
    return;
  }

  // L2 (r225, issue #103): process_guest_checkout — the money-path RPC the
  // persona suite's COD journey exercises. The real function returns the
  // new order's UUID as a PostgREST scalar (text); OrderPersister then
  // slices it for the short display id and mints the receipt token from
  // the full UUID. Deterministic per-process UUID keeps the receipt
  // journey re-runnable without cleaning DB state (there is no DB).
  // Returning `[]` here (the old rpc catch-all) would make `orderId` an
  // empty ARRAY — truthy, slicing to "" — a shape lie the real DB never
  // produces. process_checkout (authenticated rail) stays on the catch-all:
  // the persona tier is guest-only, matching the SW/CSP scope notes above.
  if (path === '/rest/v1/rpc/process_guest_checkout') {
    send(res, 200, 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
    return;
  }

  if (path.startsWith('/rest/v1/rpc/')) {
    // search_products_v2 etc. return row arrays; not exercised by smoke.
    send(res, 200, []);
    return;
  }

  if (path.startsWith('/auth/v1/')) {
    // Signed-out state. Real GoTrue shape; supabase-js treats 401 as error.
    send(res, 401, { code: 401, msg: 'Invalid API key' });
    return;
  }

  if (path.startsWith('/rest/v1/')) {
    // Drift detection: log unmatched table traffic so new call sites on the
    // render path surface in CI output instead of silently getting [].
    console.error(`[mock-supabase] unmatched ${req.method} ${path} -> []`);
    send(res, 200, []);
    return;
  }

  send(res, 404, { error: `mock has no route for ${path}` });
});

// Undici (Node 20 fetch) pools keep-alive connections; outlive the default
// 5s server timeout at your peril (this repo has a documented history of
// sporadic ECONNRESET under exactly this pattern).
server.keepAliveTimeout = 60_000;
server.headersTimeout = 65_000;
server.on('clientError', (_err, socket) => socket.destroy());

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `[mock-supabase] port ${PORT} is already in use — another mock (or a local ` +
        `supabase stack) is running. Refusing to reuse it; kill the process on ${PORT}.`
    );
  } else {
    console.error(`[mock-supabase] fatal: ${err.stack ?? err}`);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.error(`[mock-supabase] hermetic PostgREST mock on http://${HOST}:${PORT}`);
});
