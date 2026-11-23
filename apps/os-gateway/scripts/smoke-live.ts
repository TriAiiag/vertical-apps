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

  for (const path of ["/api/orders/track/public", "/api/public/orders/track"]) {
    const response = await fetch(new URL(path + "?phone=9000000000", baseUrl));
    const body = await response.json();
    if (response.status !== 404 || body.success !== false || body.recoveryPath !== "/track" ||
        "order" in body || "orders" in body) {
      throw new Error(`${path} did not reject a legacy lookup without disclosing order data`);
    }
  }

  console.log("Live smoke checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
