/**
 * R346 Batch A (T4 trust pass) — red-first RENDERED-OUTPUT tests for the
 * Customer SPA TrustPanel.
 *
 * WHY THIS FILE EXISTS: R345 findings D1–D5 — App.tsx fed the panel
 * hardcoded strings ("Verified partner farms", "Expert Council AI (Arbiter
 * v2)", "Harvest date on delivery"), a grade derived from the LOGISTICS
 * stage (delivery → 'A', else 'B'), and the order-creation time relabeled
 * "Last Verified". The /api/orders/status contract carries no provenance
 * data at all (id, status, total_amount, created_at only).
 *
 * The fix (Chair R346 §2D — "prefer hiding the certification panel or
 * rendering a neutral status over fabricating values"): the panel becomes a
 * neutral, evidence-grounded order-status panel — real order id, real
 * status label, order-creation time labeled "Order Placed", farmer rating
 * preserved, AI disclaimer preserved. No grade, no fabricated sources.
 *
 * Method: react-dom/server renderToStaticMarkup over the real component.
 *
 * Fail-on-pristine: at fe9940a9 this suite fails to compile against the old
 * prop contract (required sourceFarm/lastVerified/grade/verificationSource/
 * freshness) — compile-level RED — and the runtime assertions (no
 * 'Provenance Verified', no 'Last Verified', 'Order Placed' present) all
 * fail against the old render.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { TrustPanel } from '../components/TrustPanel';

const FABRICATED = [
    'Provenance Verified',
    'Verified partner farms',
    'Expert Council AI',
    'Arbiter v2',
    'Harvest date',
    'Last Verified',
    'Trust Source',
    'Freshness',
    'Provenance',
];

function render(props: Record<string, unknown>): string {
    return renderToStaticMarkup(
        React.createElement(TrustPanel, props as never)
    );
}

describe('R346 D — TrustPanel rendered output (honest order-status panel)', () => {
    const html = render({
        orderId: 'abcd1234ef567890',
        statusLabel: 'Pending Harvest',
        placedAt: '10:30 AM',
    });

    it('renders no fabricated trust claims', () => {
        for (const token of FABRICATED) {
            expect(html).not.toContain(token);
        }
    });

    it('renders no trust grade at all (D4: stage changes must not create grades)', () => {
        expect(html).not.toMatch(/Grade/);
        expect(html).not.toMatch(/Arbiter Rating/);
    });

    it('renders the real status label and order id', () => {
        expect(html).toContain('Pending Harvest');
        expect(html).toContain('ABCD1234');
    });

    it('labels the order-creation time as Order Placed — never Last Verified (D5)', () => {
        expect(html).toContain('Order Placed');
        expect(html).toContain('10:30 AM');
        expect(html).not.toContain('Last Verified');
    });

    it('preserves the honest new-farmer rating state', () => {
        expect(html).toContain('కొత్త రైతు');
    });

    it('preserves the AI non-lab disclaimer', () => {
        expect(html).toContain('not a laboratory test');
    });
});

describe('R346 D — TrustPanel with a real rating (ratings preserved)', () => {
    it('renders an actual farmer rating when the data exists', () => {
        const html = render({
            orderId: 'abcd1234ef567890',
            statusLabel: 'Pending Harvest',
            placedAt: '10:30 AM',
            rating: 4.5,
            reviewCount: 10,
        });
        expect(html).toContain('4.5');
        expect(html).toContain('10 reviews');
        expect(html).not.toContain('Provenance Verified');
    });
});
