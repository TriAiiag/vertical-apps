# R181-SHADOW-PATCH — verbatim dispatch

Dispatched 2026-11-05, Task tool, subagent_type=general-purpose, model=sonnet (executed on glm-5.3). Target: the committed-but-unpushed patch `11fed04` (later followed by `5150be9` and `fe245bd` after adjudication).

---

You are ADVERSARIAL SHADOW B (Task ID: R181-SHADOW-PATCH). Your job: attack a patch BEFORE it is pushed. Find any defect that would embarrass the author after merge. Research only — do NOT modify/create/delete files, do NOT run network calls, do NOT use credentials.

THE PATCH: /home/z/my-project/r181-work/patch.diff (982 lines, unified diff). Read it fully. It modifies two Next.js API routes + adds two jest test files in a repo at /home/z/my-project/r181-work/repo (already committed as 11fed04 on branch fix/r181-farmer-route-mapping-and-payout-gates, based on origin/main 902d900). You may read any file in that repo for context (e.g. apps/os-gateway/src/lib/security/with-auth.ts, lib/api-utils.ts, src/__tests__/__mocks__/, package.json).

VERIFIED GROUND TRUTH (proven live in r180, take as fact):
- Live public.farmers columns include: id, name, phone, language, planting_dates, crop_planting_dates, user_id (partial UNIQUE index), name_telugu, payout_upi_pending, payout_upi_change_requested_at, payout_upi_id, bank_account_number, bank_ifsc_code, payout_kyc_status (TEXT default 'UNVERIFIED'). NOT on live (arrive with unapplied migration 20260825000005 / PR #143): bank_account_number_encrypted, bank_ifsc_encrypted. NOT existing anywhere: farm_name, location, name_te, preferred_language, kyc_status.
- Live orders CHECK: status ∈ {PENDING_HARVEST, IN_VERIFICATION, HARVESTED, OUT_FOR_DELIVERY, COMPLETED, CANCELLED}; payment_status ∈ {COD_PENDING, COD_PAID, PENDING, PAID, FAILED, REFUNDED, REFUND_INITIATED}.
- order_items: quantity NUMERIC(10,2), price_locked INTEGER (paise), FK product_id→products ON DELETE RESTRICT (live).
- supabase-js 2.107.0 result envelope: {success, error, data, count, status, statusText}.
- The patch's tests were run: 16/16 pass on the patch; 13/16 fail against the pre-patch routes (red-leg proven); Phase-6 python compliance 12/12; m5/payout/rls-audit/architecture sweep 133/133.

KNOWN ACCEPTED TRADE-OFFS (do NOT re-report these):
- The payout route still selects/writes *_encrypted columns that are absent from TODAY's live schema until PR #143 applies them (target-state alignment; ordering documented in the PR body). Pre-#143 live behavior: GET 404s, POST 403s at the KYC gate — no regression vs current main which 404s/403s anyway.
- The KYC gate 403s for ALL farmers until PR #142's admin verification workflow lands (by design — self-verification removed).
- farm/location remain hard-coded product placeholders (no backing columns; frontend reads them).
- The cron activate-payout-upi KYC gap + lost-update race are OUT of this patch's scope (being reported to #142 separately).
- with-auth.ts per-request admin client (CTX-N2) and useFarmCompanion missing Authorization header (CTX-N1) are pre-existing, out of scope.

ATTACK VECTORS (hunt beyond the accepted list):
1. Logic errors in the new metric code: 7-day/30-day/90-day windows, activeCustomers/sleepingCustomers derivation (date-string comparison of created_at vs ISO strings — timezone pitfalls? quarterOrders filter uses string >= comparison — is that safe for timestamptz strings? what about orders with NULL created_at?), sleepingCustomers = max(0, quarter - active) — can this double-count or go wrong when a customer ordered only >30d ago but twice?
2. The revenue query: embed 'orders!inner(payment_status, status)' from order_items — is the embed name right (FK order_items.order_id → orders)? Does .in('orders.payment_status', ...) filter syntax work in PostgREST v12? Could the embed change row multiplicity (order_items × orders = 1:1 via FK, so no fan-out — verify)?
3. Number(i.quantity) — quantity is NUMERIC(10,2) arriving as string from PostgREST; price_locked INTEGER arrives as number. Any NaN risk? Rounding?
4. The payout GET: mask(farmer.bank_account_number_encrypted || farmer.bank_account_number) — if encrypted envelope is present but corrupt, real maskField catches → '****' → null. With the MOCKED crypto in tests, is any assertion weaker than it looks (e.g., P1 asserts no raw leak — but does the mock mask faithfully reproduce real maskField edge cases like ≤4-char values? does the PATCH's validation prevent ≤4-char account numbers on the WRITE side only — what about pre-existing legacy short values read on GET)?
5. POST: events order assertion — 'update' is pushed when update() is CALLED (mock), but the real route awaits the update chain; is 'alert after update' actually proven (call-time vs commit-time)? In the real SDK, .update()...await resolves AFTER commit — but the mock pushes at call time. Does any test assertion overstate what it proves?
6. Missing test coverage: what important behavior of the new code has NO test? (e.g., IFSC toUpperCase normalization on GET? rate-limit 429 path? updated_at stamping? UPI length cap? trim behavior?)
7. TS type-safety holes the ts-jest strict pass might still allow (any casts, non-null assertions).
8. Response-contract compatibility: compare the context route's response keys against what apps/os-gateway/src/components/shared/_utils/farm-companion.utils.ts and useFarmCompanion.ts read (read those files) — any key the frontend expects that the patch changed/removed? Same for payout-setup consumers (search for callers).
9. apiSuccess/apiError shape: does anything new depend on headers/status the helpers don't set?
10. Anything in the diff that touches code outside the dispatch scope (should be only the 2 routes + 2 test files).

RETURN FORMAT (single final message, under 800 words):
## Verdict
SHIP (no blocking defects) | FIX-FIRST (list them)
## Blocking defects (if any)
- [SB-1] severity | claim | exact evidence (file+line or diff hunk) | how to reproduce/falsify
## Non-blocking observations
- same format
## Test-coverage gaps worth one more test each
- bullet list
Be precise; quote the diff.
