# REVIEW-NOTES.md — Audit of the External "Behavioral Eval Framework" Submission

**Date:** 2026-08-25 · **Repo state audited:** commit `6ecc999` (GitHub main)
**Method:** every claim verified against source (Hallucination-Detector hat),
the submission's own tests executed against main, malicious-content scan of
all 15 files (clean — no exfiltration; subprocess/socket usage is legitimate
dev-server/test infrastructure).

## 1. Claim-by-claim verdicts

| Submission claim | Verdict | Evidence |
|---|---|---|
| "4 of 6 tested P0s have critical runtime bypasses" | **REFUTED** | Their own tests run against main: 28 pass / 6 fail — and the 6 failures are NOT the claimed bypasses (see §2) |
| C-2 negative-quantity bypass | **REFUTED** | Guard at `init_schema.sql:296-297`; their own C-2 tests pass |
| C-2/S-12 signature mismatch (as stated) | **REFUTED as stated** | OrderPersister's 13 args match init_schema. (The REAL signature bug is different — see §3) |
| O-7 order-not-found returns 200 on DB error | **REFUTED** | `webhook/route.ts:101-110` splits PGRST116 (missing→200) from DB error (→503); their O-7 tests pass |
| L-6 payouts table missing | **REFUTED** | `20260823000000_payouts_and_tax_compliance.sql` creates it; their own L-6 schema tests pass |
| M-4 Bearer never sent | **REFUTED** | `Authorization: Bearer` present at every cited line (PR #22 fix) |
| Expected "4 FAIL, 2 PASS" | **REFUTED** | Actual: 4 PASS, 2 NOT-RUN, 1 FAIL (M-2 open finding), plus DRIFT |

## 2. Why the 6 actual test failures were not real bypasses

1. `test_indian_fy_calculation` ×3 — **FABRICATED.** The test's
   `_route_fy_start_year()` is `return date.year`: it hardcodes the buggy
   formula it imagines instead of reading the route. The actual route
   (`payout/route.ts:26`) already implements the correct April-1 boundary:
   `now.getMonth() < 3 ? currentYear - 1 : currentYear`. The test can never
   pass on any codebase — an unfalsifiable tautology.
2. `test_cron_updates_cumulative_turnover` — **FALSE POSITIVE.** The regex
   forbade the newline between `.from('farmers')` and `.update(` that
   Prettier formatting produces. The route does update
   `farmers.cumulative_turnover` (route.ts:82-84).
3. `test_token_not_in_plaintext_localstorage` /
   `test_app_uses_encrypted_storage` — **TRUE POSITIVE, MISLABELED.** The
   token is indeed in plaintext localStorage — but M-2 was never claimed
   closed in `task.md`. It is an open finding, not a "bypass of a closed P0."

Timeline incoherence: the submission cites the 81/81 score (post-PR#22 state)
while describing pre-PR#21/#22 code. That state never existed at that score.
The CI workflow shipped with a corrupted `branches: ain]`; `adapters/` and
`fixtures/` dirs were empty despite being advertised.

## 3. The real bugs the submission MISSED (found during this audit)

- **DRIFT-1 (P0):** consolidated migration `20260818100004` drops ALL
  `process_checkout` overloads and recreates an 11-param single-product
  JSONB variant, while `OrderPersister` calls the 13-param multi-item UUID
  form. On any DB built from the canonical chain, every checkout fails
  (PostgREST 40418). Their signature test validated against `init_schema`
  only — certifying the wrong contract.
- **DRIFT-2 (P0):** `OrderPersister` writes `checkout_idempotency.response_body`;
  the table defines `response`. Every idempotency-cache insert fails at
  runtime.
- **DRIFT-3 (P0):** the consolidated RPC INSERTs into phantom columns
  (`customers.name`, `customers.phone`, `order_items.unit_price`,
  `order_items.created_at`) — it would fail even if the signature matched.

**Fix:** `supabase/migrations/20260824000000_fix_process_checkout_contract_
and_idempotency_columns.sql` (mirrored to `apps/os-gateway/supabase/migrations/`).

## 4. Falsifiability demonstration (Phase-10 rule)

```
UNPATCHED chain (33 migrations, through 20260823):
  test_DRIFT_checkout_contract.py — 4 FAILED, 2 SKIPPED  ✓ fails on unpatched

PATCHED chain (34 migrations, incl. 20260824000000):
  test_DRIFT_checkout_contract.py — 4 PASSED, 2 SKIPPED ✓ passes on patched
```

## 5. What was kept, fixed, and added in the cleaned framework

| Component | Action | Reason |
|---|---|---|
| conftest.py | REWRITTEN | `JAYEON_DATABASE_URL` support (no Docker requirement); migration failures recorded, never silently swallowed; `api_client` no longer pretends raw Postgres can back supabase-js |
| S1/O7/I18N tests | KEPT | verified honest; they pass on main |
| C2 test | FIXED | app-exact 13-param exploit call; guard check against FINAL definition |
| L6 test | FIXED | FY test now extracts the route's actual expression; turnover regex newline-tolerant; PAN test extracts actual PAN_REGEX; TCS constants anchored to tcs-service.ts |
| M4 test | FIXED | M-4 assertions kept (pass); M-2 marked `open_finding` (real, open — reported not hidden) |
| DRIFT test | ADDED | the actual P0s (signature, return type, idempotency columns, phantom columns) + live-DB contract checks |
| adapter | REWRITTEN | 3-state verdicts (PASS/FAIL/NOT-RUN); NOT-RUN no longer silently scores PASS |
| CI workflow | FIXED | corrupted `branches: ain]` → `[main]`; Postgres service container provides JAYEON_DATABASE_URL |

## 6. The meta-lesson (refined)

The submission's thesis — "grep evals give false confidence; you need
runtime verification" — is correct and matches this repo's own philosophy.
Its evidence was not. The professional bar is falsifiability: a test must
be able to fail. The FY test could never fail-and-pass; therefore it was
never evidence.

Three verification layers, each with a falsifiability requirement:
1. Static/contract evals — must fail on a known-bad snapshot.
2. Behavioral evals — must fail on unpatched, pass on patched (demonstrated in §4).
3. Red-team review — every REFUTED/VERIFIED claim cites file:line.
