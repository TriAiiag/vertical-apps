/**
 * R346 Batch A (T4 truth pass) — red-first SOURCE-level tripwires for the
 * order-tracking page.
 *
 * WHY THIS FILE EXISTS: the track page at main@fe9940a9 renders hardcoded
 * farm/shed identities, fixed harvest/packing times, chemical-free and
 * cold-chain claims, a customer-reachable Dev Sim Mode, a fabricated weather
 * alert, and a single image repeated three times as "360 Verification"
 * (R345 findings B1–B7, adjudicated P0 by Chair R346).
 *
 * These assertions run against the SOURCE of the shipping page so they fail
 * on the untouched baseline with readable diffs. They SUPPLEMENT (not
 * replace) the rendered-output tests in track-proof-panel.test.tsx, which
 * exercise the extracted OrderProofPanel / OrderTimeline components.
 *
 * Fail-on-pristine standard: every token below is present at fe9940a9, so
 * this suite is RED on main and GREEN only after the Batch A purge lands.
 */
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const PAGE_PATH = join(__dirname, '..', '..', '..', 'src', 'app', 'track', '[orderId]', 'page.tsx');
const source = readFileSync(PAGE_PATH, 'utf8');
// R346: the four-stage logistics timeline was extracted (unchanged in
// behavior) into OrderProofPanel.tsx — genuine-status assertions read the
// combined page + panel source.
const PANEL_PATH = join(__dirname, '..', '..', '..', 'src', 'components', 'track', 'order-proof-panel.tsx');
const combined = source + '\n' + (existsSync(PANEL_PATH) ? readFileSync(PANEL_PATH, 'utf8') : '');

/** Fabricated trust tokens that must not survive Batch A (R345 B1–B7). */
const FABRICATED_TOKENS: Array<[string, string]> = [
    ['B1', 'Narpala Farm'],
    ['B1', '6:42 AM'],
    ['B1', 'Red Soil match'],
    ['B2', 'Sovereign Packing Shed'],
    ['B2', '7:15 AM'],
    ['B2', 'pure Jayeone insertion'],
    ['B3', 'growth-regulators'],
    ['B3', 'Natural Integrity Verified'],
    ['B3', 'Pure. Untouched. Real.'],
    ['B4', 'Cold-Chain'],
    ['B4', 'Deep-Cool'],
    ['B4', 'Temperature Controlled'],
    ['B5', 'harvest_timestamp'],
    ['B5', 'harvest proxy'],
    ['B6', 'Dev Sim Mode'],
    ['B6', 'simMode'],
    ['B6', 'Weather Alert'],
    ['B6', '42°C'],
    ['B7', '360 Verification'],
    ['B7', 'Product3DSpin'],
    ['A2', 'AI Stamina Score'],
    ['A2', '|| 95'],
];

describe('R346 B/A2 — track page source is free of fabricated trust tokens', () => {
    it.each(FABRICATED_TOKENS)('finding %s: source must not contain %j', (_finding, token) => {
        expect(source).not.toContain(token);
    });
});

describe('R346 — genuine order-status machinery is preserved', () => {
    it('keeps the four real logistics stages', () => {
        for (const key of ['PENDING_HARVEST', 'HARVESTED', 'OUT_FOR_DELIVERY', 'COMPLETED']) {
            expect(combined).toContain(key);
        }
    });

    it('still renders the real order summary fields', () => {
        expect(source).toContain('order.total_amount');
        expect(source).toContain('order.created_at');
    });
});
