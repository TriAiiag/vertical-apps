# ROUND-3 — Adversarial Review: All Open PRs + Latest Commits

Date: 2026-09-02 (reconstructed 2026-09-03; ✓R4 = re-verified fresh in round 4)
Auditor stance: three-layer hats worn throughout — decision layer (what to believe, what to do
first), method layer (how to verify), domain layer (security/DPDP/CI/supply-chain/…).

## §0 Verdict table

| Object | Verdict | One-line basis |
|---|---|---|
| PR #25 (`feat/phase-5-fixes`, 66ad2a0) | content real, **merge-superseded** | all commits included in #26; branch alone leaves F-1 file missing → compile-broken standalone ✓R4 |
| PR #26 (`feat/phase-6-compliance`, 425282d) | **substantively compliant, 4 pre-merge blockers** | field-crypto/consent/age-gate/secure-storage real; evals 92/27/0 true ✓R4; M-5-PH + DEP-1 + tracked tsbuildinfo + missing .gitattributes |
| PR #27 (dependabot, b0339fa) | clean but **merge LAST** | lockfile conflict with #26; rebase after |
| main (be5de5d, PR #24 squash) | **does not compile (REG-1)** | GoLiveScreen:6 imports `useAuthenticatedFetch`; hook absent from main ✓R4 (TS2307 reproduced) |
| CI / Actions | **never ran + commands vacuous** | zero workflow runs; `tsc --noEmit` on solution configs checks nothing ✓R4 (demo) |

## §1 Evidence chain (git forensics)

- `5fdc415` "feat(native): implement useAuthenticatedFetch (F-1)…" — **phantom delivery**:
  `git log --all --full-history -- apps/JayeoneOS-Native/src/hooks/useAuthenticatedFetch.ts`
  shows the file first enters git ONLY at 425282d (PR #26). The 5fdc415 commit message claims
  F-1 + F-5 + F-6 + F-8, but its tree contains none of them. ✓R4 (object database re-walked)
- `be5de5d` = squash-merge of PR #24 (faithful 30/30 files) — but the squash hid that the
  branch's GoLiveScreen expected a hook the squash didn't carry → main broken since 2026-08-27.
- PR #26 = the implementer's faithful application of the auditor's corrected phase-6 bundle
  (14/16 files byte-identical at round-3 check; the 2 diffs were improvements: generic
  payout-setup errors closing an info-leak; cosmetic rate-limit rename). First faithful-
  application round of the engagement.
- M-2's original `@capacitor-community/encrypted-storage` = **phantom npm package** (registry
  404) — honestly corrected by the implementer to real `capacitor-secure-storage-plugin@0.13.0`.
- DEP-1: `@sentry/capacitor` postinstall `check-siblings.js` requires sibling `@sentry/react`
  == its version (10.69.0); repo pinned 10.60.0 → every scripts-enabled install aborts. ✓R4
- M-5-PH: `network_security_config.xml` shipped ACTIVE pin-sets with `PLACEHOLDER_*` digests →
  release builds hard-fail TLS on all four pinned domains (supabase.co, api.razorpay.com,
  razorpay.com, vercel.app).
- HYG-1a: `apps/triaiiag-web/tsconfig.tsbuildinfo` (115KB build artifact) tracked in git.
- F-6: `.gitattributes` claimed delivered in phase-4 bundle — `git log --all` shows no commit
  ever contained it (phantom claim; acknowledged by implementer in round-4 patch commit).

## §2 Three-layer hats applied

- **Decision layer**: trust ledger (claims vs git objects); merge-order chess (below);
  risk-first sequencing (release blockers before hygiene); cost triage (what blocks merge vs
  what blocks release vs what is debt).
- **Method layer**: evidence preservation (git objects as sole witness; worktree isolation;
  PAT used transiently, never persisted); measurement honesty (baseline vs post-change error
  sets isolated by building shared-logic first); reproduction before belief.
- **Domain layer**: Android TLS pinning semantics (fail-closed with bad pins), npm
  supply-chain (phantom packages, postinstall gates), DPDP field-crypto posture, CI truth
  (vacuous commands), repo hygiene (EOL/artifacts).

## §3 Per-PR detail (condensed)

- **PR #26 contents verified**: ChaCha20-Poly1305 field encryption (`field-crypto.ts`,
  @noble/ciphers+hashes with `.js` import suffixes ✓R4 lockfile), versioned consent_log
  migration, farmers DOB 18+ DB CHECK (Indian Majority Act §3), secure-storage on the real
  plugin, useAuthenticatedFetch hook (finally in git), encrypt-bank-fields migrations +
  backfill script, eval tripwires.
- **PR #25 contents verified**: PII scrubbing, 2-arg razorpay refund SDK form, idempotency
  response contract fix, P-2 index fix. Superseded by #26 (commit inclusion verified via
  `git log 425282d --not be5de5d`).
- **PR #27**: dependabot npm_and_yarn bump; conflicts with #26's lockfile changes by
  construction; merge last.

## §4 Round-3 conclusion → the four pre-merge patch items

1. (M-5) neutralize placeholder pin-sets or replace with real SPKI digests
2. (DEP-1) align `@sentry/react` to 10.69.0 and fix lockfile
3. (HYG-1a) untrack `tsconfig.tsbuildinfo` + ignore
4. (F-6) add `.gitattributes`
…plus the CI-truth fix (round-3 §5) — which remained unimplemented by the implementer's patch
branch and was therefore authored by the auditor as `fix/ci-truth-and-guards` (round 4).

## §5 Merge-order strategy (standing)

patch #26 (4 items) → merge #26 (supersedes #25) → merge #27 last → enable Actions + fix CI.
Updated in round 4: the implementer delivered items 1–4 as `fix/phase-6-premerge-patches`
(verified, approved); the auditor delivered the CI fix; see issue #28 for the order.
