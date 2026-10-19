/**
 * W1 r180 — fallback fail-closed contract (r179 Shadow B Move 1, P3).
 *
 * WHY THIS FILE EXISTS: the ILIKE fallback path is cursor-blind (offset-only
 * over a re-filtered base). While the search_products_v2 RPC was down, a
 * browse Load More carrying a cursor got page-0-shaped rows back, the
 * client's fresh-check found 0 new rows, setHasMore(false) fired with NO
 * error surfaced — deeper catalog rows became unreachable by ANY client
 * action for the duration of the outage (TOTAL silent truncation, not
 * view-transient). r178 flagged it; r179 Shadow B stress-verified it; this
 * suite pins the r180 fix:
 *
 *   RPC failed ∧ cursor present  → 503 (fail-closed, Retry-After set)
 *   RPC failed ∧ no cursor       → fallback still serves page 0 (by design)
 *   RPC failed ∧ search mode     → fallback still serves search (page 0 of a
 *                                  degraded corpus is honest, not truncation)
 *
 * Same module-mock seam as products-cursor-route.test.ts (supabase admin
 * mocked; rate-limit and IP identity mocked off).
 */

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
const fallbackSelects: Array<Record<string, unknown>> = [];

/** Chainable PostgREST-ish builder mock for the fallback `.from('products')` path. */
function chainable(final: { data: any[]; error: any }) {
    const chain: any = {
        select() { return chain; },
        eq() { return chain; },
        or() { return chain; },
        ilike() { return chain; },
        order() { return chain; },
        range() { return Promise.resolve(final); },
    };
    return chain;
}

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        // The RPC ALWAYS fails in this suite — that is the scenario under test.
        rpc: async (fn: string, args: Record<string, unknown>) => {
            rpcCalls.push({ fn, args });
            return { data: null, error: { message: 'simulated RPC outage (PGRST202)', code: 'PGRST202' } };
        },
        from: (table: string) => {
            // search_analytics: fire-and-forget insert in search mode — must
            // exist on the mock or the route's void-insert throws (the exact
            // 500 my first run produced; the route treats it as non-fatal
            // only if the promise resolves).
            if (table === 'search_analytics') {
                return { insert: async () => ({ error: null }) };
            }
            fallbackSelects.push({ table });
            return chainable({
                data: [{
                    id: '123e4567-e89b-42d3-a456-426614174099',
                    name: 'Fallback Row 0',
                    name_telugu: null,
                    price_per_unit: 5000,
                    unit: 'kg',
                    image: null,
                    purity_score: null,
                    last_scan_at: null,
                    arbiter_status: 'SAFE',
                    category: 'Vegetables',
                    acoustic_note: null,
                    last_decision_id: null,
                    available_quantity: 10,
                    created_at: '2026-10-17T09:33:27.100000+00:00',
                    farmers: { id: 'f-1', name: 'Mock Farmer' },
                    arbiter_decisions: null,
                }],
                error: null,
            });
        },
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

const V4 = '123e4567-e89b-42d3-a456-426614174000';
const TS = '2026-10-17T09:33:27.100000+00:00';

function req(params: Record<string, string>): NextRequest {
    const qs = new URLSearchParams(params).toString();
    return new NextRequest(`http://localhost:3000/api/public/products${qs ? `?${qs}` : ''}`);
}

beforeEach(() => {
    rpcCalls.length = 0;
    fallbackSelects.length = 0;
});

describe('W1 r180 · fallback fail-closed (cursor present ∧ RPC down)', () => {
    it('browse Load More with a cursor during an RPC outage → 503, NOT silent truncation', async () => {
        const res = await GET(req({ cursor_created_at: TS, cursor_id: V4 }));
        expect(res.status).toBe(503);
        expect(res.headers.get('Retry-After')).toBe('5');
        expect(res.headers.get('Cache-Control')).toBe('no-store');
        const body = await res.json();
        expect(body.error).toMatch(/temporarily unavailable/i);
        // The fallback must NOT have run — no page-0 rows pasted over a
        // cursor request.
        expect(fallbackSelects).toHaveLength(0);
    });

    it('browse page 0 (no cursor) during an RPC outage → fallback serves normally (200)', async () => {
        const res = await GET(req({}));
        expect(res.status).toBe(200);
        expect(fallbackSelects).toHaveLength(1);
        const body = await res.json();
        expect(body.products).toHaveLength(1);
        expect(body.products[0].name).toBe('Fallback Row 0');
        // Degraded-path honesty: the search-path header must say fallback.
        expect(res.headers.get('X-Jayeone-Search-Path')).toBe('fallback');
    });

    it('search mode (page 0) during an RPC outage → fallback serves the tokenized ILIKE search (200)', async () => {
        const res = await GET(req({ q: 'tomato' }));
        expect(res.status).toBe(200);
        expect(fallbackSelects).toHaveLength(1);
        expect(res.headers.get('X-Jayeone-Search-Path')).toBe('fallback');
    });

    it('search mode ignores cursor params entirely — a stray cursor never triggers the 503', async () => {
        const res = await GET(req({ q: 'tomato', cursor_created_at: TS, cursor_id: V4 }));
        expect(res.status).toBe(200);
        expect(fallbackSelects).toHaveLength(1);
    });
});
