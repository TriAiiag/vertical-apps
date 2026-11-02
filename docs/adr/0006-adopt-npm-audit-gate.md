# ADR-0006: Adopt NPM Audit as a Blocking Merge Gate (Overrides-Are-Floors Discipline)

**Date:** 2026-11-03
**Status:** Accepted (retrospective record — gate in force since Oct 2026; discipline proven in the r217/r218 WO-G execution)
**Refs:** Issue #103 (governance thread), #90 (advisory wave), #127 (WO-G), PR #130; `.github/workflows/npm-audit.yml`

## Context

Production dependency advisories accumulated silently: main ran red on NPM Audit since at least Oct 19, 2026 (runs #131–#144; 11 vulnerabilities at peak: 1 low / 5 moderate / 2 high / 3 critical, `--omit=dev` scope) while feature work continued. Attribution confusion (was it the then-landing PR's fault? No — pre-existing standing debt) cost review cycles. The gate workflow already existed; what was missing was (a) a written adoption decision, and (b) a remediation discipline that survives contact with npm's tooling bugs.

## Decision

1. **NPM Audit is a blocking merge gate.** `npm audit --audit-level=high --omit=dev` must exit 0 on main and on every PR head. Dev-tree moderates (e.g., glob/minimatch chains) are tracked as backlog and do not block.
2. **`overrides` are floors, not pins.** After editing `package.json` `overrides`, an explicit in-range refresh (`npm update <pkg>…` or equivalent lockfile regeneration) is REQUIRED — plain `npm install` leaves override-pinned transitives stale and the gate stays red. Proven twice in two independent sandboxes (r217 falsification test + r218 fresh-sandbox re-validation).
3. **`npm audit fix` / `--force` is prohibited without chair review.** On npm 11.19.1 (workspaces) it proposed a breaking `eslint@4.0.0` downgrade as a "fix" for a dev-chain moderate, and it cannot resolve nested duplicate majors (the zod 3.x/4.x case).
4. **Manifest migrations belong in the app that owns the code** (e.g., `apps/ai-api-gateway` zod `^4.6.6`); root `overrides` are reserved for transitive floors justified by reachability analysis.
5. **Weekly lockfile refresh** aligned to the Monday 06:00 UTC dependabot/audit cron prevents staleness batches — the exact mechanism by which this debt accumulated.

## Consequences

- Main is 0 high / 0 critical in the production tree (runs #146/#147 @ `31b8159`); 7 dev-tree moderates remain as accepted backlog.
- Vulnerability intake follows the board protocol proven in r217/r218: advisory forensics → local reachability → validated recipe (executed, not argued) → fail-closed application → full-CI merge condition.
- Numbering note: ADR-0004 and ADR-0005 were never issued; the gap is intentional — do not renumber.
