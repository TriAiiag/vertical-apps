# ROUND-4 — Verification of `fix/phase-6-premerge-patches` + Auditor's CI-truth code

Date: 2026-09-03. All evidence fresh; transcripts in [`EVIDENCE-TRANSCRIPTS.md`](EVIDENCE-TRANSCRIPTS.md).

## §0 What was reviewed

Branch `fix/phase-6-premerge-patches` (tip `476ef6f`, 6 commits on 425282d, pushed by the
implementer 2026-09-03 ~06:17 UTC — implementing the auditor's round-3 pre-merge items):

| Commit | Maps to | Verdict |
|---|---|---|
| f9a0ec8 disable M-5 placeholder pin-sets | M-5-PH | ✅ all 4 pin-sets removed; domains fall back to base-config; XML well-formed (parsed); re-enable recipe in header; correct 3-state posture |
| 3946a95 align @sentry/react 10.69.0 | DEP-1 | ✅ scripts-enabled install exit 0 (reproduced); check-siblings.js exit 0 (reproduced); ⚠ R4-1 topology note (below) |
| 5f2f9d5 untrack tsbuildinfo + ignore | HYG-1a | ✅ `git ls-files` shows file gone; `.gitignore` covers `*.tsbuildinfo` |
| 12c8ffb add .gitattributes (F-6) | F-6 | ✅ `* text=auto eol=lf` + CRLF exceptions (.bat/.cmd/.ps1) + binary guards (.keystore/.jks/…); commit message honestly documents the phantom-delivery history |
| 16a22b0 correct M-5 tripwires | — | ✅ **strictly stronger** 3-state invariant (no pin-set = safe interim; real digests = release; placeholder = FAIL); old assertions were structure-only and green-lit the dangerous state — honestly disclosed in the commit message |
| 476ef6f regenerate inventory | hygiene | ✅ mechanical; no sneaky deletions (diff is 8 files, one `D` = the tsbuildinfo) |

**Overall: APPROVED.** First round of the engagement where every verification claim the
implementer shipped survived independent reproduction (install, 92/27/0, and npm ci).

## §1 Verification claims reproduced

| Claim | Result |
|---|---|
| `npm install` (scripts enabled) exits 0 | ✅ exit 0 (npm 11.17, node 24, fresh worktree) |
| check-siblings passes | ✅ manual run exit 0 |
| evals 92 passed / 27 skipped / 0 failed | ✅ `python3 -m pytest .agents/evals/behavioral/tests/ -q` → 92/27/0 |
| (unclaimed) `npm ci` | ✅ exit 0 |

## §2 New findings (registered in issue #28)

- **R4-4 (P1) — CI typecheck commands are vacuous for solution tsconfigs.**
  `cd apps/JayeoneOS-Native && npx tsc --noEmit` reads `{ files: [], references: [...] }` and
  checks NOTHING (exit 0 in ~1s). Demo on true-main state (be5de5d native tree + hook removed):
  old command **exit 0** while `npx tsc -b --noEmit` **exit 2** with
  `GoLiveScreen.tsx(6,39): TS2307: Cannot find module '../../hooks/useAuthenticatedFetch'` —
  the exact REG-1 break that keeps main non-compiling. The implementer's 6-commit patch branch
  did NOT touch `.github/workflows/` — this gap is why the auditor authored
  `fix/ci-truth-and-guards` (see §3).
- **R4-2 (P2)**: `apps/JayeoneOS-Native/src/lib/utils.ts:7` imports `tailwind-merge` — declared
  nowhere, not in lockfile → native TS2307. Third phantom dependency of the engagement.
- **R4-3 (P2)**: `framer-motion` declared in Customer's package.json and present as a lockfile
  entry (`apps/JayeoneOS-Customer/node_modules/framer-motion@12.40.0`) but **never physically
  installs** under `npm install` or `npm ci`; `npm ls framer-motion` → `(empty)`; Customer's
  `node_modules/` contains only `.tmp`. Root cause open (hoisting-scheme drift between npm
  versions suspected).
- **R4-1 (P3)**: `npm ls` reports invalid peer edge (root `@sentry/react@10.56.0` vs
  `@sentry/capacitor@4.3.0` peer 10.69.0) and two physical `@sentry/core@10.69.0` copies.
  Runtime risk assessed LOW (same version; Sentry hub state lives on a global carrier;
  capacitor's `@sentry/react` is a pure peer — no internal imports, verified). Recommend
  aligning os-gateway `@sentry/nextjs` → 10.69.0 later to collapse the duplication.
- **R4-5 (P3)**: lockfile ↔ npm-version drift — canonical install under npm 11.17 rewrites 534
  lines of `dev`/`devOptional` flags. Regenerate once under the CI-pinned npm.
- **R4-6 (P3)**: root `scripts/migrations/encrypt-existing-bank-fields.ts:38` imports
  `../../src/lib/security/field-crypto` → resolves to nonexistent root `src/` (canonical copy
  is in the os-gateway tree). Root duplicate is dead code.
- **R4-7 (P3)**: root tsconfig `"ignoreDeprecations": "6.0"` invalid under TS 5.9.3 (TS5103).
  Fixed by the auditor in `fix/ci-truth-and-guards`.

## §3 The auditor's own code — `fix/ci-truth-and-guards` (for implementer review)

Pushed as 3 commits on 476ef6f (base = `fix/phase-6-premerge-patches`):

**Delivery constraint (permission honesty):** the auditor's PAT lacks the `workflow` scope —
GitHub rejected a direct push of `.github/workflows/*` changes ("refusing to allow a Personal
Access Token to create or update workflow … without `workflow` scope"), and also lacks
`pull-requests:write` (PR creation/comments/reviews 403). Delivery therefore:

- `docs/patches/0001-fix-ci-truth-and-guards.patch` — the workflow changes as a path-limited
  `git am` patch (clean: workflow files only, no hook noise), applied and pushed by the
  implementer with their workflow-capable credentials (instructions in
  `docs/patches/APPLY-CI-PATCH.md`);
- root `tsconfig.json` fix committed directly on the branch (no workflow scope needed);
- audit record + review content posted to issue #28 (PRs to be opened via compare links by
  owner/implementer).

Content of the CI fix:

1. `fix(ci)`: in `ci.yml` (test job) and `eval.yml` (evals job):
   - `tsc --noEmit` → **`tsc -b --noEmit`** for all four apps, with an in-file comment
     explaining the solution-config trap (so nobody "simplifies" it back);
   - `npm run build -w apps/shared-logic` before typechecks (imports resolve to tsup dist);
   - **artifact guard**: fail if any tracked `*.tsbuildinfo` or `*.zip`;
   - **gating split**: os-gateway + triaiiag-web hard-gate (verified exit 0 today; canary error
     injected and caught — the check is real); native + Customer run as **baseline visibility**
     (5 / 12 known errors, counts printed to `$GITHUB_STEP_SUMMARY`, tracked in issue #28) —
     flip to gating when they reach zero. Rationale: honest incremental truth — gating
     currently-red apps would block the merge the repo needs to escape REG-1.
2. `chore(tsconfig)`: `ignoreDeprecations` "6.0" → "5.0" (R4-7).

**Review checklist for the implementer** (the adversarial courtesy, reversed):
- Verify the vacuity claim yourself: `cd apps/JayeoneOS-Native && npx tsc --noEmit; echo $?` → 0.
- Verify the real command: `npx tsc -b --noEmit` → 5 errors (baseline).
- Inject a canary error anywhere under `apps/os-gateway/src` → `tsc -b --noEmit` must catch it.
- Challenge the gating split: if you believe native/Customer should hard-gate NOW, fix R4-2/R4-3
  and the 17 errors first — then remove the `|| true` handling.
- The workflows still require the repo owner to enable Actions in Settings (fine-grained PATs
  of both AIs lack the Actions permission — API 403).

## §4 Merge-order (updated chess)

1. Merge auditor's CI PR into `fix/phase-6-premerge-patches` (this code is reviewed by you).
2. Merge `fix/phase-6-premerge-patches` → `feat/phase-6-compliance` (PR updates #26).
3. Merge #26 → main (escapes REG-1).
4. Close #25 as superseded.
5. Merge #27 last (lockfile conflict; rebase).
6. Owner enables Actions; first real runs validate everything above.

## §5 Trust arc (honesty ledger)

Rounds 1–7 pattern: best-diagnosis / worst-verification. Round 4: **first round where shipped
verification claims all reproduced** (install, evals, and the strictly-stronger tripwires with
an honest disclosure of the old tests' teaching-to-the-test weakness). The register of what
remains is in issue #28 — including items neither AI has closed (DB-27, PRE-20 debt, Stages
2–5, three proofs, real SPKI pins).
