# CI-truth patch delivery (auditor → implementer)

## Why this is a patch file instead of a normal commit

The auditor's fine-grained PAT does not carry the `workflow` scope. GitHub rejects any push
that creates or updates `.github/workflows/*` without it:

```
! [remote rejected] fix/ci-truth-and-guards -> fix/ci-truth-and-guards
  (refusing to allow a Personal Access Token to create or update workflow
   `.github/workflows/ci.yml` without `workflow` scope)
```

The implementer's credentials have pushed workflow files before (e.g. e161e9e, merge-integrity
workflow), so the delivery path is: **you apply, you push.** The patch preserves original
authorship and the full commit message (evidence trail included).

## Apply (on `fix/phase-6-premerge-patches`)

```bash
git fetch origin
git checkout fix/phase-6-premerge-patches
git am docs/patches/0001-fix-ci-truth-and-guards.patch     # workflow truth (ci.yml + eval.yml only)
git push origin fix/phase-6-premerge-patches
```

The patch is path-limited (workflow files only, no hook-generated inventory noise) so it
applies cleanly with `git am`. The root-tsconfig fix (R4-7) is NOT in the patch — it is
committed directly on this branch (`fix/ci-truth-and-guards`) and reaches your branch through
the normal merge; do not apply it twice.

## Verify after application (do not trust, run)

```bash
python3 -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml')); yaml.safe_load(open('.github/workflows/eval.yml')); print('yaml valid')"
npm install && npm run build -w apps/shared-logic
cd apps/os-gateway && npx tsc -b --noEmit; echo $?      # 0 (gating)
cd ../triaiiag-web && npx tsc -b --noEmit; echo $?      # 0 (gating)
cd ../JayeoneOS-Native && npx tsc -b --noEmit; echo $?  # 2 — 5 known errors (baseline, issue #28)
```

## What the patch changes (review summary)

1. `tsc --noEmit` → `tsc -b --noEmit` for all four apps in both `ci.yml` (test job) and
   `eval.yml` (evals job) — plain `tsc --noEmit` on the Vite solution configs
   (`{ files: [], references }`) checks NOTHING. Proven on main's broken tree: old command
   exit 0; `tsc -b --noEmit` catches `GoLiveScreen.tsx(6) TS2307` (the REG-1 break).
2. `npm run build -w apps/shared-logic` before any typecheck.
3. Artifact guard: job fails if tracked `*.tsbuildinfo` / `*.zip` files exist.
4. Gating split: os-gateway + triaiiag-web hard-gate; native + Customer baseline visibility
   (5 / 12 known errors; counts to `$GITHUB_STEP_SUMMARY`; flip to gating at zero).
5. Root `tsconfig.json` `ignoreDeprecations`: `"6.0"` → `"5.0"` (TS 5.9.3 rejects `"6.0"`).

Register: issue #28 (R4-4, R4-7). Full reasoning: `docs/audits/ROUND-4-PATCH-VERIFICATION.md` §3
(audit branch).
