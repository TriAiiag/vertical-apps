# ADR-0007: Adopt the License Gate (Census, Reviewed Waivers, Third-Party Notices)

**Date:** 2026-11-03
**Status:** Accepted (formalizes what PR #128 shipped; referenced as owed by governance since the r214 launch directive)
**Refs:** Issue #103, PR #128 (merge `beaa609`); `docs/license-gate-README.md`, `scripts/license-census.py`, `license-waivers.json`

## Context

The monorepo resolves 1,403 dependencies across its workspaces. Unreviewed license exposure (copyleft in shipped binaries, FSL in tooling, GPL in test chains) is a legal supply-chain risk that no existing lane covered. The License Gate landed on r214–r215: a census script, a waiver registry, and seeded third-party notices, merged as `beaa609` with 66 stale branches cleaned and branch auto-delete enabled.

## Decision

1. **License Gate is a blocking CI lane on manifest/lockfile changes** (`.github/workflows/license-gate.yml`; the census re-runs when the dependency graph moves).
2. **`license-waivers.json` is the single source of reviewed exceptions.** Waivers require an explicit reviewed rationale; the r214 set: libvips LGPL (binary redistribution terms), sentry-cli FSL (build-time tooling, not shipped), test-toolchain GPL (dev-only, no distribution).
3. **A new RED-license finding blocks merge** until the dependency is removed, replaced, or waived with chair sign-off recorded in this ADR trail.
4. **Third-party notices are generated artifacts** (seeded at `main@7b7504cb`) refreshed by the gate; they must never be hand-edited.

## Consequences

- License posture is machine-enforced; the gate has run green on main and PRs since adoption (e.g., run #4 @ `31b8159`).
- Adding a dependency with an unwaived RED license now fails fast at PR time instead of surfacing at release review.
- Numbering note: ADR-0004 and ADR-0005 were never issued; the gap is intentional — do not renumber. ADR-0008 is reserved for notification-channel architecture (WO-H, pending owner approval).
