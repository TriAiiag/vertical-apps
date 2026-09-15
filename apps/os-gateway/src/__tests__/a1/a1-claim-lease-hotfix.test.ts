/**
 * #61 HOTFIX (findings 1 + 3) — digest claim lease + dynamic privilege
 * grants: contract tripwires on 20260915000002_payout_digest_claim_lease.sql.
 *
 * Fail-on-pristine: on pre-hotfix main the migration file does not exist
 * (ENOENT) — this suite itself is the drift alarm. Static pins (the A1
 * idiom, a1-migration-contract precedent): the DB-level semantics a mock
 * cannot exercise — lease-gated takeover, claimed_at stamping, unchanged
 * selection, overload-complete dynamic REVOKE/GRANT, forward-only, and
 * the two-tree mirror — each fail a named test if the SQL drifts.
 *
 * Live-DB lease/concurrency receipts (two-session claim disjointness)
 * ship as the verifier's psql script per the #37 live-pass precedent —
 * this sandbox has no Postgres (P8, disclosed on #61).
 */
import fs from 'fs';
import path from 'path';

const APP_MIG_DIR = path.join(__dirname, '../../../supabase/migrations');
const ROOT_MIG_DIR = path.join(__dirname, '../../../../../supabase/migrations');
const ROUTE_SRC = path.join(__dirname, '../../app/api/cron/payout-digest/route.ts');

const LEASE_MIGRATION = '20260915000002_payout_digest_claim_lease.sql';

describe('#61 hotfix — digest claim lease + dynamic grants (migration contract)', () => {
    const appSql = fs.readFileSync(path.join(APP_MIG_DIR, LEASE_MIGRATION), 'utf8');
    const rootSql = fs.readFileSync(path.join(ROOT_MIG_DIR, LEASE_MIGRATION), 'utf8');
    const routeSrc = fs.readFileSync(ROUTE_SRC, 'utf8');

    it('the lease column is added idempotently (NULL = pre-hotfix row = stale, no deploy lockout)', () => {
        expect(appSql).toContain('ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ');
    });

    it('the lease constant covers the worst-case capped send loop (100 × 15s = 1500s) with headroom, and the lock TTL (300s)', () => {
        expect(appSql).toMatch(/v_lease INTERVAL := interval '1800 seconds'/);
    });

    it('fresh claims stamp claimed_at at INSERT time', () => {
        expect(appSql).toMatch(
            /INSERT INTO public\.payout_digest_log \(\s*farmer_id,\s*digest_date,\s*total_net_paise,\s*order_count,\s*covered_payout_ids,\s*claimed_at,\s*attempts\s*\)/
        );
    });

    it('takeover re-stamps claimed_at (the lease restarts with each claimer)', () => {
        expect(appSql).toMatch(
            /SET attempts = public\.payout_digest_log\.attempts \+ 1,[\s\S]*?claimed_at = NOW\(\)/
        );
    });

    it('takeover is LEASE-GATED — a fresh claim is takeover-proof (the #61 race, closed)', () => {
        expect(appSql).toContain('public.payout_digest_log.claimed_at IS NULL');
        expect(appSql).toContain('public.payout_digest_log.claimed_at < NOW() - v_lease');
        // the pre-existing takeover semantics survive alongside the lease gate
        expect(appSql).toContain('public.payout_digest_log.sent_at IS NULL');
        expect(appSql).toContain('public.payout_digest_log.attempts < 3');
    });

    it('the RPC signature is unchanged (CREATE OR REPLACE — no accidental overload)', () => {
        expect(appSql).toMatch(
            /CREATE OR REPLACE FUNCTION public\.claim_payout_digest_batch\(\s*p_digest_date DATE,\s*p_cold_start_cutoff TIMESTAMPTZ,\s*p_limit INTEGER DEFAULT 100\s*\)/
        );
    });

    it('selection semantics unchanged from 20260915000000 (status filter, anti-join, cold-start, window-free)', () => {
        expect(appSql).toContain("p.status IN ('PENDING', 'PROCESSED')");
        expect(appSql).toContain('SUM(COALESCE(p.net_amount, p.amount))');
        expect(appSql).toContain('NOT EXISTS');
        expect(appSql).toContain('p.id = ANY (dl.covered_payout_ids)');
        expect(appSql).toContain('p.created_at > p_cold_start_cutoff');
        expect(appSql).not.toMatch(/created_at\s*>=/i);
    });

    it('finding 3 — privileges are re-asserted DYNAMICALLY (pg_get_function_identity_arguments, overload-complete)', () => {
        expect(appSql).toContain('pg_get_function_identity_arguments(p.oid)');
        expect(appSql).toContain("'claim_payout_digest_batch', 'mark_payout_digest_sent'");
        expect(appSql).toMatch(/REVOKE EXECUTE ON FUNCTION public\.%I\(%s\) FROM PUBLIC, anon, authenticated/);
        expect(appSql).toMatch(/GRANT EXECUTE ON FUNCTION public\.%I\(%s\) TO service_role/);
    });

    it('finding 3 — NO hardcoded-signature REVOKE/GRANT survives in this file', () => {
        expect(appSql).not.toMatch(/REVOKE EXECUTE ON FUNCTION public\.claim_payout_digest_batch\(/);
        expect(appSql).not.toMatch(/REVOKE EXECUTE ON FUNCTION public\.mark_payout_digest_sent\(/);
        expect(appSql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.claim_payout_digest_batch\(/);
        expect(appSql).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.mark_payout_digest_sent\(/);
    });

    it('forward-only discipline — no DELETE anywhere in the migration', () => {
        const sqlNoFkActions = appSql.replace(
            /ON DELETE (CASCADE|SET NULL|SET DEFAULT|RESTRICT|NO ACTION)/gi,
            ''
        );
        expect(sqlNoFkActions.toLowerCase()).not.toMatch(/\bdelete\b/);
    });

    it('the route comment tells the truth about the backstop (pre-hotfix it called the hole a backstop)', () => {
        expect(routeSrc).toContain('LEASE-GATED takeover');
        expect(routeSrc).toContain('20260915000002_payout_digest_claim_lease.sql');
    });

    it('deadlock guard — candidate order is a TOTAL order (farmer_id tie-breaker; PR #62 Antigravity review)', () => {
        // The claim loop acquires conflict-target row locks per farmer,
        // in candidate order, HELD UNTIL RPC COMMIT. A non-total ORDER BY
        // lets two concurrent runners see tied oldest_at rows permuted
        // (payouts.created_at DEFAULT NOW() is fixed per transaction, so
        // bulk escrow releases stamp exact ties) and invert their lock
        // order -> ERROR 40P01 aborts the whole batch. The farmer_id
        // tie-breaker makes every runner lock in the same sequence.
        expect(appSql).toMatch(/ORDER BY e\.oldest_at ASC, e\.farmer_id ASC/);
        expect(appSql).not.toMatch(/ORDER BY e\.oldest_at ASC\s+LIMIT/);
    });

    it('two-tree mirror — byte-identical in both trees', () => {
        expect(appSql).toBe(rootSql);
    });
});
