// apps/os-gateway/src/__tests__/store/wo-c-storefront-triage.test.ts
//
// WO-C (Issue #126 / r214 launch directive):
// Mechanical assertions pinning the 4 storefront UX triage fixes:
// 1. Purged dead "Start Pod" teaser banner from farm-live-and-buy.tsx
// 2. State-based image fallback in compact-product-card.tsx (no black squares)
// 3. Bilingual empty state in live-farm-map.tsx when pins.length === 0
// 4. Syntactic Telugu danda in cart-drawer.tsx offline error copy

import * as fs from 'fs';
import * as path from 'path';

describe('WO-C Storefront UX Triage Pinning Tests (Issue #126)', () => {
    const gatewaySrc = path.resolve(__dirname, '../../');

    describe('Target 1: Purged Dead Pod Banner (farm-live-and-buy.tsx)', () => {
        const fileContent = fs.readFileSync(
            path.join(gatewaySrc, 'components/shared/farm-live-and-buy.tsx'),
            'utf-8'
        );

        it('does not contain "Start Pod" button', () => {
            expect(fileContent).not.toMatch(/Start Pod/i);
        });

        it('does not contain "Invite your neighbours" teaser', () => {
            expect(fileContent).not.toMatch(/Invite your neighbours/i);
        });
    });

    describe('Target 2: State-Based Image Fallback (compact-product-card.tsx)', () => {
        const fileContent = fs.readFileSync(
            path.join(gatewaySrc, 'app/store/compact-product-card.tsx'),
            'utf-8'
        );

        it('uses useState to track image loading errors', () => {
            expect(fileContent).toMatch(/const\s*\[imgError,\s*setImgError\]\s*=\s*useState\(false\)/);
        });

        it('wires onError to setImgError(true) rather than inline style hiding', () => {
            expect(fileContent).toMatch(/onError=\{.*setImgError\(true\).*\}/);
            expect(fileContent).not.toMatch(/e\.currentTarget\.style\.display\s*=\s*["']none["']/);
        });

        it('renders the honest 🌿 badge when image fails or is missing', () => {
            expect(fileContent).toMatch(/showFallback\s*=\s*!product\.image\s*\|\|\s*imgError/);
            // r223 a11y (#103): the placeholder emoji is decorative —
            // aria-hidden, no role="img"/aria-label. A labeled placeholder
            // inside the card link re-introduced an axe serious finding
            // (label-content-name-mismatch); the link's own aria-label
            // ("View <crop> details — <status>") carries the accessible name.
            expect(fileContent).toMatch(/aria-hidden="true"/);
            expect(fileContent).not.toMatch(/role="img"/);
            expect(fileContent).toContain('🌿');
        });
    });

    describe('Target 3: Farm Map Bilingual Empty State (live-farm-map.tsx)', () => {
        const fileContent = fs.readFileSync(
            path.join(gatewaySrc, 'components/shared/live-farm-map.tsx'),
            'utf-8'
        );

        it('renders honest Telugu empty state when pins.length === 0', () => {
            expect(fileContent).toContain('ఫీల్డ్ స్కాన్‌లు ఇంకా నమోదు కాలేదు');
        });

        it('renders bilingual English subtitle for empty state', () => {
            expect(fileContent).toContain('No field disease scans recorded yet. Pins appear as farmers scan crop health.');
        });
    });

    describe('Target 4: Telugu Sentence-Final Danda (cart-drawer.tsx)', () => {
        const fileContent = fs.readFileSync(
            path.join(gatewaySrc, 'app/store/cart-drawer.tsx'),
            'utf-8'
        );

        it('ends Telugu clause with a period/danda before the slash', () => {
            expect(fileContent).toMatch(/మీరు ఆఫ్‌లైన్‌లో ఉన్నారు - ఆర్డర్ చేయడానికి ఇంటర్నెట్‌కు కనెక్ట్ అవ్వండి\.\s*\/\s*You are offline/);
        });
    });
});
