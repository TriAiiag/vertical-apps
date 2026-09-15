/**
 * A1 (issue #55, approved Design A′) — migration SQL contract tripwires.
 *
 * Static assertions on the migration sources (the phase0-calibration
 * idiom): the DB-level semantics that MSW cannot exercise — anti-join
 * coverage, status filter, net-amount coalescing, takeover predicate,
 * privilege law, forward-only discipline, and the two-tree mirror — are
 * pinned here so any drift in the SQL fails a named test.
 *
 * Live-DB behavioral probes (actual claim/takeover/mark under Postgres)
 * belong to the live verification pass on a real database.
 *
 * Tripwire map:
 *   T3  status filter     → ONLY PENDING/PROCESSED are ever summed
 *   T4  net_amount        → COALESCE(net_amount, amount) — NULL-safe total
 *   T6  stale-NULL claim  → anti-join counts ONLY sent digests; a NULL
 *                           sent_at row covers NOTHING
 *   +   takeover          → unsent rows re-claimable while attempts < 3;
 *                           sent rows can NEVER be re-claimed
 *   +   forward-only      → no DELETE anywhere in the migration
 *   +   privilege law     → REVOKE from PUBLIC/anon/authenticated, GRANT
 *                           service_role only (CLAUDE.md)
 *   +   DPDP consent      → opt-out column + IS NOT TRUE selection
 *   +   window-free       → no created_at >= date predicate (the lethal
 *                           boundary-skip variant, Round 2 §3-d)
 *   +   mirror            → both migration trees byte-identical (belt on
 *                           top of the phase0 tripwire)
 */

import fs from 'fs';
import path from 'path';

const APP_MIG_DIR = path.join(__dirname, '../../../supabase/migrations');
const ROOT_MIG_DIR = path.join(__dirname, '../../../../../supabase/migrations');
const ROUTE_SRC = path.join(__dirname, '../../app/api/cron/payout-digest/route.ts');

const DIGEST_MIGRATION = '20260915000000_payout_digest_log.sql';
const INDEX_MIGRATION = '20260915000001_payout_digest_indexes.sql';

const readMigration = (dir: string, file: string) =>
    fs.readFileSync(path.join(dir, file), 'utf8');

describe('A1 migration contract — payout_digest_log SQL', () => {
    const appSql = readMigration(APP_MIG_DIR, DIGEST_MIGRATION);
    const rootSql = readMigration(ROOT_MIG_DIR, DIGEST_MIGRATION);
    const indexSql = readMigration(APP_MIG_DIR, INDEX_MIGRATION);
    const rootIndexSql = readMigration(ROOT_MIG_DIR, INDEX_MIGRATION);
    const routeSrc = fs.readFileSync(ROUTE_SRC, 'utf8');

    it('T3 — the digest selection filters to PENDING/PROCESSED only (held money never summed)', () => {
        expect(appSql).toContain("p.status IN ('PENDING', 'PROCESSED')");
        // HELD_* and FAILED must never appear inside the selection filter
        expect(appSql).not.toContain("p.status IN ('PENDING', 'PROCESSED', 'HELD");
    });

    it('T4 — totals aggregate COALESCE(net_amount, amount): NULL-safe against unsettled PENDING rows', () => {
        // PENDING rows carry NULL net_amount until settle_payout_tcs runs —
        // a bare SUM(net_amount) would blank whole digests.
        expect(appSql).toContain('SUM(COALESCE(p.net_amount, p.amount))');
    });

    it('T6 — the anti-join counts ONLY sent digests (a stale NULL claim covers nothing)', () => {
        expect(appSql).toContain('dl.sent_at IS NOT NULL');
        expect(appSql).toContain('p.id = ANY (dl.covered_payout_ids)');
        // NOT EXISTS shape (NULL-safe), not the fragile NOT IN variant
        expect(appSql).toContain('NOT EXISTS');
        expect(appSql).not.toMatch(/NOT\s+IN\s*\(\s*SELECT\s+unnest/i);
    });

    it('takeover predicate — unsent rows re-claimable while attempts < 3; sent rows never re-claimed', () => {
        expect(appSql).toContain('ON CONFLICT (farmer_id, digest_date) DO UPDATE');
        expect(appSql).toContain('public.payout_digest_log.sent_at IS NULL');
        expect(appSql).toContain('public.payout_digest_log.attempts < 3');
        // The RETURNING-INTO reset guard (a lost claim must not echo the
        // previous iteration's farmer id)
        expect(appSql).toContain('v_id := NULL;');
        expect(appSql).toContain('RETURNING id INTO v_id');
    });

    it('mark-sent is idempotent and forward-only (only-if-unsent)', () => {
        expect(appSql).toContain('mark_payout_digest_sent');
        expect(appSql).toMatch(/sent_at = NOW\(\),\s*\n\s*updated_at = NOW\(\)/);
        // The mark's WHERE carries the only-if-unsent guard
        expect(appSql).toMatch(/AND sent_at IS NULL\s*\n\s*RETURNING TRUE INTO v_marked/);
    });

    it('forward-only discipline — no DELETE anywhere in the migration', () => {
        // FK referential actions (ON DELETE CASCADE, the payouts-table house
        // pattern) are schema declarations, not removal statements — strip
        // them before the scan so the tripwire targets actual DELETEs.
        const sqlNoFkActions = appSql.replace(
            /ON DELETE (CASCADE|SET NULL|SET DEFAULT|RESTRICT|NO ACTION)/gi,
            ''
        );
        expect(sqlNoFkActions.toLowerCase()).not.toMatch(/\bdelete\b/);
    });

    it('privilege law — RPCs revoked from PUBLIC/anon/authenticated, granted to service_role only', () => {
        expect(appSql).toContain(
            'REVOKE EXECUTE ON FUNCTION public.claim_payout_digest_batch(DATE, TIMESTAMPTZ, INTEGER) FROM PUBLIC, anon, authenticated'
        );
        expect(appSql).toContain(
            'GRANT EXECUTE ON FUNCTION public.claim_payout_digest_batch(DATE, TIMESTAMPTZ, INTEGER) TO service_role'
        );
        expect(appSql).toContain(
            'REVOKE EXECUTE ON FUNCTION public.mark_payout_digest_sent(UUID, DATE) FROM PUBLIC, anon, authenticated'
        );
        expect(appSql).toContain(
            'GRANT EXECUTE ON FUNCTION public.mark_payout_digest_sent(UUID, DATE) TO service_role'
        );
        // The log table itself: RLS deny-by-default + REVOKE (no client path)
        expect(appSql).toContain('ALTER TABLE public.payout_digest_log ENABLE ROW LEVEL SECURITY');
        expect(appSql).toContain('REVOKE ALL ON public.payout_digest_log FROM PUBLIC, anon, authenticated');
        expect(appSql).toContain('GRANT ALL ON public.payout_digest_log TO service_role');
    });

    it('claim RPC validates its inputs (fail-loud guards on date, cutoff, limit range)', () => {
        expect(appSql).toContain("'p_digest_date is required'");
        expect(appSql).toContain("'p_cold_start_cutoff is required (day-one backfill guard)'");
        expect(appSql).toContain("'p_limit out of range (1..500)");
    });

    it('DPDP consent — opt-out column exists (NULL default) and the selection honors it', () => {
        expect(appSql).toContain('ADD COLUMN IF NOT EXISTS payout_digest_opt_out BOOLEAN DEFAULT NULL');
        expect(appSql).toContain('f.payout_digest_opt_out IS NOT TRUE');
    });

    it('window-free selection — no created_at >= predicate (the boundary-skip lethal variant)', () => {
        // Selection must stay anti-join + cold-start only. A date window
        // permanently skips payouts landing across a day boundary.
        expect(appSql).not.toMatch(/created_at\s*>=/i);
        // The cold-start cutoff IS present (C-4 day-one guard)
        expect(appSql).toContain('p.created_at > p_cold_start_cutoff');
    });

    it('route pins — cold-start constant and batch cap are exactly the debated values', () => {
        expect(routeSrc).toContain('const DIGEST_COLD_START_UTC = "2026-09-16T00:00:00Z"');
        expect(routeSrc).toContain('const DIGEST_BATCH_CAP = 100');
        expect(routeSrc).toContain('const DIGEST_LOCK_TTL_SECONDS = 300');
    });

    it('the CONCURRENTLY index migration touches payouts exactly once, hnsw-precedent shape', () => {
        // r44-c review correction: the key is (status, created_at) — the
        // claim query has no farmer_id predicate; a farmer_id-leading index
        // could not serve the status+time scan it was added for.
        expect(indexSql).toContain('CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payouts_status_created');
        expect(indexSql).toContain('ON public.payouts (status, created_at)');
        // It must NOT contain DDL that cannot share a non-transactional file
        expect(indexSql).not.toMatch(/\bCREATE\s+TABLE\b/i);
        expect(indexSql).not.toMatch(/\bCREATE\s+OR\s+REPLACE\s+FUNCTION\b/i);
    });

    it('two-tree mirror — every A1 migration is byte-identical in both trees', () => {
        expect(appSql).toBe(rootSql);
        expect(indexSql).toBe(rootIndexSql);
    });
});
