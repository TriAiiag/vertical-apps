# Jayeon OS — Claude Code Entry Shim

This file is a thin entry shim, not a standalone rulebook. The four binding
documents, in order of precedence for disputes (root `AGENTS.md` §0):

1. `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md` — canonical operating policy (risk tiers T1–T4, two-axis evidence model, control register)
2. `docs/ai-debate/PROTOCOL.md` — the multi-AI debate floor (debate before code, P0)
3. `.agents/AGENTS.md` — Production Verification Protocol + Database Engineering & Supabase Migration Protocol
4. Root `AGENTS.md` — governance layer, system of record, non-negotiables

Classify every task T1–T4 (discipline doc §1) before starting. No
self-certification: claim → machine evidence in the same response.

## Non-negotiables (verbatim bridge; full canonical text: `.agents/AGENTS.md`)

- Dynamic `DO $$` catalog introspection for function changes — never hardcode signatures (Error 42725 prevention).
- `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;` when revoking function access.
- Money is `INTEGER` (paise) or `NUMERIC(19,4)` — never `FLOAT`/`REAL` for balances, ledgers, prices.
- Views: `SET (security_invoker = true)`; migrations idempotent and forward-only; never `service_role` in client components or `NEXT_PUBLIC_*`.

## Verification oracles (full table: `.agents/AGENTS.md`)

- Security: `python sca_v2.py` (0 HIGH/CRITICAL) · Evals: `python .agents/evals/jayeon_evals.py` (>= session-start baseline) · Compilation: `npx tsc -b --noEmit` per app workspace (exit 0)
- Debate protocol: read `docs/ai-debate/PROTOCOL.md` before any work (P0); evidence standard claim → evidence → confidence → falsifier (P2); secrets travel stdin/env only, never echoed (P9).
