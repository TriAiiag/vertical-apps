# fix(farmer): #145 — user_id identity mapping + payout gates (r181)

> **Branch:** `fix/r181-farmer-route-mapping-and-payout-gates` · 3 commits · HEAD `fe245bd`
> **Origin:** r180 adjudication of PR #146's AI route candidates (report: `docs/security/reviews/2026-11-05-r180-ai-route-candidates-adjudication.md` on the companion docs branch). This PR implements the **minimum safe patch** from that report §5 — it does **not** adopt either candidate file.

## What this fixes

Both `/api/farmer/context` and `/api/farmer/payout-setup` are currently broken for every caller (404/403) because `session.userId` (an `auth.users.id`) is compared against `farmers.id`, and — on the payout side — because the KYC gate reads a column that doesn't exist live. This PR:

**Identity (Issue #145):** every lookup resolves the farmer via `farmers.user_id = session.userId` (partial UNIQUE index), then writes target the returned entity id — the same pattern as `/api/products` and `/api/farmer/orders`. Client-supplied `farmer_id` is gone from the request type.

**Payout gates:**
- Self-verification closed: POST no longer stamps `payout_kyc_status='VERIFIED'` — the only legitimate writer is #142's admin workflow (`verify_farmer_payout_kyc`, same `VERIFIED/REJECTED/SUSPENDED` domain this gate reads).
- IFSC masked on GET (was raw there while POST masked it).
- **Alerts fire after the committed update** (was notification-before-commit — a failed write could announce a change that never happened). IFSC-only changes alert too.
- Input hardening: explicit `null` = not provided; trim + length caps; bank account 5–20 digits (also closes the ≤4-char mask-echo edge on the write side); 400 on malformed JSON and empty payloads.
- Error taxonomy: only `PGRST116` is a 404; schema/transient errors are logged 500s.
- Legacy ≤4-char bank values (readable from before validation existed) are nulled on GET instead of being echoed whole inside the `****`-mask (shadow-B SB-1).

**Context metrics (r180 §2):** `weeklyOrders` is a true 7-day count (was a 30-day count mislabeled weekly); `totalRevenue` counts only realized money (`orders.payment_status ∈ {PAID, COD_PAID}` and `status ≠ CANCELLED`, per the live CHECK domains) over all products including delisted ones; `sleepingCustomers` = 90-day customers minus 30-day customers (was hard-coded 0); `todaysCrops` lists active products only; every metric query fails loud (500) instead of collapsing to silent zeros; `cropPlantingDates` reads `crop_planting_dates` (the column onboarding writes).

## Evidence (local exit codes; CI check-runs down since 10/13)

| Gate | Result |
|---|---|
| New behavior tests (`src/__tests__/farmer/context-route.r181.test.ts`, `src/__tests__/payout/payout-setup-route.r181.test.ts`) | **20/20** — mocks return the real supabase-js 2.107.0 envelope `{success,error,data,count,status,statusText}` (verified live in r180), so destructuring regressions cannot pass |
| Red-leg proof | **13/16 of the original matrix FAIL against the pre-patch routes** (the 3 passes are 404/400 paths the old code already handled) |
| Phase-6 compliance (`test_phase6_compliance.py`) | **12/12** — eval untouched |
| Regression sweep (m5/payout/rls-audit/architecture-gates) | **136/136** |

## Ordering dependencies (declared, not hidden)

- **Bank envelope writes** (`bank_account_number_encrypted` / `bank_ifsc_encrypted`) require #143's chain to apply `20260825000005_encrypt_bank_fields.sql`. Current main already selects/writes those columns, so this PR introduces **no live regression in reachability** (the route 404s/403s today either way) — one behavioral nuance: pre-#143, GET shifts 404→500 on the farmer lookup because the select list includes the not-yet-existing `*_encrypted` columns and the new error taxonomy maps schema errors (42703) to 500 instead of 404. That is more honest, not less, and disappears when #143 lands.
- **Full POST unlock** requires #142's admin KYC workflow — until then the gate 403s for all farmers. Locked-but-correct beats broken-and-self-verifying.

## Known follow-ups NOT claimed here

CTX-N1 (the context route's only frontend caller sends no Authorization header — the feature needs auth plumbing on the consumer side), CTX-N2 (per-request admin client in `with-auth.ts`), PAY-N2/N3 (activate-payout-upi cron lacks a KYC re-check and uses an unconditional update — review comment filed for #142).

Refs: #145, #146, #103. Companion branch: `docs/r181-review-workflow-hardening`.
