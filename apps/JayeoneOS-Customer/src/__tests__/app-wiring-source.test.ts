/**
 * R346 Batch A (T4 trust pass) — red-first SOURCE-level wiring tripwires
 * for App.tsx (Customer SPA).
 *
 * WHY THIS FILE EXISTS: the TrustPanel component tests prove the panel's
 * honest render, but the D-group defect lived in App.tsx's hardcoded props
 * (D1–D5). App.tsx itself is a full hook-tree component (supabase auth,
 * import.meta.env, lazy tabs) that cannot be statically rendered without a
 * heavier harness than the Chair's "smallest reliable existing test path"
 * allows — so the WIRING is pinned by source assertions (supplement, per
 * the Chair's rule that source-string assertions may supplement but not be
 * the only proof: the rendered proof lives in trust-panel-truth.test.tsx
 * and trust-badge-truth.test.tsx).
 *
 * Fail-on-pristine: every absent-token below is present at fe9940a9, and
 * the required new wiring (statusLabel/placedAt) is not. RED on main.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

const APP_PATH = join(__dirname, '..', 'App.tsx');
const source = readFileSync(APP_PATH, 'utf8');

const FABRICATED_PROPS = [
    'Verified partner farms',
    'Expert Council AI',
    'Arbiter v2',
    'Harvest date on delivery',
    "stage === 'delivery' ? 'A' : 'B'",
    'lastVerified=',
];

describe('R346 D — App.tsx no longer fabricates TrustPanel inputs', () => {
    it.each(FABRICATED_PROPS)('App source must not contain %j', (token) => {
        expect(source).not.toContain(token);
    });

    it('wires the TrustPanel from real order fields only', () => {
        expect(source).toContain('statusLabel={activeOrder.label}');
        expect(source).toContain('placedAt={activeOrder.timestamp}');
    });

    it('preserves the dispute entry, order history and tracking affordances', () => {
        expect(source).toContain('DisputeEntry');
        expect(source).toContain('OrdersTab');
        expect(source).toContain('VitalityTab');
        expect(source).toContain('onTrack=');
    });

    it('carries the grid-level AI non-lab disclaimer (A-group)', () => {
        expect(source).toContain('AI మూల్యాంకన');
        expect(source).toContain('not laboratory tests');
    });
});
