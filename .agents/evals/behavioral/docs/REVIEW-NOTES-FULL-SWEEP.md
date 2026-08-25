# REVIEW-NOTES — Full Multi-Lens Sweep of All Merged PRs

**Date:** 2026-08-25 · **Repo:** TriAiiag/vertical-apps @ `eb0e4a2` (main) · **Scope:** every PR/merge point in history, 5 review lenses
**Lenses used:** adversarial claim-verification (security-archaeologist), integration/wiring review, forensic merge-integrity audit, migration graph/parity review, chess lookahead.

## 0. Why this sweep

Prior audits were deep but UNEVEN: #23 and the phase-4 branch were audited file-by-file;
#21/#22 only indirectly (refuting external claims about them); #20, #14/#16, #15, and the
merge commits themselves were never audited. This sweep closes every gap.

## 1. Per-PR verdict matrix

| PR | Commit | Title claim | Verdict |
|---|---|---|---|
| #11 | 0185726 | react-i18next + Supabase backend, TCS migration | HOLDS (i18n present & wired at HEAD) |
| #14/#16 | 43787bb/0110a71 | 2G resilience, i18n wiring, cursor pagination, payout recon | **3 of 4**: 2G ✓ (useConnectionQuality→HomeScreen), payout recon ✓ (13 crons in vercel.json incl. /api/cron/payout-reconciliation), i18n ✓; "cursor pagination" = **generous label** — only `.order('created_at').limit(24)` in store/page.tsx:64-65, no cursor param/filter |
| #15 | 67e6205 | master-todo merge | CLEAN (parents share identical tree) |
| #20 | 7cc021e | "Native App i18n Initialization, ResultPanel Localization & Arbiter Strings" | **TITLE/CONTENT MISMATCH — 0 non-scratch files.** All 23 files are `scratch/` one-off Python fix scripts (2,050 lines). The claimed i18n work actually shipped in #11/#14/#21. Not a functional loss; an attribution-integrity issue + repo hygiene (scratch/ committed to main) |
| #21 | 7fbdcbc | Close S-1, C-2, O-7, L-6 | **All 4 HOLD at HEAD** (verified with file:line: admin auth fail-closed; atomic stock guard survived the 13-param rewrite at 20260824000000:237-243; webhook 503-retry semantics; TCS rates+threshold). Caveat: L-6 is flag-gated `ENABLE_TCS==='true'` (feature-flags.ts:39) → inert by default; payouts return HELD_FOR_COMPLIANCE until enabled |
| #22 | 6ecc999 | Close S-5, A-1, A-2, M-1, M-4 | **4 HOLD, 1 PARTIAL**: S-5 phone-IDOR ✓ (onboard:45-74), A-1 biometric allowlist ✓, A-2 model allowlist+audit ✓, M-1 ProGuard ✓. **M-4 PARTIAL**: bearer wiring closed in useArbiterClient/useProduceListing, but **GoLiveScreen.tsx:206-209** POSTs `/api/farm/upload-clip` with NO Authorization header while the route requires `requireFarmerSession` (route.ts:41) → **guaranteed 401 — farm video upload broken in production native builds** |
| #23 | d4f4800 | Behavioral framework + drift fix | Previously audited deep ✓; wiring verified (CI workflow valid, adapter↔test files consistent) |
| merges | b0d5b88, 9432e2f, 0110a71, 67e6205 | — | **All CLEAN — zero dropped content.** 9432e2f resolved a 161-file conflict by adopting main wholesale; safe ONLY because side1's commit (1c2e102) was byte-identical to a commit already on main (ff6cc05). Refund idempotency-key pattern survives at process-refunds/route.ts:48; dropped destructive-migration guard targeted a migration that was itself rewritten non-destructively |

## 2. The M-4/M-2 mystery — definitively resolved

The 2 failing behavioral tests (`test_M4_bearer_token.py`) are **M-2 storage assertions**
(plaintext `localStorage.setItem('jayeone_access_token')` at App.tsx:45, no secure-storage
plugin) living in a file named M-4. M-4 (wiring) is genuinely closed by #22; M-2 was never
claimed closed and is marked `@pytest.mark.open_finding`, excluded from CI via
`-m "not open_finding"`. **No false claim — just an unfortunate filename.**

## 3. Migration graph / tree parity

- Root `supabase/migrations/` vs `apps/os-gateway/supabase/migrations/`: **file lists
  IDENTICAL; content semantically IDENTICAL** — 7 files differ in line endings only
  (CRLF in app tree vs LF in root: 20260807000000_coupon_reservations,
  20260812000000_ledger_imbalance_rpc, 20260812100004_payout_upi_cooling,
  20260812100006_support_tickets_escalation, 20260817000000_security_advisor_hardening,
  20260818000000_fulltext_search, 20260818100005_consolidated_triggers). Windows-authored
  legacy. Cosmetic, but will false-alarm any hash-based drift tool.
- CI runs the ROOT tree (`supabase db reset` + root config.toml); the app tree is the
  deployment mirror. Both current. `scripts/sql/` third tree: gone at HEAD (consolidated).
- Full eval suite on pristine main: crashed at `npx tsc --noEmit` (sandbox lacks
  node_modules — environment limitation, not repo regression); 17 evals passed, 0 failed
  before the crash; behavioral adapter 8/8 exit 0 (verified separately).

## 4. New findings register (this sweep)

| # | Finding | Severity | Evidence |
|---|---|---|---|
| F-1 | GoLiveScreen farm video upload always 401 (no bearer header on auth-required route) | **P1 functional** | GoLiveScreen.tsx:206-209; upload-clip/route.ts:41 |
| F-2 | Dead endpoint: useFieldFeedback calls `/api/scouts/feedback` — route absent (404) | P2 | useFieldFeedback.ts:52; api/scouts/ missing at HEAD |
| F-3 | PR #20 title/content mismatch (scratch-only commit claiming i18n features) | P2 integrity | git show 7cc021e --stat: 23/23 files in scratch/ |
| F-4 | L-6 TCS compliance inert by default (ENABLE_TCS unset) — "closed" = code-present, not active | P2 ops | feature-flags.ts:39 |
| F-5 | 9432e2f wholesale merge-resolution style — a repeat under divergence = silent full wipe | P2 process | merge forensics §1 |
| F-6 | CRLF/LF noise across the two migration trees | P3 | §3 above |
| F-7 | S-5 soft spot: phone-ownership check conditional on session having phone claim | P3 (UNVERIFIED exploitability) | onboard/route.ts:63 |
| F-8 | 2,050 lines of one-off `scratch/` fix scripts committed to main | P3 hygiene | git show 7cc021e --stat |

## 5. Chess lookahead (next moves)

1. **Phase-4 PR merges as-is** → C-2 DB tests fail on first Postgres-backed CI run
   (stale 13-param call — one-line fix already delivered: pr4-audit.zip).
2. **eval_results.json bumps to 89/89** — same grep+skip denominator pattern
   (81 → 88 → 89). The honest on-merge number: behavioral 57 pass / 27 skip (DB) /
   2 open-finding fails (M-2).
3. **Next large merge resolved wholesale** (9432e2f style) with actual divergence →
   silent content wipe. Counter-move: CI guard using `git merge-tree` to verify both
   sides' hunks survive the merge result.
4. **GoLiveScreen 401 reaches users** the moment farm-video upload is exercised in
   production. Counter-move: attach the bearer token (same pattern as useArbiterClient).
5. **M-2 token theft on rooted devices** remains the standing P0-class open item;
   someone will eventually claim it closed without the encrypted-storage plugin —
   the open_finding-marked tests are the tripwire.

## 6. Method notes (what was NOT verifiable here)

- `npx tsc --noEmit` and Jest suites: not runnable (no node_modules in sandbox) —
  "0 TS errors" / "31/31 suites" claims from earlier PRs remain UNVERIFIED.
- S-5 soft-spot exploitability: UNVERIFIED (needs a live auth session without phone claim).
- Live-DB verification of all SQL: still pending JAYEON_DATABASE_URL (27 tests).
