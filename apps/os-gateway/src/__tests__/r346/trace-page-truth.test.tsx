/**
 * R346 Batch A (T4 truth pass) — red-first RENDERED-OUTPUT tests for the
 * public traceability page (server component).
 *
 * WHY THIS FILE EXISTS: R345 findings C1–C5 proved the trace page renders a
 * fabricated "Event Sourcing Ledger" — a synthetic soil/satellite/NDMI
 * narrative, a canned acoustic quotation, invented farmer/cluster fallback
 * identities, "Mathematical Proof of Trust" / "Verified Batch" hero claims,
 * and "GPS coordinates verified" derived from coordinate presence alone.
 *
 * Method: the page is an async server component — it is AWAITED directly
 * with a mocked fetch (the only external seam) and the returned element
 * tree is stringified via react-dom/server renderToStaticMarkup. Real
 * rendered output, no grep-only proof.
 *
 * Fixture posture: a POST-FIX trace DTO (aiConfidence / hasCoordinates /
 * null farmer / null location / null acousticNote) over a real scan record
 * with coordinates absent — the exact "least data" case the Chair's minimum
 * case 3 demands.
 *
 * Fail-on-pristine: at fe9940a9 the page renders "Mathematical Proof of
 * Trust", the NDMI narrative, the "Verified Batch" hero and the
 * "Farmer  confirmed ... GPS coordinates verified" event from this same
 * fixture (field-name mismatches degrade to undefined, the fabricated
 * literals still print) — RED.
 */

// The page resolves its gateway URL from env; pin it before import.
process.env.NEXT_PUBLIC_GATEWAY_URL = 'https://gateway.test';

const TRACE_FIXTURE = {
    success: true,
    trace: {
        id: '5f0e8d91-1111-4222-8333-944455556666',
        crop: 'Desi Tomato',
        diagnosis: null,
        aiConfidence: 87,
        status: 'SAFE',
        images: ['https://example.com/scan.jpg'],
        timestamp: '2026-11-10T01:15:00.000Z',
        grade: null,
        farmer: null,
        location: null,
        acousticNote: null,
        hasCoordinates: false,
    },
};

const fetchMock = jest.fn(async () => ({
    ok: true,
    json: async () => TRACE_FIXTURE,
})) as unknown as typeof fetch;

(globalThis as Record<string, unknown>).fetch = fetchMock;

import TraceabilityPage from '@/app/trace/[id]/page';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('R346 C — trace page rendered output (least-data fixture)', () => {
    let html = '';

    beforeAll(async () => {
        const element = await TraceabilityPage({
            params: Promise.resolve({ id: '5f0e8d91' }),
        });
        html = renderToStaticMarkup(element as React.ReactElement);
    });

    it('renders no fabricated hero/ledger claims', () => {
        for (const token of [
            'Mathematical Proof',
            'Verified Batch',
            'Event Sourcing Ledger',
            'immutable ledger entry',
        ]) {
            expect(html).not.toContain(token);
        }
    });

    it('renders no synthetic soil/satellite/NDMI narrative', () => {
        for (const token of [
            'Sovereign Soil Preparation',
            'NDMI',
            'satellite',
            'Zero chemical input',
            'composting',
        ]) {
            expect(html).not.toContain(token);
        }
    });

    it('renders no invented identities or maturity/GPS narrative', () => {
        for (const token of [
            'Sovereign Farmer',
            'Narpala Cluster',
            'confirmed',
            'maturity',
            'GPS',
            'coordinates verified',
        ]) {
            expect(html).not.toContain(token);
        }
    });

    it('renders no canned acoustic quotation', () => {
        expect(html).not.toContain('turgor pressure');
        expect(html).not.toContain('pest stress');
        // acousticNote is null in the fixture: no quote block may render at all
        expect(html).not.toContain('&quot;');
    });

    it('labels the confidence value as AI Confidence — never purity (A-group)', () => {
        expect(html).toContain('AI Confidence');
        expect(html).toContain('87%');
        expect(html).not.toContain('Purity Score');
        expect(html).not.toContain('purity');
    });

    it('describes coordinates honestly (presence, not verification)', () => {
        expect(html).toContain('Not recorded');
        expect(html).toContain('Scan Location');
    });

    it('renders exactly the one real event — the arbiter scan', () => {
        expect(html.match(/Arbiter Vision Audit/g)?.length).toBe(1);
        expect(html).toContain('Scan Record');
    });

    it('shows no fabricated grade when the source record has none', () => {
        expect(html).toContain('Market Grade');
        expect(html).not.toMatch(/Grade\s+A/);
        expect(html).not.toMatch(/Grade\s+B/);
    });
});
