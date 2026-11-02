# License Gate — Adoption & Maintenance Guide

**Delivered:** 2026-11-02 · Chair Z (verification seat) · Governance: Issue #103 r214
**Status: LANDED on branch `chore/license-gate`** (branched from `main@7b7504cb`) — open a PR
and merge to adopt. On merge, write **ADR-0007** (repo convention, cf. npm-audit.yml header).

## Why this exists

The r214 research thread asked: *"non-commercial licenses — can we use them in our backend?"*
Answer: no for NC-licensed code/models/data; and the only durable protection is a CI gate that
**fails closed** when a restricted or unknown-license dependency enters the tree. This is that
gate. It also fulfils the attribution obligations we already carry today (caniuse-lite is
CC-BY-4.0 — attribution was previously unfulfilled; @fontsource/outfit is OFL-1.1).

## Verified census of `main@7b7504cb` (2026-11-02, Chair Z ground truth)

| Scope | Count |
| --- | --- |
| npm name@version entries (CI npm-only run) | **1,403** |
| npm + behavioral-evals Python (combined) | 1,418 |
| GREEN (permissive) | 1,378 npm / 1,391 combined |
| NOTICE (attribution obligation) | 2 (caniuse-lite CC-BY-4.0, @fontsource/outfit OFL-1.1) |
| YELLOW → waived | 23 npm / 25 combined (see below) |
| RED (NC/ND/SSPL/proprietary) | **0** |
| UNKNOWN unresolved | **0** |

Waived families (details in `license-waivers.json`, each with reviewer + evidence):
- `@img/sharp-libvips-*` etc. — LGPL-3.0-or-later libvips prebuilt binaries (prod-optional, dynamic-linked by sharp).
- `@sentry/cli*` — FSL-1.1-MIT build-time CLI (sourcemaps; non-competing use, MIT fallback).
- `pglast` (GPL-3.0-or-later) + `psycopg2-binary` (LGPL) — **test-toolchain only**, never shipped.

Resolved unknowns (registry ground truth): `limiter@1.1.5` = MIT, `exit@0.1.2` = MIT
(old-style `licenses[]` metadata), `posthog-js@1.382.0` = Apache-2.0 (shipped LICENSE file).

## What's in this delivery

| File | Purpose |
| --- | --- |
| `.github/workflows/license-gate.yml` | CI workflow: PR + push + weekly census, fail-closed |
| `scripts/license-census.py` | Gate engine (stdlib only): classify, waive, generate notices |
| `license-waivers.json` | 25 reviewed YELLOW-tier waivers + 3 resolved-unknowns, each with evidence |
| `THIRD-PARTY-NOTICES.md` | Generated notices seed for `main@7b7504cb` |
| `docs/license-gate-README.md` | This guide |

## Policy (traffic light)

- **GREEN** — MIT, Apache-2.0, BSD, ISC, 0BSD, MPL-2.0, CC0, BlueOak, PSF, Zlib, BSL… → ship.
- **NOTICE** — CC-BY-4.0, OFL-1.1 → ship, **must** appear in THIRD-PARTY-NOTICES.md.
- **YELLOW** — LGPL/GPL/AGPL/EPL/FSL/BUSL/CC-BY-SA/ODbL… → ship **only with a recorded waiver**.
- **RED** — CC-BY-NC*, *-ND*, AGPL for SaaS, SSPL, UNLICENSED/proprietary → **build fails, no waiver possible**.
- **UNKNOWN** — missing/ambiguous metadata → **fails** unless resolved with cited evidence in `resolved_unknowns`.

## How to adopt

1. Open a PR from `chore/license-gate` → `main` (the branch already exists with all five files).
2. Confirm the License Gate workflow runs green on the PR itself.
3. Merge. Write ADR-0007 ("adopt fail-closed license gate, traffic-light policy").
4. After 30 days, flip the notices drift-detector from `::warning` to `exit 1` in
   `license-gate.yml` (the step is marked with a comment).

## Maintenance rules

1. **New YELLOW dep appears** → gate fails → find a permissive alternative, or add a waiver
   entry (package, version, license, scope, rationale, reviewer, evidence). RED can never be waived.
2. **Dep license changes upstream** → weekly scheduled census catches it.
3. **Notices drift** → workflow warns; regenerate with
   `python3 scripts/license-census.py --write-notices THIRD-PARTY-NOTICES.md`.

## Related hygiene found in the r214 audit (fix separately)

- `npm-audit.yml` push trigger corrupted: `branches: ain]` → `[main]`.
- Repo has no top-level LICENSE file (business decision).
- NPM Audit red since ≥ Oct 19 (3 critical / 2 high, prod) — WO-G scope.
