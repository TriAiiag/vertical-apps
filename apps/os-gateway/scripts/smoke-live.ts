const baseUrl = process.env.GATEWAY_BASE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

async function expectJson(path: string, init?: RequestInit) {
  const response = await fetch(new URL(path, baseUrl), init);
  const body = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(`${path} failed with ${response.status}: ${JSON.stringify(body)}`);
  }

  return body;
}

async function run() {
  console.log(`Running live smoke checks against ${baseUrl}`);

  // F17 fix: /api/health returns 204 No Content on success — expectJson()
  // yields null for empty bodies, so `health.ok` crashed the monitor (TypeError).
  const health = await expectJson("/api/health");
  if (health && health.ok === false) {
    throw new Error(`Health check is degraded: ${JSON.stringify(health)}`);
  }

  const products = await expectJson("/api/public/products");
  if (typeof products.success !== "boolean" || !Array.isArray(products.products)) {
    throw new Error(`/api/public/products returned an unexpected shape: ${JSON.stringify(products)}`);
  }

  // F17 fix (part 2): /api/orders/status requires a customer session (route-level
  // guard), so the unauthenticated monitor must probe the designed-public
  // tracking endpoint instead.
  const trackPublic = await expectJson("/api/orders/track/public?phone=9000000000");
  if (typeof trackPublic.success !== "boolean" || !Array.isArray(trackPublic.orders)) {
    throw new Error(`/api/orders/track/public returned an unexpected shape: ${JSON.stringify(trackPublic)}`);
  }

  console.log("Live smoke checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});

