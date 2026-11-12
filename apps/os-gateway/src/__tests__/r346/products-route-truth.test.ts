/**
 * R346 Batch A (T4 trust pass) — red-first DTO tests for the public
 * products API route (/api/public/products).
 *
 * WHY THIS FILE EXISTS: R345 findings A1/K7 — the route relabels the
 * products.purity_score (which stores Math.round(arbiter confidence)) as
 * `verifyScore` and maps arbiter_status SAFE to the string "Verified
 * Clean", which the Customer SPA's TrustBadge then renders as
 * "VERIFIED CLEAN · 92%" — a classification confidence presented as a
 * cleanliness certification.
 *
 * The fix (Chair R346 §2A): field renamed to `aiConfidence`, status strings
 * relabeled to a clearly limited AI-scan assessment, nulls stay null.
 * Public contract change is deliberate: `verifyScore` is REMOVED (the name
 * itself misleads) and the only in-repo consumer (ProductCard/TrustBadge)
 * is updated in the same commit. `locationVerified` is NOT touched here —
 * it is P1 finding E, excluded from Batch A by the Chair's priority
 * resolution.
 *
 * Method: real route handler, Supabase admin module-mocked at the RPC seam
 * (the repo's established w1 pattern), rate-limit and IP identity mocked
 * off.
 *
 * Fail-on-pristine: at fe9940a9 the route returns verifyScore and
 * "Verified Clean" — every assertion below fails. RED.
 */

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

let rpcRows: Array<Record<string, unknown>>;

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        rpc: async () => ({ data: rpcRows, error: null }),
        from: () => ({ insert: async () => ({ error: null }) }),
    }),
}));

jest.mock('@/lib/security/rate-limit', () => ({
    checkRateLimitDetailed: async () => ({ rateLimited: false, retryAfterMs: 0 }),
}));

jest.mock('@/lib/security/ip-utils', () => ({
    getClientIP: () => '203.0.113.7',
}));

import { GET } from '@/app/api/public/products/route';
import { NextRequest } from 'next/server';

function req(): NextRequest {
    return new NextRequest('https://mock.com/api/public/products');
}

async function productsFor(): Promise<Array<Record<string, any>>> {
    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.success).toBe(true);
    return body.products as Array<Record<string, any>>;
}

function row(over: Record<string, unknown>): Record<string, unknown> {
    return {
        id: '123e4567-e89b-42d3-a456-426614174000',
        name: 'Mock Tomato',
        name_telugu: null,
        price_per_unit: 5000,
        unit: 'kg',
        image: null,
        last_scan_at: null,
        arbiter_status: 'SAFE',
        category: 'Vegetables',
        acoustic_note: null,
        last_decision_id: null,
        available_quantity: 10,
        created_at: '2026-11-10T09:33:27.100000+00:00',
        farmers: { id: 'f-1', name: 'Mock Farmer' },
        arbiter_decisions: null,
        ...over,
    };
}

describe('R346 A — products route DTO truthfulness', () => {
    it('exposes purity_score as aiConfidence and drops verifyScore', async () => {
        rpcRows = [row({ purity_score: 92 })];
        const products = await productsFor();
        expect(products[0].aiConfidence).toBe(92);
        expect(products[0].verifyScore).toBeUndefined();
    });

    it('never maps arbiter_status SAFE to "Verified Clean"', async () => {
        rpcRows = [
            row({ arbiter_status: 'SAFE', purity_score: 92 }),
            row({ arbiter_status: 'MONITOR', purity_score: 81 }),
            row({ arbiter_status: null, purity_score: null }),
        ];
        const products = await productsFor();
        expect(products[0].status).toBe('AI Scan: Clear');
        expect(products[1].status).toBe('AI Scan: Monitor');
        expect(products[2].status).toBe('Awaiting Scan');
        for (const p of products) {
            expect(p.status).not.toContain('Verified Clean');
        }
    });

    it('keeps missing confidence null — no fabricated default', async () => {
        rpcRows = [row({ arbiter_status: null, purity_score: null })];
        const products = await productsFor();
        expect(products[0].aiConfidence).toBeNull();
        expect(products[0].status).toBe('Awaiting Scan');
    });

    it('surfaces a confidence-bearing unscanned row as AI Assessed, not certified', async () => {
        rpcRows = [row({ arbiter_status: null, purity_score: 64 })];
        const products = await productsFor();
        expect(products[0].status).toBe('AI Assessed');
        expect(products[0].aiConfidence).toBe(64);
    });
});
