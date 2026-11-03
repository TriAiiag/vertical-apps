# ADR-0009: Semgrep Gate Integrity — Fail-Closed Verdict Semantics

**Date:** 2026-11-03
**Status:** Accepted (gate in force from this change; retroactive finding: the lane had scanned zero files since adoption)
**Refs:** Issue #103 (governance thread), r220 A1 finding (decorative lane), r221 forensics; `.github/workflows/semgrep.yml`, `scripts/semgrep_gate.py`

## Context

The Semgrep Security Scan lane was adopted in PR #124 with `|| true` on the scan step and a phantom top-level `shared-logic/` target (the directory is `apps/shared-logic/`). Semgrep raised a fatal `SemgrepError: Invalid scanning root` on every run, which `|| true` swallowed; the job stayed green while `paths.scanned` was `[]` — verified empirically from the run artifact at main `985a14c` (324-byte `semgrep-results.json`: 0 results, 1 fatal error, 0 scanned paths). Every "Semgrep ✅" ever printed on a PR or main run was therefore vacuous: the lane never scanned a file, never evaluated a rule, and its PR-comment step (gated on `failure()`) was unreachable by construction.

Two compounding design faults: (a) no verdict semantics — without `--error` or an explicit evaluation, findings could not affect the outcome even if the scan had run; (b) the step-level `|| true` — operational failures (invalid targets, registry outages, parser fatals) also could not affect the outcome.

The first real scan of main (r221, semgrep 1.173.0, corrected targets `apps/ supabase/`, 1089 paths) surfaced 1 ERROR-severity finding — `gcm-no-tag-length` in `apps/os-gateway/src/lib/security/intelligence-vault.ts` (decryption accepts variable-length GCM auth tags; the Node `DEP0182` deprecation class) — plus 8 JSX parse blind spots (bare `&` in text nodes made the parser abort those files) and 1 WARNING (launcher-activity `exported="true"`, a canonical false positive on API 31+).

## Decision

1. **The scan step carries no `|| true`.** Operational failures are red. A security gate that goes green when it cannot scan is worse than no gate at all.
2. **The verdict is explicit** (`scripts/semgrep_gate.py`, red/green-tested against four verdict classes): ERROR-severity findings block the merge; WARNING/INFO findings surface as annotations; partial-parse warnings surface as named scanner blind spots.
3. **Zero-paths-scanned fails the lane** (vacuity tripwire). A scan that scanned nothing certifies nothing — this is the anti-recurrence invariant for the failure class this ADR documents.
4. **Targets and triggers align with the tree as it exists:** scan `apps/` (which covers `apps/shared-logic/`) and `supabase/`; PR paths are `apps/**`, `supabase/**`, the workflow file itself, and the verdict script — the gate gates changes to itself.
5. **`cancel-in-progress` is scoped off main** (`${{ github.ref != 'refs/heads/main' }}`): a cancelled security verdict is not a verdict.
6. **Least privilege:** `contents: read`, `pull-requests: write` (PR comments only; the previous `issues: write` was unused for anything the lane does).
7. **The semgrep CLI stays pinned** (1.173.0 — consistent with the Supabase CLI pin discipline of PR #134). Registry rulesets (`p/...`) cannot be hash-pinned via `--config`; live-rule drift is an accepted residual, recorded here.

## Consequences

- The lane is fail-closed: a semgrep registry outage or a future phantom target turns the run red instead of silently green. This is deliberate (Decision 1) and should not be "fixed" with suppression flags.
- The GCM finding is fixed in the same change: `authTagLength: 16` pinned on both cipher sides; legacy ciphertext verified decryptable through the pinned path and truncated-tag rejection verified enforced (runtime-verified round-trip, `ERR_CRYPTO_INVALID_AUTH_TAG` on tamper).
- The 8 JSX files were made parser-clean with `&amp;` (rendering-identical, `tsc -b --noEmit` clean) — the scanner is no longer blind on them.
- The launcher-activity WARNING is expected to persist as a non-blocking annotation (`MainActivity` with `MAIN/LAUNCHER` must be exported).
- Numbering: ADR-0008 remains reserved for WO-H (notification activation, r220). ADR-0004 and ADR-0005 were never issued; the gap is intentional — do not renumber (see ADR-0006).
