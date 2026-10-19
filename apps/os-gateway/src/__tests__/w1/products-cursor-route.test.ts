/**
 * W1 r168-E3 — keyset cursor round-trip regression suite (the r166/r167 P0 class).
 *
 * WHY THIS FILE EXISTS: at 9176ec0 the products route's UUID_REGEX admitted
 * only 35-char 8-4-3-4-12 shapes (group 3 `{3}` instead of `{4}`), so EVERY
 * real gen_random_uuid() cursor was 400-rejected before any DB call —
 * browse "Load More" was 100% broken (the error branch replaced the entire
 * rendered grid and "Try Again" reset into the same 400) — while all 542
 * committed jest tests stayed green, because ZERO tests referenced the
 * cursor path (chair r167 §5: the missing primitive was the oracle).
 *
 * These tests execute the REAL route handler (module-mocked at the supabase
 * admin seam; rate-limit and IP identity mocked off) and pin:
 *   1. the 400 battery — malformed cursor_id shapes, unpaired params,
 *      unparseable cursor_created_at (expectations from RFC 4122, mirrored
 *      from the out-of-band Python battery
 *      .agents/evals/fixtures/uuid_cursor_fixtures.json so the J2 and J3
 *      lanes cross-check the same external standard);
 *   2. the 200 round-trip — valid v4 and v7 cursors reach the RPC verbatim;
 *   3. microsecond fidelity (F-167-1) — a PostgREST µs-precision
 *      cursor_created_at must reach the RPC with all six fractional digits
 *      intact, NOT floored to milliseconds by an intermediate
 *      `new Date(x).toISOString()` (live-proven 4/41 silent row loss when
 *      floored on same-instant clusters);
 *   4. nextCursor re-consumption — the cursor this route emits is a shape
 *      this route accepts (the Load More contract end-to-end).
 */

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mocked-project.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'mock-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-service-key';

/** Every search_products_v2 invocation, in call order (args pinned below). */
const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        rpc: async (fn: string, args: Record<string, unknown>) => {
            rpcCalls.push({ fn, args });
            // A FULL page of 16 rows → nextCursor present; created_at carries
            // µs precision exactly as PostgREST emits it (the F-167-1 shape).
            const rows = Array.from({ length: 16 }, (_, i) => ({
                id: `123e4567-e89b-42d3-a456-4266141740${String(i).padStart(2, '0')}`,
                name: `Mock Product ${i}`,
                name_telugu: null,
                price_per_unit: 10000 + i,
                unit: 'kg',
                image: null,
                purity_score: null,
                last_scan_at: null,
                arbiter_status: 'SAFE',
                category: 'Vegetables',
                acoustic_note: null,
                last_decision_id: null,
                available_quantity: 10,
                created_at: `2026-10-17T09:33:2${7 - Math.floor(i / 10)}.${100000 + i}+00:00`,
                farmers: { id: 'f-1', name: 'Mock Farmer' },
                arbiter_decisions: null,
            }));
            return { data: rows, error: null };
        },
        // search_analytics insert (search-mode only — not exercised here, but
        // the mock must exist so the module shape is complete).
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

// RFC 4122 reference shapes (mirror: .agents/evals/fixtures/uuid_cursor_fixtures.json)
const V4 = '123e4567-e89b-42d3-a456-426614174000';
const V4_UPPER = '123E4567-E89B-42D3-A456-426614174000';
const V7 = '018f6a1c-5e3b-7c2d-9b1e-3f2a4b5c6d7e';
const TRUNC_35 = '123e4567-e89b-42d-a456-426614174000'; // 8-4-3-4-12 — the r165 bug's admitted shape
const NIL = '00000000-0000-0000-0000-000000000000';
const UNDASHED_32 = '123e4567e89b42d3a456426614174000';
const LEN_37 = '123e4567-e89b-42d3-a456-4266141740000';
const TS = '2026-10-17T09:33:27.100000+00:00';

function req(params: Record<string, string>): NextRequest {
    const qs = new URLSearchParams(params).toString();
    return new NextRequest(`http://localhost:3000/api/public/products${qs ? `?${qs}` : ''}`);
}

beforeEach(() => {
    rpcCalls.length = 0;
});

describe('W1 r168-E3 · cursor_id validation battery (the r166/r167 P0 class)', () => {
    it('accepts a standard v4 cursor — 200, RPC receives it verbatim (this exact case was the 100% outage)', async () => {
        const res = await GET(req({ cursor_created_at: TS, cursor_id: V4 }));
        expect(res.status).toBe(200);
        expect(rpcCalls).toHaveLength(1);
        expect(rpcCalls[0].fn).toBe('search_products_v2');
        expect(rpcCalls[0].args.p_cursor_id).toBe(V4);
        expect(rpcCalls[0].args.p_limit).toBe(16);
    });

    it('accepts a v4 cursor in uppercase (case-insensitive pattern)', async () => {
        const res = await GET(req({ cursor_created_at: TS, cursor_id: V4_UPPER }));
        expect(res.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_id).toBe(V4_UPPER);
    });

    it('accepts a v7 (k-sortable) cursor — the UUIDv7-ready contract (r164 C-5)', async () => {
        const res = await GET(req({ cursor_created_at: TS, cursor_id: V7 }));
        expect(res.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_id).toBe(V7);
    });

    it('rejects the 35-char group-3 truncation the r165 {3} bug admitted', async () => {
        const res = await GET(req({ cursor_created_at: TS, cursor_id: TRUNC_35 }));
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('Invalid cursor_id UUID format');
        expect(rpcCalls).toHaveLength(0); // rejected BEFORE any DB call
    });

    it('rejects nil / variant-0 / undashed-32 / 37-char / garbage cursors', async () => {
        for (const bad of [NIL, '123e4567-e89b-42d3-0456-426614174000', UNDASHED_32, LEN_37, 'not-a-uuid-at-all!!']) {
            const res = await GET(req({ cursor_created_at: TS, cursor_id: bad }));
            expect(res.status).toBe(400);
            expect((await res.json()).error).toBe('Invalid cursor_id UUID format');
        }
        expect(rpcCalls).toHaveLength(0);
    });

    it('rejects unpaired cursor params (one without the other)', async () => {
        const onlyId = await GET(req({ cursor_id: V4 }));
        expect(onlyId.status).toBe(400);
        expect((await onlyId.json()).error).toBe('Both cursor_created_at and cursor_id must be provided together');
        const onlyTs = await GET(req({ cursor_created_at: TS }));
        expect(onlyTs.status).toBe(400);
        expect(rpcCalls).toHaveLength(0);
    });

    it('rejects an unparseable cursor_created_at', async () => {
        const res = await GET(req({ cursor_created_at: 'not-a-timestamp', cursor_id: V4 }));
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('Invalid cursor_created_at timestamp format');
        expect(rpcCalls).toHaveLength(0);
    });
});

describe('W1 r168-E5 · microsecond fidelity (F-167-1): the keyset bind must not be ms-floored', () => {
    it('carries all six fractional digits of the PostgREST echo form into the RPC bind', async () => {
        const res = await GET(req({ cursor_created_at: '2026-10-17T09:33:28.123456+00:00', cursor_id: V4 }));
        expect(res.status).toBe(200);
        // NOT '2026-10-17T09:33:28.123Z' — that floor silently skipped rows
        // sharing the anchor's millisecond with µs above the floor.
        expect(rpcCalls[0].args.p_cursor_created_at).toBe('2026-10-17T09:33:28.123456Z');
    });

    it('canonicalizes a +05:30 zone form to UTC WITHOUT dropping µs (fraction invariant under zone shift)', async () => {
        const res = await GET(req({ cursor_created_at: '2026-10-17T15:03:28.123456+05:30', cursor_id: V4 }));
        expect(res.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_created_at).toBe('2026-10-17T09:33:28.123456Z');
    });

    it('pads a short fraction to six digits and zero-fills a fraction-less second', async () => {
        const half = await GET(req({ cursor_created_at: '2026-10-17T09:33:28.5Z', cursor_id: V4 }));
        expect(half.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_created_at).toBe('2026-10-17T09:33:28.500000Z');
        rpcCalls.length = 0;
        const whole = await GET(req({ cursor_created_at: '2026-10-17T09:33:28Z', cursor_id: V4 }));
        expect(whole.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_created_at).toBe('2026-10-17T09:33:28.000000Z');
    });

    it('W1 r180 (r179 Shadow B): lowercase-t ISO form keeps its microseconds (F-167-1 class for hostile/3rd-party clients)', async () => {
        // V8 parses '2026-10-17t…z' case-insensitively (ES spec), so the 400
        // gate passes — but the pre-r180 fraction regex /[T ]/ missed the
        // lowercase t, zeroed the µs, and bound the keyset up to 1s early:
        // rows in the lost window silently never delivered. The shipped UI
        // emits uppercase; this contract covers any other client.
        const res = await GET(req({ cursor_created_at: '2026-10-17t09:33:28.123456z', cursor_id: V4 }));
        expect(res.status).toBe(200);
        expect(rpcCalls[0].args.p_cursor_created_at).toBe('2026-10-17T09:33:28.123456Z');
    });
});

describe('W1 r168-E3 · nextCursor round-trip (the Load More contract end-to-end)', () => {
    it('emits a µs-precision nextCursor that this same route accepts on the next hop', async () => {
        const res = await GET(req({}));
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.success).toBe(true);
        expect(body.hasMore).toBe(true);
        expect(body.nextCursor).toBeTruthy();
        // The emitted cursor_id is a well-formed 8-4-4-4-12 variant-1 UUID…
        expect(body.nextCursor.cursor_id).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
        );
        // …and the emitted µs-precision created_at survives its own round trip
        // (this is exactly the request product-grid.tsx sends on Load More).
        const res2 = await GET(req({
            cursor_created_at: body.nextCursor.cursor_created_at,
            cursor_id: body.nextCursor.cursor_id,
        }));
        expect(res2.status).toBe(200);
        expect(rpcCalls[1].args.p_cursor_id).toBe(body.nextCursor.cursor_id);
    });
});
