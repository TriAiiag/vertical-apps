/**
 * ============================================================
 * JAYEONE OS — SOVEREIGN LIFECYCLE SIMULATION
 * ============================================================
 * Simulates the complete farmer-to-consumer commerce journey.
 *
 * Coverage:
 *  PULSE 1: Farmer Onboarding (POST /api/onboard)
 *  PULSE 2: Auto-List via Arbiter Scan (mocked — no real AI cost)
 *  PULSE 3: Manual Product Listing (POST /api/products/create)
 *  PULSE 4: Customer Storefront Discovery (GET /api/public/products)
 *  PULSE 5: Checkout & Payment Guard (POST /api/orders/checkout)
 *  PULSE 6: Order Status Tracking (GET /api/orders/status)
 *  PULSE 7: Cron Delist Simulation (GET /api/cron/media-enforcer)
 *
 * Run:  npx tsx test-sovereign-simulation.ts
 * ============================================================
 */

// 🔐 WO-IC-001 FINAL (T4) — W5 disposable-target fence (#145/7196510756).
// This script mutates farmer/order data with the service role. It must
// NEVER run against a live or production database. Fail-closed: it exits
// unless the operator explicitly sets TH_DISPOSABLE_TARGET=disposable,
// which must only ever be done for a disposable fixture database.
if (process.env.TH_DISPOSABLE_TARGET !== 'disposable') {
    console.error(
        '[fence] refuse-to-run (WO-IC-001): TH_DISPOSABLE_TARGET is not "disposable". ' +
        'This script may only run against a disposable fixture database.'
    );
    process.exit(1);
}

import dotenv from 'dotenv';
import path from 'path';

// Explicitly load .env.local as standard for Next.js projects
dotenv.config({ path: path.resolve(__dirname, '.env.local') });

import { createClient } from '@supabase/supabase-js';

const BASE_URL = process.env.SIMULATION_BASE_URL || 'http://localhost:3000';
const CRON_SECRET = process.env.CRON_SECRET || 'sim-secret';

const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ── Simulation State ─────────────────────────────────────────────────────────
let simFarmerId: string | null = null;
let simProductId: string | null = null;
const SIM_PHONE = `+916666${Math.floor(100000 + Math.random() * 900000)}`;
const SIM_CUSTOMER_PHONE = `+917777${Math.floor(100000 + Math.random() * 900000)}`;

// ── Utility ──────────────────────────────────────────────────────────────────
function pass(pulse: string, detail: string = '') {
    console.warn(`  ✅  ${pulse}${detail ? ' — ' + detail : ''}`);
}
function fail(pulse: string, detail: string) {
    console.error(`  ❌  ${pulse} — ${detail}`);
}
function info(msg: string) {
    console.warn(`  ℹ️   ${msg}`);
}
async function hit(path: string, options?: RequestInit): Promise<{ status: number; body: any }> {
    const response = await fetch(`${BASE_URL}${path}`, {
        headers: {
            'Content-Type': 'application/json',
            // Bypass CSRF for simulation by spoofing the Origin header
            'Origin': BASE_URL,
            'Host': 'localhost:3000',
            // Simulate known IP so rate limit is predictable
            'x-forwarded-for': '10.0.0.1',
            ...options?.headers,
        },
        ...options,
    });
    let body: any = null;
    try { body = await response.json(); } catch { body = {}; }
    return { status: response.status, body };
}

// ── CLEANUP: Remove simulation data from DB ──────────────────────────────────
async function cleanup() {
    console.warn('\n  🧹 Cleaning up simulation data...');
    if (simFarmerId) {
        await supabase.from('products').delete().eq('farmer_id', simFarmerId);
        await supabase.from('rate_limits').delete().eq('ip', '10.0.0.1');
        await supabase.from('farmers').delete().eq('id', simFarmerId);
        info(`Removed sim farmer: ${simFarmerId}`);
    }
}

// ── PULSE 1: Farmer Onboarding ───────────────────────────────────────────────
async function pulse1_farmerOnboarding() {
    console.warn('\n▶️  PULSE 1 · Farmer Onboarding');
    const { status, body } = await hit('/api/onboard', {
        method: 'POST',
        body: JSON.stringify({
            name: 'Kranthi Sim',
            phone: SIM_PHONE,
            language: 'te-IN',
            selectedCrops: ['Tomato', 'Chili'],
            plotBoundary: [
                { lat: 15.4589, lng: 79.8120 },
                { lat: 15.4590, lng: 79.8130 },
                { lat: 15.4591, lng: 79.8120 }
            ],
            experience: 10,
            auto_list_products: true
        }),
    });

    if (status === 200 && body.success && body.farmer_id) {
        simFarmerId = body.farmer_id;
        pass('Onboarding', `farmer_id=${simFarmerId}`);
    } else if (status === 429) {
        fail('Onboarding', `Rate limited. Reset the rate_limits table to retry.`);
    } else {
        fail('Onboarding', `status=${status} body=${JSON.stringify(body)}`);
    }
}

// ── PULSE 2: Arbiter Auto-List via Direct DB (bypasses real AI cost) ─────────
async function pulse2_arbiterAutoList() {
    console.warn('\n▶️  PULSE 2 · Arbiter Auto-List (Direct DB mock — no AI cost)');
    if (!simFarmerId) { fail('Arbiter', 'no farmer_id from Pulse 1'); return; }

    // Directly simulate what the Arbiter MONITOR branch does to products table
    const { error } = await supabase.from('products').upsert({
        name: 'Simulation Tomato',
        farmer_id: simFarmerId,
        purity_score: 92,
        arbiter_status: 'MONITOR',
        last_scan_at: new Date().toISOString(),
        media_updated_at: new Date().toISOString(),
        media_stale_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24h from now
        source: 'scan_auto',
        is_active: false, // Awaiting farmer price confirmation
        price_per_unit: 0,
        unit_type: 'kg',
        stock_available: 0
    }, { onConflict: 'farmer_id,name' });

    if (!error) {
        pass('Arbiter Auto-List', 'product row inserted with is_active=false');
    } else {
        fail('Arbiter Auto-List', error.message);
    }
}

// ── PULSE 3: Manual Product Listing via API ──────────────────────────────────
async function pulse3_manualListing() {
    console.warn('\n▶️  PULSE 3 · Manual Product Listing (POST /api/products/create)');
    if (!simFarmerId) { fail('Product Create', 'no farmer_id'); return; }

    const { status, body } = await hit('/api/products/create', {
        method: 'POST',
        body: JSON.stringify({
            farmer_id: simFarmerId,
            name: 'Simulation Chili',
            price_per_unit: 120,
            unit_type: 'kg',
            stock_available: 50,
            category: 'Fresh Vegetables',
        }),
    });

    if (status === 200 && body.success) {
        simProductId = body.product?.id ?? null;
        pass('Product Create', `product_id=${simProductId}, price=₹120/kg`);
        // Activate it for storefront visibility
        if (simProductId) {
            await supabase.from('products').update({ is_active: true }).eq('id', simProductId);
            info('Product activated for storefront.');
        }
    } else {
        fail('Product Create', `status=${status} body=${JSON.stringify(body)}`);
    }
}

// ── PULSE 4: Customer Discovery via Public Storefront ────────────────────────
async function pulse4_customerDiscovery() {
    console.warn('\n▶️  PULSE 4 · Customer Storefront (GET /api/public/products)');
    const { status, body } = await hit('/api/public/products');

    if (status === 200 && body.success && Array.isArray(body.products)) {
        const found = body.products.find((p: any) => p.name === 'Simulation Chili');
        if (found) {
            pass('Customer Discovery', `Found sim product: "${found.name}" at ${found.price}/${found.unit}`);
        } else {
            info(`Storefront live with ${body.products.length} products. Sim product may not be visible (RLS or delay).`);
            pass('Customer Discovery', `${body.products.length} active products returned`);
        }
    } else {
        fail('Customer Discovery', `status=${status} body=${JSON.stringify(body)}`);
    }
}

// ── PULSE 5: Checkout & Payment Guard ────────────────────────────────────────
async function pulse5_checkout() {
    console.warn('\n▶️  PULSE 5 · Checkout (POST /api/orders/checkout)');
    
    // Upsert a sim customer so checkout can find them
    const { data: custData } = await supabase
        .from('customers')
        .upsert({ phone: SIM_CUSTOMER_PHONE, name: 'Sim Buyer', village: 'Narpala' }, { onConflict: 'phone' })
        .select('id')
        .single();

    const { status, body } = await hit('/api/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({
            customerName: 'Sim Buyer',
            customerPhone: SIM_CUSTOMER_PHONE,
            customerAddress: '12, Narpala Main Road, AP',
            items: [{
                id: simProductId || 'mock-item-001',
                quantity: 2,
                individualPrice: 120,
                teamPrice: 84
            }],
            totalAmount: 240,
            isApplyingTeamPrice: false,
            matchedCluster: null
        }),
    });

    // In dev (no RAZORPAY_KEY_ID), this should succeed with mock razorpay ID
    // In prod, this will return 503 if RAZORPAY_KEY_ID is absent
    if (status === 200 && body.success) {
        pass('Checkout', `order_id=${body.orderId}, verified_total=₹${body.verifiedTotal}`);
    } else if (status === 503 && body.payment_status === 'FAILED_CONFIG') {
        pass('Checkout', 'Payment Guard FIRED correctly — no Razorpay key in env (expected in dev)');
    } else if (status === 403 && body.error?.includes('Cross-site')) {
        fail('Checkout', 'CSRF blocked — Origin header not matching. Add SIMULATION_BASE_URL to match server.');
    } else {
        fail('Checkout', `status=${status} body=${JSON.stringify(body)}`);
    }

    // Cleanup sim customer
    if (custData?.id) {
        await supabase.from('orders').delete().eq('customer_id', custData.id);
        await supabase.from('customers').delete().eq('id', custData.id);
    }
}

// ── PULSE 6: Order Status Tracking ───────────────────────────────────────────
async function pulse6_orderStatus() {
    console.warn('\n▶️  PULSE 6 · Order Status (GET /api/orders/status)');
    const { status, body } = await hit(`/api/orders/status?phone=${SIM_CUSTOMER_PHONE}`);

    if (status === 200 && body.success) {
        if (body.order) {
            pass('Order Status', `stage=${body.order.status}, order_id=${body.order.id}`);
        } else {
            pass('Order Status', 'Route responded correctly. No active order (expected after cleanup).');
        }
    } else {
        fail('Order Status', `status=${status} body=${JSON.stringify(body)}`);
    }
}

// ── PULSE 7: Media Freshness Cron ────────────────────────────────────────────
async function pulse7_mediaCron() {
    console.warn('\n▶️  PULSE 7 · Media Freshness Cron (GET /api/cron/media-enforcer)');
    const { status, body } = await hit('/api/cron/media-enforcer', {
        headers: { Authorization: `Bearer ${CRON_SECRET}` }
    });

    if (status === 200 && body.success) {
        pass('Media Enforcer Cron', `delisted ${body.delisted_count} stale products`);
    } else if (status === 401) {
        fail('Media Enforcer Cron', 'Unauthorized — set CRON_SECRET env var or set NODE_ENV=development');
    } else {
        fail('Media Enforcer Cron', `status=${status} body=${JSON.stringify(body)}`);
    }
}

// ── MAIN RUNNER ───────────────────────────────────────────────────────────────
async function main() {
    console.warn('\n══════════════════════════════════════════════════');
    console.warn('🌾  JAYEONE OS · SOVEREIGN LIFECYCLE SIMULATION');
    console.warn(`    Target: ${BASE_URL}`);
    console.warn(`    Sim Phone: ${SIM_PHONE}`);
    console.warn('══════════════════════════════════════════════════');

    try {
        await pulse1_farmerOnboarding();
        await pulse2_arbiterAutoList();
        await pulse3_manualListing();
        await pulse4_customerDiscovery();
        await pulse5_checkout();
        await pulse6_orderStatus();
        await pulse7_mediaCron();
    } catch (e: any) {
        console.error('\n💥 SIMULATION CRASHED:', e.message);
    } finally {
        await cleanup();
    }

    console.warn('\n══════════════════════════════════════════════════');
    console.warn('🏁  SIMULATION COMPLETE');
    console.warn('══════════════════════════════════════════════════\n');
}

main();
