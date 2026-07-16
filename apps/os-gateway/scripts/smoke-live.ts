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

  const health = await expectJson("/api/health");
  if (!health.ok) {
    throw new Error(`Health check is degraded: ${JSON.stringify(health)}`);
  }

  const products = await expectJson("/api/public/products");
  if (typeof products.success !== "boolean" || !Array.isArray(products.products)) {
    throw new Error(`/api/public/products returned an unexpected shape: ${JSON.stringify(products)}`);
  }

  const orderStatus = await expectJson("/api/orders/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: "9000000000" }),
  });
  if (typeof orderStatus.success !== "boolean") {
    throw new Error(`/api/orders/status returned an unexpected shape: ${JSON.stringify(orderStatus)}`);
  }

  console.log("Live smoke checks passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});

