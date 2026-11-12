/**
 * R346 Batch A (T4 truth pass) — red-first SOURCE-level tripwires for the
 * order-tracking page. Revised in R346.1 (Chair comment 6819877569).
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
 * R346.1 revisions (non-vacuity + reachability, per Chair):
 * - Fabricated tokens are asserted against the COMBINED page + extracted
 *   panel source (previously page-only, which left the extracted component
 *   uncovered — the exact vacuity hole the skeptic flagged).
 * - 'Jayeone Farm' is pinned out of the timeline copy (delivered-order
 *   wording must describe local participating farmers, not imply a single
 *   verified farm/network).
 * - Field Intelligence reachability regression: the customer-facing Q&A
 *   form/handler/import must be REMOVED from this page (mediator.ts itself
 *   stays unchanged — P1 finding H is Batch B), and the truthful
 *   temporarily-unavailable state must render in its place.
 *
 * Fail-on-pristine standard: on 913cc1f (pre-revision) the reachability
 * block and the 'Jayeone Farm' token are RED; after the R346.1 correction
 * the whole suite is GREEN.
 */
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const PAGE_PATH = join(__dirname, '..', '..', '..', 'src', 'app', 'track', '[orderId]', 'page.tsx');
const source = readFileSync(PAGE_PATH, 'utf8');
// R346: the four-stage logistics timeline was extracted (unchanged in
// behavior) into OrderProofPanel.tsx — genuine-status assertions read the
// combined page + panel source.
const PANEL_PATH = join(__dirname, '..', '..', '..', 'src', 'components', 'track', 'order-proof-panel.tsx');
const panel = existsSync(PANEL_PATH) ? readFileSync(PANEL_PATH, 'utf8') : '';
const combined = source + '\n' + panel;
// R346.1 scope guard: mediator.ts is deliberately NOT modified in Batch A
// (P1 finding H — Batch B). Its presence pin below prevents this suite from
// being made green by gutting the library instead of removing the surface.
const MEDIATOR_PATH = join(__dirname, '..', '..', '..', 'src', 'lib', 'mediator.ts');

/** Fabricated trust tokens that must not survive Batch A (R345 B1–B7 + R346.1). */
const FABRICATED_TOKENS: Array<[string, string]> = [
    ['B1', 'Narpala Farm'],
    ['B1', '6:42 AM'],
    ['B1', 'Red Soil match'],
    ['R346.1', 'Jayeone Farm'],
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

describe('R346 B/A2 — track page + extracted panel are free of fabricated trust tokens', () => {
    it.each(FABRICATED_TOKENS)('finding %s: page+panel must not contain %j', (_finding, token) => {
        // R346.1: asserted against `combined` (page + extracted panel), not
        // the page alone — extracted content is equally customer-visible.
        expect(combined).not.toContain(token);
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

/**
 * R346.1 — Field Intelligence query interface is not customer-reachable.
 *
 * The track page was the ONLY importer of the mediator library in src/
 * (verified at 913cc1f). Because the mediator's canned answers still carry
 * unsupported claims ("200+ chemical markers", "Master Spin AI Analysis",
 * "Geospatial Boundary Lock" — P1 finding H, separately dispatched as
 * Batch B), the Chair's R346.1 revision removes the customer-facing surface
 * on THIS page rather than editing mediator.ts. Every token below is part
 * of the query submission path that existed at 913cc1f; none may reappear
 * until the Batch B mediator work order lands and re-opens this surface
 * deliberately. (The import check is a REGEX on the import statement — the
 * page's explanatory docblock is allowed to mention the library in prose.)
 */
const QUERY_SURFACE_TOKENS: Array<[string, string]> = [
    ['import', 'queryBatchIntelligence'],
    ['import', 'NLPResponse'],
    ['handler', 'handleQuery'],
    ['form', '<form'],
    ['form', 'onSubmit'],
    ['input', 'placeholder='],
    ['submit', 'Ask the AI mediator'],
    ['copy', 'Ask our AI Mediator'],
    ['result', 'Scanning Field Data'],
];

describe('R346.1 — Field Intelligence Q&A is not customer-reachable from the track page', () => {
    it('does not import the mediator library (the active submission path)', () => {
        // Import-statement regex, not a bare substring: the page's header
        // comment documents WHY the surface is gone and may name the library
        // in prose; only an actual import is a live code path.
        expect(source).not.toMatch(/from\s+['"][^'"]*\/mediator['"]/);
    });

    it.each(QUERY_SURFACE_TOKENS)('%s path must not contain %j', (_kind, token) => {
        expect(source).not.toContain(token);
    });

    it('renders the truthful temporarily-unavailable state instead (Telugu-first)', () => {
        expect(source).toContain('తాత్కాలికంగా');
        expect(source).toContain('temporarily unavailable');
    });
});

describe('R346.1 — scope guard: mediator copy remains unchanged for Batch B', () => {
    it('mediator.ts still exists with its canned claims (deliberately unfixed here)', () => {
        expect(existsSync(MEDIATOR_PATH)).toBe(true);
        const mediator = readFileSync(MEDIATOR_PATH, 'utf8');
        // These are the unsupported claims the skeptic cited. Batch B rewrites
        // them; until then their presence proves this branch did NOT silently
        // modify or gut the library to make the reachability suite green.
        expect(mediator).toContain('queryBatchIntelligence');
        expect(mediator).toContain('Master Spin AI Analysis');
        expect(mediator).toContain('Geospatial Boundary Lock');
        expect(mediator).toContain('200+ chemical markers');
    });
});
