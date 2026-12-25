/**
 * R346 Batch A (T4 trust pass) — red-first RENDERED-OUTPUT tests for the
 * Customer SPA TrustBadge.
 *
 * WHY THIS FILE EXISTS: R345 finding A1 — TrustBadge renders
 * "VERIFIED CLEAN · {score}%" where score is the arbiter classifier's
 * confidence relayed through products.purity_score. A 92%-confident disease
 * classifier is not a 92%-purity guarantee.
 *
 * The fix (Chair R346 §2A): the badge takes the new accurate status strings
 * ('AI Scan: Clear' | 'AI Scan: Monitor' | 'AI Assessed' | 'Awaiting Scan'),
 * renders the numeric value ONLY as an explicitly-labeled AI-confidence
 * percentage, hides it entirely when null (no fabricated default), and
 * carries an explicit non-lab disclaimer.
 *
 * Method: react-dom/server renderToStaticMarkup over the real component.
 * Rendered-UI proof, not a grep.
 *
 * Fail-on-pristine: at fe9940a9 this suite fails to compile against
 * TrustBadge's old prop contract (status union 'Verified Clean'|...,
 * score: number) — compile-level RED — and its runtime assertions
 * ('92% AI confidence', 'not a laboratory test') have no matching output.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { TrustBadge } from '../components/TrustBadge';

describe('R346 A1 — TrustBadge rendered output', () => {
    it('identifies a real confidence value as AI confidence, never purity/cleanliness', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="AI Scan: Clear" score={92} />
        );
        expect(html).toContain('AI Scan: Clear');
        expect(html).toContain('92%');
        expect(html).toContain('AI confidence');
        expect(html).not.toContain('Verified Clean');
        expect(html).not.toContain('VERIFIED CLEAN');
        expect(html).not.toContain('Purity');
    });

    it('renders no percentage and no default when the score is missing', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="Awaiting Scan" score={null} />
        );
        expect(html).not.toContain('%');
        expect(html).not.toContain('95%');
        expect(html).not.toMatch(/>\s*95\s*</);
        expect(html).not.toContain('NaN');
        expect(html).toContain('Awaiting Scan');
    });

    it('carries the explicit non-lab disclaimer (title attribute)', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="AI Scan: Clear" score={92} />
        );
        expect(html).toContain('not a laboratory test');
    });

    it('does not represent monitoring status as certification', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="AI Scan: Monitor" score={81} />
        );
        expect(html).toContain('AI Scan: Monitor');
        expect(html).not.toContain('Verified');
        expect(html).not.toContain('Clean');
    });

    it('preserves the honest new-farmer rating chip when no rating exists', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="AI Scan: Clear" score={92} rating={null} reviewCount={0} />
        );
        expect(html).toContain('కొత్త రైతు');
    });

    it('preserves a real rating when one exists', () => {
        const html = renderToStaticMarkup(
            <TrustBadge status="AI Scan: Clear" score={92} rating={4.5} reviewCount={10} />
        );
        expect(html).toContain('4.5');
        expect(html).toContain('(10)');
    });
});
