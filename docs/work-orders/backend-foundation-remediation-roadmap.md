# Backend Foundation Remediation Roadmap — WO-BF-001 (2026-11-05)

> **【r1 amendment 2026-11-06】** Correction round r1 added **WO-0b** (F-14 checkout RPC trust boundary — P0), superseded WO-1's MIG-N2 index step (F-15 design decision), upgraded PAY-N19 to a WO-3 must-fix with a verified patch shape, re-scoped WO-7 (CUSTODY-1 resolved), and added the named-branch fast-forward to the owner-decision list. See `docs/reviews/WO-BF-001-phase0-correction-log-r1.md`.

Sequenced, bounded work orders. Preconditions are hard. Every WO: regression-first (failing test before fix), red→green evidence archived, small diffs, no mixing of unrelated migration/security/UI work. **No production changes without owner approval; no merges until WO-0/WO-0b and the WO-2 decision.**

## STEP 0 — WO-0: Close the trust-truth holes (DB-only, before any merge)

**Scope:** `supabase/migrations/20261105000000_wo_bf_001_trust_truth_lockdown.sql` (+ mirrored tree) —
1. `REVOKE UPDATE(payout_kyc_status), INSERT(payout_kyc_status) ON public.farmers FROM anon, authenticated;` and `REVOKE UPDATE(role) ON public.profiles FROM anon, authenticated;` + drop blanket table UPDATE grants where they exist.
2. `BEFORE UPDATE OF payout_kyc_status` trigger on farmers rejecting changes unless initiated by the verify-RPC path (mirror the catalog-enumeration discipline PR #142 already uses for functions); equivalent guard for `profiles.role`.
3. r239 permissive-policy sweep (F-02): drop/replace the 27 client-role permissive policies (farmers public read → column-restricted public profile view or removal; saved_addresses/wishlists/wishlist_items true-reads → owner/phone-claim policies that already exist alongside; profiles public read → public-fields-only; customers ALL→authenticated → owner-scoped; field_observations duplicate cleanup; lying-name audit).
4. Storage: owner-prefix WITH CHECK for farm_videos/review_images INSERT; set jayeone-vault + purity_records private; fix #143's `public-uploads` FOR ALL → FOR SELECT public + owner writes (edit the PENDING file — allowed).
- **Acceptance:** red-first RLS negative tests (distinct identities) for farmers PATCH-own-row, profiles role PATCH, anon GET on each swept table (fail before, pass after); HTTP-layer PoC on staging clone for F-01/02/03; full policy dump diff (157 → target set) committed.
- **Why first:** PR #142's entire KYC architecture and 35 admin files key on these columns; merging gates before locking the truth they read ships decorative security.

## STEP 0b — WO-0b: 【r1 NEW】 Close the checkout money-boundary (F-14, DB-only, before any merge)

**Scope:** `supabase/migrations/20261106000000_wo_bf_001_checkout_trust_boundary.sql` (+ mirrored tree) —
1. `process_checkout`: recompute canonical totals inside the RPC from `products` (accept product_id + quantity only in `p_items`; derive `price_locked` server-side; derive `total_amount` from the computed sum + validated discount) — or reject mismatching caller totals.
2. Restrict accepted `p_payment_status` to non-terminal states (`PENDING`/`COD_PENDING`); terminal transitions (`PAID`/`FAILED`/refund states) only via the webhook / admin RPCs (which already exist and are service-role-gated).
3. Extend the webhook's amount-reconciliation to cover already-PAID arrivals (do not skip the amount check on the "already processed" path).
4. Red-first regression: direct RPC as `authenticated` with fabricated total/price/PAID → rejected or canonical-corrected (test replicates the committed clone repro `phase0-r1-evidence/results.json`).
- **Why first (with WO-0):** release/payout amounts aggregate `order_items × price_locked` and COD holds trust `orders.total_amount` — every downstream money consumer inherits caller-fabricated values until this lands.

## WO-1: Merge PR #143 (migration-chain repair)

- Preconditions: WO-0/WO-0b merged (or explicitly ordered same-train); MIG-N1 quantification done (~~p29 dump attached to this audit~~ **r1: re-derived and committed as `phase0-r1-evidence/policy_grant_census.json`**); ~~add `orders.farmer_id` index (MIG-N2) in the same PR~~ **【r1: SUPERSEDED — do NOT index/populate `orders.farmer_id`; make the F-15 ownership-design decision first (derive via `order_items → products.farmer_id`, or a normalized order–farmer relation) and rework the farmer order-read policy accordingly, with real checkout-path tests incl. a two-farmer cart】**.
- Actions: set `SUPABASE_DB_URL` Actions secret (expect drift-monitor RED → large auto-PR from the real 80↔87 drift — pre-announce, that PR becomes the reconciliation record); merge; apply chain to live in a maintenance window with the 28/30 rehearsal runbook; verify ledger records 87→(91 after WO-3).
- Rollback: forward-repair only (migrations are convergent/idempotent per audit); snapshot before.

## WO-2: KYC-gate product decision (F-06) — OWNER DECISION REQUIRED

- Decide: **Conditional-C (recommended)** — keep r181-app's config-time gate until WO-5 (F-07 fix) lands in the same train, then adopt Option A (use-time only) as end-state. Block "Option A merged while F-07 unfixed".
- Record the decision in both PR bodies; delete the loser test (wo-e L344-352 vs r181 P3).

## WO-3: Merge PR #142 (money/KYC/COD)

- Preconditions: WO-0, WO-1, WO-2.
- Same-PR additions: wire `test_async_payout_queue.py` into the behavioral registry (F-09); fix NULL-unsafe COD guards + update the wo-e pin together (`IS DISTINCT FROM`, QA-N3+PAY-N18); add partial-unique PENDING-hold index (M-5); cron `kyc_hold` guard test (QA-N6); KYC evidence validation in verify RPC (PAY-N13); `FOR SHARE` on settle's gate-3b farmers read **【r1: race clone-confirmed; fix verified — now a MUST-FIX, not an addition candidate】** + the same treatment for the release-time KYC read (`20261104000000:145-148`) + a recurring quarantine sweeper for stranded PENDING rows; cron catch-path state guard (PAY-N20); drift-monitor failure→issue step + secret-check-first (OPS-N9).
- Re-stamp `eval_results.json` at merge SHA, clean tree.

## WO-4: Land r181-app (farmer routes) as a PR

- Open PR (triggers CI — currently 0 runs on branch); rebase over #142's route per WO-2 decision; keep the 15 audited hardenings (identity mapping, mask-echo guard, error taxonomy, alert-after-commit, IFSC alerts); fix API-N4 (POST `bank_ifsc_masked` length guard); add live-schema contract test (route columns ⊆ live snapshot); integration test no-Bearer→401.
- Follow-ups filed: CTX-N1 frontend fix is WO-6 (out of this branch's scope).

## WO-5: activate-payout-upi cron hardening (F-07)

- KYC conjunct + `.eq('payout_upi_pending', readValue)` CAS + per-row error accounting + tests (SUSPENDED farmer's staged UPI not activated — fails today).
- **Gate for WO-2's Option A end-state.**

## WO-6: Frontend auth plumbing (CTX-N1)

- Attach `Authorization: Bearer ${session.access_token}` in `useFarmCompanion.ts` (or extend withFarmerAuth to SSR cookie sessions — better for low-connectivity); component fetch-spy test + E2E greeting.

## WO-7: PR #146 custody re-pin (docs-only)

- ~~Re-pin payout candidate SHA-256 (`1f0dd47b…`)~~ **【r1: CUSTODY-1 RESOLVED — EOF-newline artifact (`sha256(bytes+"\n")=79e5602c…` matches the handoff); no custody defect. Re-scope: document BOTH hashes + the newline explanation in the handoff]**; fix the "131 lines"→139 error, reword the "delivered in #103" sentence to "staged in pending-posts" (OPS-N3). Un-draft only after.

## WO-8: r181-wf corrections, then PR

- Fix the 6 stale CI-down claims (OPS-N2: "check-runs REST is 403 for the chair PAT — scope, not outage; workflow-runs is the evidence channel; CI green 2026-11-05"); 131→139; reword OPS-N3; add the A2 columns (start/end, tool use, output artifact) and the 16→20 / 133→136 reconciliation sentence (OPS-N6); then open PR (3 CI lanes — thinnest; state it in the body).

## WO-9: Supply chain & secrets

- Owner decisions: token rotation (re-flagged — F-11 remediation done locally, rotation still advised); branch-protection compensating control (documented convention + Merge Integrity lane enforcement; plan upgrade if possible — **r1: stated plainly — `main` is unprotected, required checks off; green CI is advisory evidence only, not a merge barrier**); Supabase backup tier verification (RPO evidence); first restore rehearsal; k6 baseline; **r1 additions: named-branch fast-forward decision (`work-orders/backend-foundation-hardening-2026-11-05` ← results head, zero-risk ff); HTTP-security-lane gate status decision**.

## Launch gate (all must be green before first real user)

WO-0 ✅ → WO-0b ✅ → WO-1 ✅ → WO-2 decided → WO-3 ✅ → WO-4 ✅ → WO-5 ✅ → WO-6 ✅ → F-15 ownership design implemented + real-checkout-path tests green → HTTP-layer PoCs executed on staging → journey E2E + fault-injection matrix run → SLO instrumentation live → owner sign-off on residual risks (key rotation, single-region, manual last-mile disbursement).
