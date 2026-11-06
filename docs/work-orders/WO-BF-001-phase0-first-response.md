# WO-BF-001 — Phase-0 first response from Z (2026-11-05)

> **【r1 update 2026-11-06】** A correction round has amended this bundle — four conclusions corrected, two findings added (F-14/F-15), PAY-N19 reopened and clone-reproduced, CUSTODY-1 resolved. Authoritative delta: [`docs/reviews/WO-BF-001-phase0-correction-log-r1.md`](../reviews/WO-BF-001-phase0-correction-log-r1.md). This first-response text is preserved as historical record.

**Mode:** read-only audit completed. No production changes, no merges, no migrations applied, no secrets rotated. All evidence bound to exact SHAs and probe timestamps (2026-11-05T14:03–15:45Z).

## 1. Refreshed SHA inventory (all stable vs work order)

| Ref | SHA | State |
|---|---|---|
| main | `902d90028dc7f77e6549f8fb44e003b704d0a390` | unchanged (= WO base) |
| PR #142 | `73c0036bb79a6a5f47dda67f16ffe241f1f31fc8` | open, mergeable=clean, 22 files, 2 commits |
| PR #143 | `2ef406789b6b3717c84cc16e5c107ee7e2a96ed8` | open, mergeable=clean, 22 files |
| PR #146 | `f4b409fd986c81fd69e7b1c1e35563166fe6f751` | open, DRAFT, docs-only, 3 files |
| `fix/r181-farmer-route-mapping-and-payout-gates` | `fe245bda3ee4816bbf2c54591b5b445b06a7ef5d` | 4 files, 3 commits (11:39–11:53Z today) |
| `docs/r181-review-workflow-hardening` | `2897acef16dc65e2b503cb11444cbfff63908c14` | 16 files, 1 commit (12:13:35Z today) |

No new PRs beyond #142/#143/#146; no unexpected new branches (27 branches total, all accounted for historically); no `auto-db-drift-sync` branch ever created. **CI truth (corrects a stale prior claim):** 10/9/3 workflow runs GREEN on the PR heads (2026-11-05); check-runs REST is 403 for this PAT (scope limitation, not an outage); r181 branches have 0 runs (no PRs opened); main's scheduled drift monitor ran "success" but main's workflow is false-green (missing secret → exit 0); PR #142 contains the fail-loud fix.

## 2. Files actually read

All 67 changed files were downloaded at exact heads (patches + full contents; SHA-256 manifest with 190+ entries), plus 24 main-HEAD context files (callers, cron routes, guard sources `with-auth.ts`/`route-guards.ts`/`field-crypto.ts`, `lib/supabase.ts`), the CTO's 6 posted review comments, and 14 workflow ymls (fetched by a shadow). Manifest: `r181-work/cache/MANIFEST.sha256` (chair sandbox); integrity re-verified by an independent shadow re-fetch (3 files byte-identical + 2 manifest spot-checks — PASS).

## 3. Dependency / conflict graph (merge-order relevant)

- **PR #142 ↔ PR #143:** intersect only on `.agents/evals/jayeon_evals_behavioral.py` (non-overlapping hunks — benign). But #142's routes depend on migrations #143 repairs (encrypted columns live only after the chain applies; live is 28-behind + 21 orphan versions = bidirectional lineage split).
- **PR #142 ↔ r181-app:** SAME FILE `farmer/payout-setup/route.ts` with overlapping hunks and **opposite KYC-gate policies + contradicting tests** (wo-e L344-352 expects 200 for UNVERIFIED; r181 P3 expects 403). Second merge goes red until the product decision is made.
- **PR #146 / r181-wf:** docs-only, no code coupling; r181-wf's staged posts contain corrections needed before pasting (see findings).

## 4. Top findings (full register: `docs/reviews/backend-foundation-findings-2026-11-05.md` on this branch)

**Severity frame (probe-verified): auth.users=0, 36 synthetic farmers, 0 COD orders → all client-side attack paths are latent-live, activating at merge+first-real-user.**

- **F-01 (P0)** `farmers.payout_kyc_status` is client-writable (grants + permissive UPDATE policy + zero triggers — probes p5/p5b/p14/p15/p36); PR #142's entire KYC gate chain keys on it; its docs' impossibility claim is falsified at the DB layer. No workstream closes it.
- **F-02 (P0)** Systemic world-read class: 27 client-role permissive policies across 24 tables (farmers PII incl. plaintext bank/PAN, saved_addresses full addresses, wishlists phone enumeration, profiles phone+role, customers full-CRUD-to-authenticated, …). Survives PR #143's chain (catalog wipe covers family_members only).
- **F-03 (P0)** `profiles.role` self-elevation: column UPDATE granted + unrestricted owner ALL policy + triggers protect phone only → admin surface (35 route files) once one user exists.
- **F-04 (P1)** payout-setup: `*_encrypted` columns absent live (route dead-on-live, pre-existing on main) + wrong identity space in #142/main (`.eq("id", session.userId)`); r181-app fixes identity, needs #143's chain.
- **F-05 (P1)** CTX-N1 re-verified 98%: frontend never sends Authorization → farmer companion feature dead end-to-end; no workstream fixes the frontend.
- **F-06 (P1, decision)** config-time vs use-time KYC gate contradiction (see §8/WO-2).
- **F-07 (P1)** activate-payout-upi cron: no KYC recheck, no CAS, no accounting (PAY-N2 re-confirmed).
- **F-09 (P1)** test-evidence gaps: `test_async_payout_queue.py` never wired into CI's behavioral registry at any ref; eval_results.json stamped at parent SHA + dirty tree; skip-tolerant scoring. (Settled favorably: release-escrow + family-RLS suites DO run on real postgres:15 in CI, all-skip⇒red strict; ci.yml has a Playwright E2E job.)
- **F-10..F-13 (P1-P2)** claim_pending_refund EXECUTE-to-authenticated + returns the escrow row; storage cross-tenant write on live public buckets + public vaults with zero policies; public-uploads FOR ALL TO PUBLIC latent in #143.
- **CUSTODY-1 persists:** PR #146 payout candidate committed bytes = `1f0dd47b…`, handoff claims `79e5602c…` (re-verified twice; all other handoff claims verified TRUE).

## 5. Prior findings: confirmed / falsified / unverified

- **Confirmed:** F-01..F-13 above; PAY-N13/N18/N19/N20/N21; MIG-N1(→F-08)/N2/N4/N9/N11; OPS-N2/N3/N4/N9; CUSTODY-1. DRIFT-1 superseded by exact live FK map (orders has NO farmer_id FK at all).
- **Falsified (fixed or disproven):** KYC-revocation race on the money path (settle gate 3b under FOR UPDATE — ms-window residual only); empty-evidence at the review route; suspended-payout bypass; webhook UNIQUE loss (MIG-N3 — REFUTED by shadow with live constraint probe); #142 self-stamp VERIFIED (deleted + test-pinned); r181 test envelope shapes (real SDK contract); admin/cron guard rumors (signed HMAC timing-safe, source-verified); "CI outage" (recovered).
- **Unverified (evidence named):** HTTP-layer PoCs for F-01/02/03 (stale wrapped anon key; one staging-clone PATCH+GET settles); deployed Vercel commit; per-test CI outcomes; prior-round agent execution (prompt hashes 4/4 exact, execution session-bound); 18/28 pending migrations outside cache.

## 6. Real agents vs simulated

9 real independent subagent processes ran (6 domain seats covering all 17 WO roles + 3 adversarial shadows), each with runtime-assigned agent IDs, model glm-5.3, runtime-reported token counts, and SHA-256'd report artifacts — full ledger: `docs/agent-governance/backend-review-execution-receipt.md`. Chair-led work (evidence pipeline, 4 probe rounds, adjudication) is labeled chair work, not agent work. Prior-round (r180/lost-session) agent claims were NOT relied upon for any load-bearing finding.

## 7. Test/verification commands actually executed (all read-only)

- 123 GitHub API calls (inventory, PRs, compares, blobs, workflow runs, comments, branch protection probes).
- 4 live-DB read-only probe rounds via the disclosed `chair_probe_v1` channel: p0–p36 (grants, policies, RLS census, FK map, RPC signatures, migration ledger, storage buckets, seed-overlap, COD population, trigger bodies, full 157-policy dump). No writes, no DDL.
- Local executable models (PAL/PoT) by SEAT-A: settle-conservation, NULL-guard three-valued logic, COD/KYC interleaving state machine. sha256 verification of mirrored migration trees (10/10 + 4/4), custody files, prompt archives.
- NOT executed: repo test suites (no checkout in evidence sandbox — CI greenness cited with its exact certification bounds), HTTP-layer PoCs (see §5).

## 8. Proposed bounded work-order sequence (full: `docs/work-orders/backend-foundation-remediation-roadmap.md`)

**WO-0 trust-truth lockdown (REVOKE farmers.payout_kyc_status + profiles.role column writes; 27-policy r239 sweep; storage owner-prefix + vault privacy) → WO-1 merge #143 (+ drift secret; expect RED→auto-PR) → WO-2 KYC-gate decision (recommended: conditional-C — keep config gate until WO-5 fixes the cron, then Option A; block "Option A + unfixed cron") → WO-3 merge #142 (+ wire queue suite into CI, fix NULL guards + test pin together) → WO-4 r181-app PR (rebase per decision) → WO-5 activate-payout-upi hardening → WO-6 frontend Authorization header → WO-7 #146 custody re-pin → WO-8 r181-wf corrections → WO-9 supply chain (rotation decision, compensating branch control, backup verification).**
Risks: merge-before-WO-0 ships decorative KYC gates; #142-before-#143 bricks payout-setup on live; either-order KYC-gate merge leaves a red suite until WO-2 decided.

## 9. Actions NOT taken

No merges, no PR reviews submitted via GitHub review API, no deployments, no production Supabase changes (no DDL/DML — probes were SELECT-only through the disclosed read channel), no secrets created or rotated, no branch deletions, no pushes to existing branches. This response adds one NEW branch (this one) containing Phase-0 artifacts only, per WO §8/§10 authorization. OPS-N1 sandbox remediation was local-only (untracked files, gitignore, chmod, remote URL de-embed; local commit `e7ce284`; no push).
