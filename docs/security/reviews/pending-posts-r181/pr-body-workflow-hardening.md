# docs(security): r181 review-workflow conformance audit + hardening amendments

> **Branch:** `docs/r181-review-workflow-hardening` · governance/documentation only — no application code, no migrations, no live data.

## What this is

The owner asked (2026-11-05): while running the r180 follow-through, audit our own workflow for drawbacks/loopholes, update it, and verify the tools/methods actually run per plan. This branch is that audit and its fixes.

## Contents

1. **`docs/security/reviews/2026-11-05-r180-ai-route-candidates-adjudication.md`** — the full r180 adjudication report (131 lines, every claim with probe evidence), moved into the repo record.
2. **`docs/security/reviews/2026-11-05-r181-workflow-conformance-and-hardening.md`** — the conformance audit of r180/r181 against `AGENTS.md` §6–§8 and `docs/ai-debate/PROTOCOL.md`, the six loopholes found, the six amendments, and the executed-agent + tool-verification log.
3. **`AGENTS.md` amendments** (surgical, dated `r181`):
   - §6.5 **A5** round-start write-scope probe
   - §7 **A1** evidence-preservation gate · **A2** sub-agent execution log · **A4** route-liveness rule
   - §8 **A3** vacuous-green pairing rule
4. **`.agents/AGENTS.md` §7 amendment — **A6** applied-migration immutability** (precedent: `init_schema.sql` FK drift, r180 DRIFT-1).
5. **`docs/security/reviews/pending-posts-r181/`** — paste-ready comments/receipt/PR bodies (the chair PAT currently lacks Issues:write and Pull-requests:write; see the README there).

## Why each amendment (summary)

| ID | Loophole closed | Triggering evidence |
|---|---|---|
| A1 | Preserved evidence hashes recorded but never re-derived from the stored bytes | r180 CUSTODY-1: payout candidate's bytes ≠ recorded SHA-256 |
| A2 | "Agents ran" claims without an enforced proof format | r180/r181 shadows existed only in chair notes until now |
| A3 | String-presence evals certify nothing on their own | `jayeon_evals.py` KYC probe green on a route that 404s for everyone; L7R failed a correct refactor |
| A4 | No liveness oracle for authenticated routes | both farmer routes broken for weeks with static gates green; sole caller unauthenticated |
| A5 | Write scopes discovered mid-delivery | PAT lost Issues:write in the 11-03 rotation; surfaced as a mid-round 403 |
| A6 | Applied migration files not textually frozen | `init_schema.sql` says SET NULL, live FK is RESTRICT, no bridge migration |

Refs: #103, #145, #146. Companion branch: `fix/r181-farmer-route-mapping-and-payout-gates`.
