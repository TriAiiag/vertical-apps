# REVIEW-NOTES — Audit of branch `feat/phase-4-security-and-rls-hardening` (pre-merge review of the upcoming PR)

**Date:** 2026-08-25 · **Base:** `eb0e4a2` (main) · **Branch commits:** `5dea0c3` + `3ced567`
**Auditor scope:** every file in the branch diff, run against the repo's own oracles.

## 1. Verdict

**Merge with one one-line test fix.** The branch is the corrected Phase-4 changeset
(mine, byte-identical SQL) plus an independent re-implementation of the code layer
plus two test-infra deltas. The code layer is functionally equivalent to the
audited correction — most file diffs vs. the reference correction are comments
only. The SQL (source of truth for the contract) is byte-identical across all
three migrations.

| Area | Verdict |
|---|---|
| 3 migrations (`2026082500000{0,1,2}`) | **byte-identical to the corrected deliverable** — 24-table RLS (D-3), app_metadata role claims (D-1), `process_guest_checkout` PART 4 (D-2) |
| Code layer (persister, api-keys routes, AI routes, pii-stripper) | **functionally equivalent** — dual-path dispatch correct against the SQL contract; DRIFT contract test passes; A-3 property holds (zero Chinese-model registrations in `model-instances.ts`) |
| `requireUserSession` added to eval guard list | **legitimate** — real guard (`route-guards.ts:230`), genuinely called by the 2 new routes; fixes a gap the reference correction left (route-auth eval would have failed) |
| `eval_results.json` 89/89 | mechanically verified: route-auth eval re-run → score 1, "All 94 routes protected"; 12 migration definitions consistent. Same structural caveat as always: grep denominator + 27 DB tests still skip without `JAYEON_DATABASE_URL` |
| Adapter | **8/8 PASS, exit 0** (re-run on this branch); pytest 57 passed / 27 skipped / 2 known M-2 fails — identical to reference |

## 2. The one defect: stale C-2 call signature (CI-breaking at DB time)

`.agents/evals/behavioral/tests/test_C2_negative_quantity.py` line 120 still calls
`process_checkout` with the **pre-S-4 13-param shape** (`p_customer_name := …`).
The migration this very branch ships redefines `process_checkout` as **10 params**
(identity from `auth.uid()`). With a real Postgres the call raises
`function public.process_checkout(p_customer_name, …) does not exist`, and the
test's own "wrong reason" guard fails:

```
C-2 BYPASS: exception raised for the wrong reason:
function public.process_checkout(...) does not exist
```

So every C-2 DB test will FAIL in CI once the Postgres service container wires
up — the exact scenario this framework exists for. This is the D-1 failure
pattern again (artifact not updated alongside its migration), caught by the
"wrong reason" assertion — the guard did its job.

**Fix (1 line):** call `process_guest_checkout` in `_call_process_checkout`
(it is the function that kept the 13-param phone-identity contract). The
corrected file ships alongside this note.

## 3. Their two genuine additions (both keep)

- **`pg_class`/`pg_namespace` live-RLS query** (`3ced567`) — catalog-truth query,
  equivalent-or-better than `pg_tables`; `result is None → continue` is sound
  (a missing table cannot leak data — that's a DRIFT concern, not S-2).
- **`CRON_SECRET` audit-logging header** in `api-keys/generate` — server-side
  fetch to `/api/logs` matching the `route-guards.ts` audit pattern; secret
  never leaves the server.

## 4. Gaps worth noting (non-blocking)

- **Audit trail missing from the branch:** `REVIEW-NOTES-PHASE4.md` and the
  Sprint Q `task.md` entries are not in the branch — the red-team history
  (3 defects found + falsifiability evidence) should ride along in the PR.
- **`eval_results.json` explanations** remain terse; 89/89 still counts grep
  passes and no-DB skips. The honest on-merge number is: behavioral 57 passed /
  27 skipped (DB) / 2 failed (M-2, open) + grep evals passing.
- **M-5** placeholder SPKI hashes still need real values before any release
  build (expiration valve `2027-03-01` is the safety net).
- **M-2** (plaintext localStorage token) still open, unchanged.

## 5. Reproduction

```
git fetch && git worktree add ../pr4-review origin/feat/phase-4-security-and-rls-hardening
cd ../pr4-review
python3 -m pytest .agents/evals/behavioral/tests/ -q --tb=no
  → 2 failed (M-4/M-2 known-open), 57 passed, 27 skipped
python3 .agents/evals/jayeon_evals_behavioral.py
  → BEHAVIORAL EVAL SCORE: 8/8 passed, exit 0
# C-2 defect: set JAYEON_DATABASE_URL → test_invalid_quantity_rejected[qty=-1]
# fails with "function public.process_checkout(...) does not exist"
```
