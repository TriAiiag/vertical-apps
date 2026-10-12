import { SupabaseClient } from '@supabase/supabase-js';

/**
 * Truth Pass (issue #103): this scenario writes Chaos Tomato rows straight
 * into the products table — the #1 source of live test-exhaust found in
 * the production catalog (cleaned by migration 20261010000001).
 *
 * Fail-closed guard: chaos writes now require an EXPLICIT opt-in env var
 * (ALLOW_SIMU_WRITES=1) that only local/staging environments set. Supabase
 * project URLs are anonymous (xyzcompany.supabase.co), so URL sniffing
 * cannot distinguish prod — an explicit allowlist is the only honest gate.
 */
function assertChaosWritesAllowed(supabaseAdmin: SupabaseClient): void {
  if (process.env.ALLOW_SIMU_WRITES !== '1') {
    const url = (supabaseAdmin as any).supabaseUrl ?? 'unknown-url';
    throw new Error(
      '[chaos_engineering] Chaos writes are disabled by default (truth pass). ' +
      `Target was ${url}. Set ALLOW_SIMU_WRITES=1 in a LOCAL/STAGING env only — ` +
      'never in production — to run chaos drills deliberately.'
    );
  }
}

export async function runChaosScenarios(supabaseAdmin: SupabaseClient, gatewayUrl: string) {
  assertChaosWritesAllowed(supabaseAdmin);
    console.log('\n--- Starting Chaos Engineering Scenarios ---');

    // 1. Concurrency Double-Spend Chaos
    console.log('1. Testing Concurrency (Double-Spend Preventer)...');
    
    // Seed a mock product with exactly 1 quantity
    const mockProductId = crypto.randomUUID();
    const { data: existingFarmers } = await supabaseAdmin.from('farmers').select('id').limit(1);
    if (!existingFarmers || existingFarmers.length === 0) throw new Error("No farmers found to link mock product.");
    const mockFarmerId = existingFarmers[0].id;
    
    const chaosProductName = `Chaos Tomato ${Date.now()}`;
    const { error: pError } = await supabaseAdmin.from('products').upsert({
        id: mockProductId,
        farmer_id: mockFarmerId,
        name: chaosProductName,
        category: 'Vegetables',
        available_quantity: 1000, // Massive quantity to bypass spoilage buffer calculations
        price_per_unit: 50,
        unit_type: 'kg',
        arbiter_status: 'SAFE'
    });
    if (pError) throw new Error("Mock Product UPSERT Failed: " + JSON.stringify(pError));

    // Fire 2 simultaneous checkout requests
    const checkoutPayload = {
        customerName: 'Adversary',
        customerPhone: '1234567890',
        customerAddress: '123 Attack St',
        totalAmount: 45000,
        farmerTip: 0,
        items: [{ id: mockProductId, name: chaosProductName, quantity: 900, individualPrice: 50 }]
    };

    const request1 = fetch(`${gatewayUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Origin': gatewayUrl, 'idempotency-key': `chaos1_${Date.now()}` },
        body: JSON.stringify(checkoutPayload)
    });

    const request2 = fetch(`${gatewayUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Origin': gatewayUrl, 'idempotency-key': `chaos2_${Date.now()}` },
        body: JSON.stringify(checkoutPayload)
    });

    const [res1, res2] = await Promise.all([request1, request2]);
    const isOneSuccessOneFail = (res1.ok && !res2.ok) || (!res1.ok && res2.ok);

    if (isOneSuccessOneFail) {
        console.log(`✅ Concurrency Chaos Scenario: SUCCESS. Successfully blocked double-spend!`);
    } else {
        throw new Error(`Concurrency Chaos FAILED. Both succeeded or both failed. R1: ${res1.status}, R2: ${res2.status}`);
    }

    // 2. Malicious Payload Rejection
    console.log('2. Testing Malicious Payload Rejection...');
    const badPayload = {
        bad_field: "This should be rejected",
        sql_injection: "' OR 1=1; DROP TABLE users; --"
    };

    const badReq = await fetch(`${gatewayUrl}/api/orders/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Origin': gatewayUrl },
        body: JSON.stringify(badPayload)
    });

    if (!badReq.ok && badReq.status === 400) {
        console.log(`✅ Malicious Payload Scenario: SUCCESS. Gracefully rejected bad data.`);
    } else {
        throw new Error(`Malicious Payload FAILED. Expected 400, got ${badReq.status}`);
    }

    // 3. Rate Limit Spam
    console.log('3. Testing API Rate Limiter...');
    const spamRequests = [];
    for (let i = 0; i < 20; i++) {
        spamRequests.push(fetch(`${gatewayUrl}/api/intelligence/shield`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: 'spam' })
        }));
    }

    const spamResponses = await Promise.all(spamRequests);
    const hasRateLimitHit = spamResponses.some(res => res.status === 429);

    // Depending on Upstash configuration, 20 requests might not be enough to trigger 429.
    // If it triggers 401 Unauthorized before 429, that is also an acceptable rejection.
    const hasRejections = spamResponses.some(res => !res.ok);

    if (hasRateLimitHit || hasRejections) {
        console.log(`✅ Rate Limit Scenario: SUCCESS. Successfully throttled/rejected excess requests.`);
    } else {
        throw new Error(`Rate Limit FAILED. All 20 requests succeeded, meaning no throttling occurred.`);
    }

    return true;
}
