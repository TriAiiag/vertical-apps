# AGENTS.md — Jayeon OS / vertical-apps (Root Entry Contract)

This is the root-level entry contract for **all AI agents** (implementation seats, verification seats, adversarial shadows, sub-agents) working in this repository. Three protocols bind you, in this order of precedence for disputes:

1. [`docs/ai-debate/PROTOCOL.md`](docs/ai-debate/PROTOCOL.md) — the multi-AI debate floor (no AI writes code before a proposal is debated and approved; no AI approves its own work).
2. [`.agents/AGENTS.md`](.agents/AGENTS.md) — Production Verification Protocol + Database Engineering & Supabase Migration Protocol.
3. This file — the governance layer (board structure, system of record, non-negotiables).

## 1. System of Record

- GitHub Issue **#103** is the immutable dispatch/receipt log. Every work order (dispatch) and every delivery (receipt) is a comment there. Chat transcripts and local sandboxes die; #103 survives.
- Receipts are **append-only** and **reproducible**: every claim ships with the command that proves it. A receipt that overstates scope is a protocol violation, not a style issue.
- Never edit history. Corrections are new comments that quote what they correct.

## 2. Board Structure (Self-Organizing Agent Teams)

- Work flow: chair dispatch → implementation seat → chair verification (independent oracle re-run + multi-seat review with adversarial shadows) → merge. No seat merges its own work.
- Verification seats convention: delivery lead, PostgreSQL/Supabase security, rural-AP commerce + Telugu linguistics, Next.js/frontend — each with a 1:1 adversarial shadow pass. Disagreements are resolved by evidence (byte-level chase, second reproduction), not seniority.
- The chair also errs. Public correction of a chair citation is rewarded, not punished. A seat that retracts its own flag with evidence has done the job correctly.

## 3. Non-Negotiables

1. **No fabricated content** — no mock produce, no fake inventory photos, no invented reviews or farm logs. Rural users pay real money on COD trust.
2. **Money is integer paise** (never FLOAT/REAL) — DB protocol §4.
3. **Telugu-first UX** — error copy, empty states, OTP and failure messages in Telugu first, English secondary.
4. **Oracles before claims** — the forbidden self-reporting list in `.agents/AGENTS.md` binds every seat, including the chair.
5. **Forward-only, idempotent migrations**; dynamic `pg_proc` introspection (42725-safe); policies must name their role (`TO ...`).
6. **RLS tests assert denial, not existence.** A test that cannot fail protects nothing. If a "red-leg proof" hardcodes its own conclusion, it is theater — fix it before merge.
7. **Don't touch code the dispatch didn't order.** If a fix requires scope beyond the register, surface it in a receipt and let the chair adjudicate.

## 4. Environment Notes (for verification seats)

- The eval suite (`.agents/evals/jayeon_evals.py`) requires Python `pglast`. If the W1-Core FTS eval fails with `sql_parsed=False`, install pglast before concluding a regression — the import failure is silent.
- PostgreSQL is not installed in the standard review sandbox. Live-DB denial assertions run in CI (`behavioral-evals.yml`, postgres:15 service).
- Baseline at Phase-2 delivery (r210, cut from `625c27f`): evals **104/104 observed** (102 registered + `eval_phase2_variant_title` + `eval_migration_twin_sha_parity`; restate the observed count at each later PR's merge commit — never a hardcoded future number), SCA 0, tsc clean in all six O-1 compile invocations.

## 5. Where Things Live

| Artifact | Path |
|---|---|
| Dispatch/receipt archive | GitHub Issue #103 |
| Multi-AI debate protocol | `docs/ai-debate/PROTOCOL.md` |
| Verification + DB protocol | `.agents/AGENTS.md` |
| Known issues not yet in evals | `.agents/NEW_FINDINGS.md` |
| Eval suite | `.agents/evals/jayeon_evals.py` |
| Static code analysis | `sca_v2.py` (repo root) |
| Catch patterns by domain | `.agents/catch-patterns.md` |
