/**
 * R346 Batch A (T4 truth pass) — red-first RENDERED-OUTPUT tests for the
 * order-track proof surfaces.
 *
 * WHY THIS FILE EXISTS: R345 findings B1–B7/A2 proved the track page's
 * "Triple-Pulse Verification" is primarily theater — hardcoded identities,
 * fabricated timestamps, unsupported chemical/cold-chain claims and a
 * one-image "360" spin. The fix extracts the proof sections into
 * OrderProofPanel / OrderTimeline presentational components so the RENDERED
 * output (not just the source) can be asserted deterministically.
 *
 * Method: react-dom/server renderToStaticMarkup (an EXISTING workspace
 * dependency — no new test framework or package added) over component
 * fixtures. This is a rendered-UI test, not a grep.
 *
 * Fail-on-pristine: at fe9940a9 this suite cannot even load (the components
 * do not exist — module-not-found RED), and the companion source suite
 * (track-page-truth-source.test.ts) provides the baseline-readable red.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { OrderProofPanel, OrderTimeline } from '@/components/track/order-proof-panel';

const FABRICATED = [
    'Narpala',
    '6:42',
    'Sovereign',
    '7:15',
    'growth-regulator',
    'Cold-Chain',
    'Deep-Cool',
    'Temperature Controlled',
    '360',
    'Stamina',
    'Purity',
    'Mathematical',
    'Weather Alert',
];

/** A proxy-data-only order: created_at is the ONLY real timestamp; no scan image, no confidence, no acoustic note. */
const PROXY_ONLY_ORDER = {
    master_crate_id: null,
    ai_confidence: null,
    scouting_image: null,
    acoustic_note: null,
    product_name: null,
    last_scan_at: null,
};

/** A fully-scanned order: real scan ref, real confidence, real image, real acoustic note. */
const SCANNED_ORDER = {
    master_crate_id: 'SCAN-AB12CD34',
    ai_confidence: 92,
    scouting_image: 'https://example.com/scan.jpg',
    acoustic_note: 'Healthy crop, quiet field recording',
    product_name: 'Desi Tomato',
    last_scan_at: '2026-11-10T01:15:00.000Z',
};

function render(order: Record<string, unknown>): string {
    return renderToStaticMarkup(
        React.createElement(OrderProofPanel, { order: order as never })
    );
}

describe('R346 B — OrderProofPanel rendered output (proxy-only order)', () => {
    const html = render(PROXY_ONLY_ORDER);

    it('renders no fabricated trust tokens', () => {
        for (const token of FABRICATED) {
            expect(html).not.toContain(token);
        }
    });

    it('renders no percentage and no fabricated default score (the || 95 class)', () => {
        expect(html).not.toContain('%');
        expect(html).not.toContain('95%');
        expect(html).not.toMatch(/>\s*95\s*</);
    });

    it('renders the honest "awaiting scan data" state (Telugu-first)', () => {
        expect(html).toContain('స్కాన్ డేటా రాలేదు');
        expect(html).toContain('Awaiting scan data');
    });

    it('admits when no scan is on file instead of inventing a crate ID', () => {
        expect(html).toContain('NO SCAN ON FILE');
    });

    it('carries the explicit non-lab disclaimer', () => {
        expect(html).toContain('not a laboratory test');
        expect(html).toContain('AI మూల్యాంకనం');
    });
});

describe('R346 B — OrderProofPanel rendered output (scanned order)', () => {
    const html = render(SCANNED_ORDER);

    it('renders no fabricated trust tokens', () => {
        for (const token of FABRICATED) {
            expect(html).not.toContain(token);
        }
    });

    it('labels the real confidence value as AI confidence (A-group)', () => {
        expect(html).toContain('AI confidence');
        expect(html).toContain('92%');
    });

    it('shows the real scan reference', () => {
        expect(html).toContain('SCAN-AB12CD34');
    });

    it('shows the real acoustic note when present', () => {
        expect(html).toContain('Healthy crop, quiet field recording');
    });

    it('still carries the explicit non-lab disclaimer', () => {
        expect(html).toContain('not a laboratory test');
    });
});

describe('R346 B — OrderTimeline keeps genuine order status accurate', () => {
    it('renders the real stage for status=HARVESTED', () => {
        const html = renderToStaticMarkup(
            React.createElement(OrderTimeline, { status: 'HARVESTED' })
        );
        expect(html).toContain('Freshly Harvested');
        expect(html).toContain('Pending Harvest');
        expect(html).toContain('Delivered');
    });

    it('renders the real stage for status=PENDING_HARVEST', () => {
        const html = renderToStaticMarkup(
            React.createElement(OrderTimeline, { status: 'PENDING_HARVEST' })
        );
        expect(html).toContain('Pending Harvest');
        expect(html).toContain('Your order is confirmed');
    });
});
