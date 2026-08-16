# Jayeon OS Task Tracking

## Sprint K Remediation Tasks
- [x] T1: Fix P0 IDOR in products/create route handler (verified session farmer_id binding)
- [x] T2: Clean up geo-cache route syntax and import errors
- [x] T3: Refactor OrdersTab to use fetchWithRetry and stateful cancellation feedback
- [x] T4: Refactor Native AuthScreen to use fetchWithRetry and accessibility attributes
- [x] T5: Make jayeon_evals.py OS-agnostic with dynamic relative paths
- [x] T6: Synchronize package-lock.json and align CI workflows with Node 20
- [x] T7: Add ADR-0001 and ADR-0002 for technical debt and graduation-rule gate satisfaction
- [x] T8: Unify `family_members` schema into canonical timestamped migration and remove duplicate `58.0`
- [x] T9: Pass all 5 GitHub Actions CI checks on PR #7

## Sprint L & M Security Tasks
- [x] Apply corrected fix to `farm-update/route.ts`
- [x] Apply corrected fix to `refund/route.ts`
- [x] Apply corrected fix to `cancel/route.ts`
- [x] Apply corrected fix to `activate/route.ts`
- [x] Apply corrected fix to `context/route.ts`
- [x] Apply corrected fix to `shield/route.ts`
- [x] Run typechecker (`npx tsc --noEmit`)
- [x] Run evals (`python .agents/evals/jayeon_evals.py`)
