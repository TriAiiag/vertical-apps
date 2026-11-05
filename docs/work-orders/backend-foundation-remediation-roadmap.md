# Backend Foundation Remediation Roadmap — WO-BF-001 (2026-11-05)

Sequenced, bounded work orders. Preconditions are hard. Every WO: regression-first (failing test before fix), red→green evidence archived, small diffs, no mixing of unrelated migration/security/UI work. **No production changes without owner approval; no merges until WO-0 and the WO-2 decision.**

## STEP 0 — WO-0: Close the trust-truth holes (DB-only, before any merge)

**Scope:** `supabase/migrations/20261105000000_wo_bf_001_trust_truth_lockdown.sql` (+ mirrored tree) —
1. `REVOKE UPDATE(payout_kyc_status), INSERT(payout_kyc_status) ON public.farmers FROM anon, authenticated;` and `REVOKE UPDATE(role) ON public.profiles FROM anon, authenticated;` + drop blanket table UPDATE grants where they exist.
2. `BEFORE UPDATE OF payout_kyc_status` trigger on farmers rejecting changes unless initiated by the verify-RPC path (mirror the catalog-enumeration discipline PR #142 already uses for functions); equivalent guard for `profiles.role`.
3. r239 permissive-policy sweep (F-02): drop/replace the 27 client-role permissive policies (farmers public read → column-restricted public profile view or removal; saved_addresses/wishlists/wishlist_items true-reads → owner/phone-claim policies that already exist alongside; profiles public read → public-fields-only; customers ALL→authenticated → owner-scoped; field_observations duplicate cleanup; lying-name audit).
4. Storage: owner-prefix WITH CHECK for farm_videos/review_images INSERT; set jayeone-vault + purity_records private; fix #143's `public-uploads` FOR ALL → FOR SELECT public + owner writes (edit the PENDING file — allowed).
- **Acceptance:** red-first RLS negative tests (distinct identities) for farmers PATCH-own-row, profiles role PATCH, anon GET on each swept table (fail before, pass after); HTTP-layer PoC on staging clone for F-01/02/03; full policy dump diff (157 → target set) committed.
- **Why first:** PR #142's entire KYC architecture and 35 admin files key on these columns; merging gates before locking the truth they read ships decorative security.

## WO-1: Merge PR #143 (migration-chain repair)

- Preconditions: WO-0 merged (or explicitly ordered same-train); MIG-N1 quantification done (p29 dump attached to this audit); add `orders.farmer_id` index (MIG-N2) in the same PR.
- Actions: set `SUPABASE_DB_URL` Actions secret (expect drift-monitor RED → large auto-PR from the real 80↔87 drift — pre-announce, that PR becomes the reconciliation record); merge; apply chain to live in a maintenance window with the 28/30 rehearsal runbook; verify ledger records 87→(91 after WO-3).
- Rollback: forward-repair only (migrations are convergent/idempotent per audit); snapshot before.

## WO-2: KYC-gate product decision (F-06) — OWNER DECISION REQUIRED

- Decide: **Conditional-C (recommended)** — keep r181-app's config-time gate until WO-5 (F-07 fix) lands in the same train, then adopt Option A (use-time only) as end-state. Block "Option A merged while F-07 unfixed".
- Record the decision in both PR bodies; delete the loser test (wo-e L344-352 vs r181 P3).

## WO-3: Merge PR #142 (money/KYC/COD)

- Preconditions: WO-0, WO-1, WO-2.
- Same-PR additions: wire `test_async_payout_queue.py` into the behavioral registry (F-09); fix NULL-unsafe COD guards + update the wo-e pin together (`IS DISTINCT FROM`, QA-N3+PAY-N18); add partial-unique PENDING-hold index (M-5); cron `kyc_hold` guard test (QA-N6); KYC evidence validation in verify RPC (PAY-N13); `FOR SHARE` on settle's farmers read (PAY-N19); cron catch-path state guard (PAY-N20); drift-monitor failure→issue step + secret-check-first (OPS-N9).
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

- Re-pin payout candidate SHA-256 (`1f0dd47b…`), fix the "131 lines"→139 error, reword the "delivered in #103" sentence to "staged in pending-posts" (OPS-N3). Un-draft only after.

## WO-8: r181-wf corrections, then PR

- Fix the 6 stale CI-down claims (OPS-N2: "check-runs REST is 403 for the chair PAT — scope, not outage; workflow-runs is the evidence channel; CI green 2026-11-05"); 131→139; reword OPS-N3; add the A2 columns (start/end, tool use, output artifact) and the 16→20 / 133→136 reconciliation sentence (OPS-N6); then open PR (3 CI lanes — thinnest; state it in the body).

## WO-9: Supply chain & secrets

- Owner decisions: token rotation (re-flagged — F-11 remediation done locally, rotation still advised); branch-protection compensating control (documented convention + Merge Integrity lane enforcement; plan upgrade if possible); Supabase backup tier verification (RPO evidence); first restore rehearsal; k6 baseline.

## Launch gate (all must be green before first real user)

WO-0 ✅ → WO-1 ✅ → WO-2 decided → WO-3 ✅ → WO-4 ✅ → WO-5 ✅ → WO-6 ✅ → HTTP-layer PoCs executed on staging → journey E2E + fault-injection matrix run → SLO instrumentation live → owner sign-off on residual risks (key rotation, single-region, manual last-mile disbursement).
