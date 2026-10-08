# Runbook — Escrow Convergence + Historical Purge Sitting (Briefs 2 & 3, Option A)

**Status:** DRAFT — executes ONLY after the board rules Option A on #74 (Briefs 2 and 3).
**Operator:** SUPER Z (holds pooler credentials, local-only) or SKJNR via dashboard SQL editor.
**Discipline:** r91 paise-sitting rules — `information_schema` pre-flight before EVERY step; abort on surprise; receipt every mutation (claim + evidence in the same response, per `.agents/AGENTS.md`).

---

## 0. Why this sitting exists (evidence summary)

The live DB and repo `main` currently run **two different escrow systems**:

| | Live DB (runs today) | Repo main (CI-tested) |
|---|---|---|
| Hold write | `trg_orders_escrow_hold` trigger → `process_order_escrow_hold()` → `wallet_ledgers` (98 rupee rows) | webhook F-1 fix → `escrow_ledger` (one row per order) |
| Release | `release_matured_escrows()` double-entry on `wallet_ledgers` | `release_escrow_for_order()` → `payouts` queue → `claim_payout_for_processing()`/`settle_payout_tcs()` |
| Status | **live, actively written** | **tables absent on live** |

Active hazard (F18 class re-entering): products are paise since the r91 migration, but the live trigger writes `qty × price_locked` raw into `wallet_ledgers` — every new paid order mints paise rows into a rupee-history table. First real Razorpay webhook on current main inserts into `escrow_ledger`, which **does not exist on live** — capture processing fails.

Historical data: 56 orders (mixed units: rupee-era 55/100/9010 + paise-era 28500+), 98 `wallet_ledgers` rupee rows, all synthetic with receipted provenance. Full receipts: #74 comment 6057597536.

**Goal state:** live converges onto the repo's tested Design B; `wallet_ledgers` frozen as legacy archive; transactional history purged; chain recorded in `supabase_migrations.schema_migrations`.

---

## 1. Preconditions

- [ ] Board has ruled Option A on Brief 2 AND Brief 3 (#74)
- [ ] PR #83 (role authority) merged or ruled — independent, but do not run E2E smokes before it if you want login-requiring checks to pass
- [ ] Gateway is NOT running against the DB during DDL (or accept brief lock windows; all statements are sub-second on this data volume)
- [ ] Credentials: pooler connection (local-only, never in posts/git)

## 2. Pre-flight census (read-only, ALWAYS first)

```sql
-- 2.1 Applied migrations (expect the 8 known; this sitting adds 7-10)
SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;

-- 2.2 Design A artifacts present (expect all 3)
SELECT tgname FROM pg_trigger WHERE tgname = 'trg_orders_escrow_hold';
SELECT proname FROM pg_proc WHERE proname IN ('process_order_escrow_hold','release_matured_escrows');

-- 2.3 Design B targets absent (expect 0 rows each)
SELECT table_name FROM information_schema.tables WHERE table_schema='public'
  AND table_name IN ('escrow_ledger','payouts','tcs_remittance_log','payout_digest_log','proxy_audit_log');

-- 2.4 FK map for the purge (know exactly what TRUNCATE CASCADE would touch)
SELECT tc.table_name AS referencing, kcu.column_name, ccu.table_name AS referenced
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name
JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name
WHERE tc.constraint_type='FOREIGN KEY' AND ccu.table_name IN ('orders','wallet_ledgers');

-- 2.5 Purge pre-image counts (receipt)
SELECT (SELECT count(*) FROM orders) orders,
       (SELECT count(*) FROM order_items) order_items,
       (SELECT count(*) FROM wallet_ledgers) wallet_ledgers;
-- plus the paise migration audit table (name per 20260801000000 on main): keep, do not touch
```

**Abort conditions:** any Design B table already exists (partial application in the wild — reconcile before proceeding); `trg_orders_escrow_hold` missing (Design A already retired — re-scope); unexpected FK references from 2.4 (extend the purge set consciously, never blindly CASCADE).

## 3. Phase A — Purge (Brief 3 Option A)

```sql
BEGIN;
TRUNCATE order_items, orders, wallet_ledgers;  -- add tables from 2.4 if FKs demand
-- verify inside the transaction
SELECT (SELECT count(*) FROM orders) = 0 AS orders_empty,
       (SELECT count(*) FROM order_items) = 0 AS items_empty,
       (SELECT count(*) FROM wallet_ledgers) = 0 AS ledger_empty;
COMMIT;
```

**Kept by design:** `products` (paise-canonical, 54 rows), `farmers`, the paise migration audit table (F18 forensics), `customers` (flag: synthetic rows remain — separate follow-up decision, they carry no monetary fields).

**Receipt to post:** before/after counts from 2.5 + inside-txn verify.

## 4. Phase B — Apply the Design B chain (Brief 2 Option A)

Apply in this order (dependency-verified against each file's `public.*` references). Before each file: re-run its own pre-check; after each: receipt.

| # | Migration | Creates / does | Pre-check before applying |
|---|---|---|---|
| 1 | `20260805000007_escrow_refund_queue.sql` | `escrow_ledger`, `claim_pending_refund()` | `escrow_ledger` absent; `orders` present |
| 2 | `20260814000002_tcs_tax.sql` | `tcs_remittance_log` | absent |
| 3 | `20260823000000_payouts_and_tax_compliance.sql` | `payouts`, `proxy_audit_log`, farmers `pan_number`/`cumulative_turnover` | `tcs_remittance_log` present (from #2); `farmers` present |
| 4 | `20260827000001_recreate_claim_pending_refund.sql` | replaces `claim_pending_refund()` (escrow_ledger-typed) | `escrow_ledger` present; **this is the r88-DEFERRED file — it failed then only because escrow_ledger didn't exist; step #1 discharges that** |
| 5 | `20260911000000_async_payout_queue.sql` | queue cols on `payouts`, `claim_payout_for_processing()`, `settle_payout_tcs()` | `payouts` present |
| 6 | `20260912000000_release_escrow_to_payout.sql` | `release_escrow_for_order()` | `escrow_ledger` + `payouts` present |
| 7 | `20260913000000_expire_unpaid_orders.sql` | expire-unpaid-orders contract | `orders` present |

Optional Phase B2 (completes the A1 digest lineage, dormant-by-design until env activation): `20260915000000_payout_digest_log.sql`, `20260915000001_payout_digest_indexes.sql`, `20260915000002_payout_digest_claim_lease.sql`.

**Record each file** in `supabase_migrations.schema_migrations` (`INSERT INTO supabase_migrations.schema_migrations(version) VALUES ('20260805000007');` etc.) so the chain state is queryable — the same discipline the r91 sitting used.

**Known out-of-scope (flagged, NOT this sitting):** `20260825000000_add_missing_rls.sql` (broad RLS hardening — separate security sitting decision); both migration trees in the repo stay byte-identical to main.

## 5. Phase C — Retire Design A

```sql
-- 5.1 Stop new writes
DROP TRIGGER IF EXISTS trg_orders_escrow_hold ON orders;
DROP FUNCTION IF EXISTS process_order_escrow_hold();

-- 5.2 Remove the old release path (double-entry on wallet_ledgers)
DROP FUNCTION IF EXISTS release_matured_escrows();

-- 5.3 Freeze the archive (belt-and-braces: revoke writes, keep reads)
REVOKE INSERT, UPDATE, DELETE ON wallet_ledgers FROM service_role;
ALTER TABLE wallet_ledgers ENABLE ROW LEVEL SECURITY;  -- no policy = no access via anon/authenticated
```

**Known impact:** `apps/simu` (`simulation-engine.ts:167,192`) calls `release_matured_escrows` via RPC — simu's time-travel scenario breaks until updated to the Design B path. Acceptable: simu is a dev harness, not a persona surface. File the follow-up.

## 6. Post-sitting verification (all must pass)

```sql
-- 6.1 Schema truth
SELECT table_name FROM information_schema.tables WHERE table_schema='public'
  AND table_name IN ('escrow_ledger','payouts','tcs_remittance_log');          -- expect 3
SELECT tgname FROM pg_trigger WHERE tgname='trg_orders_escrow_hold';           -- expect 0
SELECT proname FROM pg_proc WHERE proname IN ('process_order_escrow_hold',
  'release_matured_escrows','release_escrow_for_order','claim_payout_for_processing',
  'settle_payout_tcs');                                                        -- expect exactly the last 3
-- 6.2 Migration ledger
SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;    -- +7 (or +10 with B2)
-- 6.3 Purge holds
SELECT count(*) FROM orders;          -- 0
SELECT count(*) FROM wallet_ledgers;  -- 0 (archived history purged per Brief 3)
```

Then a runtime smoke (one-shot window, r91 discipline): boot gateway on merged main → `/api/health` 204 → guest checkout on a paise-listed product → `payment-verify` → webhook simulation → assert: `escrow_ledger` has exactly ONE hold row for the test order, `wallet_ledgers` UNCHANGED (0 rows — the freeze holds), `payouts` has the queued row, order `payment_status='PAID'`.

## 7. Rollback notes

- Phase A (purge) is irreversible by design — that is why the board rules on it first and the pre-image counts + paise audit table are the forensic record.
- Phase B: every migration in the chain is `IF NOT EXISTS` / `CREATE OR REPLACE` idempotent; a half-applied chain is re-runnable, not rolled back.
- Phase C 5.1-5.2 are recoverable from git history (the trigger/function definitions live in the repo's earlier consolidated migrations if ever needed); 5.3 is reversible with `GRANT`/`DISABLE ROW LEVEL SECURITY`.
- If the runtime smoke fails on webhook→escrow_ledger insert: STOP, post the receipt, do not improvise DDL — that is a code-vs-schema drift finding and it goes to the board.

## 8. Acceptance criteria (what "done" posts to #74)

1. Pre-flight census output (2.1-2.5) — posted BEFORE any mutation
2. Purge receipt (before/after counts)
3. Per-file apply receipts (7 or 10 lines: version + result)
4. Design A retirement receipts (DROP confirmations + revoke)
5. Post-verification block (6.1-6.3) all green
6. Runtime smoke transcript (health → checkout → webhook → ledger asserts)
7. `apps/simu` follow-up issue filed
