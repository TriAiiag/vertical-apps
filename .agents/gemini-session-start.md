# JAYEON OS — GEMINI SESSION REFERENCE
# This is a reference file loaded on demand. Do NOT paste this with every message.
# Use POCKET_CARD.md for your per-message context.

---

## 1. DEFINITION OF DONE (ALL MUST BE TRUE)

You may ONLY say a task is complete when ALL of these are true:
- [ ] `npx tsc --noEmit` exits 0 in ALL affected apps
- [ ] `python .agents/evals/jayeon_evals.py` score >= session start score
- [ ] `python sca_v2.py` shows 0 HIGH or CRITICAL findings
- [ ] You have read back every changed file at the exact lines changed using `view_file` (verify after EACH file, never batch)
- [ ] Every `await fetch(` in changed files has `Authorization` header
- [ ] **DPO pair logged** (for every bad pattern fixed, add entry to `.agents/datasets/distillation_trajectories.jsonl`)

---

## 2. REQUIRED PRE-SUBMISSION QUESTIONS

Before submitting any code change, verify none of these return the "bad outcome":
| # | Question | Bad Outcome = Fix Required |
|:---:|:---|:---|
| 1 | **FAILURE PATH:** If every env var I depend on is undefined — what happens? | Silent crash / empty fallback |
| 2 | **ADVERSARY PATH:** If a malicious user can see this code — what would they try first? | Exploitable bypass |
| 3 | **DRIFT PATH:** Does every comment in files I touched still describe what the code does? | Comment contradicts code |
| 4 | **TRUST TIER:** Is any security check happening client-side that MUST be server-side? | Client-side auth check |
| 5 | **EVAL BLIND SPOT:** Would the eval probes catch a regression in what I just wrote? | New pattern not covered |
| 6 | **PII IN LOGS:** Does any `console.warn/error/log` emit `user.email`, `user.phone`, or name? | PII in server logs |
| 7 | **DATA OWNERSHIP:** Do all DB writes use `authResult.user.id` — never `req.body.farmer_id`? | ID from request body |
| 8 | **IDEMPOTENCY:** Can this operation be safely retried or double-submitted without side effects? | No deduplication |
| 9 | **TRAINING FEEDBACK:** Did I fix a bad pattern that should be a DPO negative example? | Loss of knowledge |

---

## 3. ADVERSARIAL REVIEW FOR T3/T4 (FOUR REVIEW LENSES)

Before marking any T3/T4 task done, run all four review lenses yourself (the
multi-hat-review skill is superseded — hats are review lenses, not worker
invocations; CAP-AUDIT-001):

- **Attacker lens:** What security bypass does this enable? (Check: identity spoofing, inverted logic)
- **Pessimist lens:** What breaks if an env var is missing? (Check: silent fallback behavior)
- **Archeologist lens:** Does this introduce semantic drift? (Check: redundant getSession calls inside HOF)
- **QA Auditor lens:** Does the eval probe check executable lines, not just string presence?

---

## 4. WHAT YOU KNOW ABOUT THIS CODEBASE

Re-derive the map from the repository itself — never from memory. At the last
verification (2026-11-20, main b3cdd6b) the layout was:

- `apps/` — the Jayeon OS app workspaces: `os-gateway`, `JayeoneOS-Customer`,
  `JayeoneOS-Native`, `triaiiag-web`, `simu`, `ai-api-gateway`, `shared-logic`
- `docs/ai-debate/` — the canonical policy set (precedence per root `AGENTS.md`)
- `supabase/` — migrations and config
- `.agents/` — verification protocol, evals, catch patterns

The authoritative index is root `AGENTS.md` §5 ("Where Things Live"); verify
with `ls` before relying on any path. (An earlier revision of this section
described pre-restructure components — api-gateway/main.py, meta-orchestrator,
python-orchestrator, rule_solver.py — which do not exist in this repository.)

---

## 5. BATCH MIGRATION COMPLETENESS GATE

If this session uses a script to modify multiple files:
- [ ] Read EVERY output file with `view_file` individually — not the script output
- [ ] Trace the auth flow verbally: "Token → HOF validates → session.userId → .eq('farmer_id', session.userId) → DB"
- [ ] State the boolean logic of any security condition aloud before shipping
- [ ] Equivalence Check: "Old guard did X. New guard does Y. Are X and Y equivalent?"
