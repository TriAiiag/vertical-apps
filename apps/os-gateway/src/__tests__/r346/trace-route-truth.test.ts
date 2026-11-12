/**
 * R346 Batch A (T4 trust pass) — red-first DTO tests for the public trace
 * API route (/api/public/trace/[decisionId]).
 *
 * WHY THIS FILE EXISTS: R345 findings C5/A3 — the route renames classifier
 * confidence to `purityScore`, derives `isGpsVerified` from coordinate
 * presence, and fabricates fallback identities ("Sovereign Farmer",
 * "Narpala Cluster") plus a grade synthesized from a confidence threshold.
 * The fix: accurate field names (aiConfidence, hasCoordinates), null for
 * absent data, grade only from the source record's trust envelope.
 *
 * Method: real route handler executed with the Supabase admin client
 * module-mocked at the seam (the repo's established w1 pattern). Public
 * contract change is deliberate and documented in the PR/receipt:
 * purityScore/isGpsVerified are REMOVED (they could not continue without
 * misleading); all in-repo callers updated in the same commit.
 *
 * Fail-on-pristine: at fe9940a9 the route emits purityScore/isGpsVerified/
 * "Sovereign Farmer"/"Narpala Cluster"/confidence-derived grade — every
 * assertion below fails. RED.
 */

let decisionFixture: Record<string, unknown>;

jest.mock('@/lib/supabase', () => ({
    getSupabaseServerAdmin: () => ({
        from: () => ({
            select: () => ({
                eq: () => ({
                    single: async () => ({ data: decisionFixture, error: null }),
                }),
            }),
        }),
    }),
}));

import { GET } from '@/app/api/public/trace/[decisionId]/route';
import { NextRequest } from 'next/server';

function req(id: string): NextRequest {
    return new NextRequest(`https://mock.com/api/public/trace/${id}`, {
        method: 'GET',
    });
}

async function bodyFor(id = '5f0e8d91-1111-4222-8333-944455556666') {
    const res = await GET(req(id), {
        params: Promise.resolve({ decisionId: id }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
}

describe('R346 C/A3 — trace route DTO truthfulness', () => {
    beforeEach(() => {
        decisionFixture = {
            id: '5f0e8d91-1111-4222-8333-944455556666',
            crop_name: 'Desi Tomato',
            disease: null,
            confidence: 87,
            affected_area_pct: null,
            final_status: 'SAFE',
            scouting_images: [],
            created_at: '2026-11-10T01:15:00.000Z',
            quality_flag: null,
            whisper_note: null,
            full_response: null,
            lat: null,
            lng: null,
            farmers: { name: null, area: null },
        };
    });

    it('exposes confidence under its accurate name and drops purityScore', async () => {
        const { body } = await bodyFor();
        expect(body.trace.aiConfidence).toBe(87);
        expect(body.trace.purityScore).toBeUndefined();
    });

    it('never fabricates fallback identities (C5)', async () => {
        const { body } = await bodyFor();
        expect(body.trace.farmer).toBeNull();
        expect(body.trace.location).toBeNull();
        expect(JSON.stringify(body)).not.toContain('Sovereign Farmer');
        expect(JSON.stringify(body)).not.toContain('Narpala Cluster');
    });

    it('describes coordinate PRESENCE, not GPS verification (C3)', async () => {
        const bare = await bodyFor();
        expect(bare.body.trace.hasCoordinates).toBe(false);
        expect(bare.body.trace.isGpsVerified).toBeUndefined();

        decisionFixture = { ...decisionFixture, lat: 14.73, lng: 77.82 } as Record<string, unknown>;
        const pinned = await bodyFor();
        expect(pinned.body.trace.hasCoordinates).toBe(true);
    });

    it('derives grade only from the source record, never a confidence threshold', async () => {
        const noEnvelope = await bodyFor();
        expect(noEnvelope.body.trace.grade).toBeNull();

        decisionFixture = {
            ...decisionFixture,
            full_response: { trust_envelope: { market_grade: 'A' } },
        } as Record<string, unknown>;
        const graded = await bodyFor();
        expect(graded.body.trace.grade).toBe('A');
    });

    it('keeps acousticNote null when no note exists (no canned quotes)', async () => {
        const { body } = await bodyFor();
        expect(body.trace.acousticNote).toBeNull();
    });

    it('returns 200 with success envelope on the happy path', async () => {
        const { status, body } = await bodyFor();
        expect(status).toBe(200);
        expect(body.success).toBe(true);
    });
});
