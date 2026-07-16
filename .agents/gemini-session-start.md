# ?? JAYEON OS — GEMINI SESSION REFERENCE
# This is a reference file loaded on demand. Do NOT paste this with every message.
# Use POCKET_CARD.md for your per-message context.

---

## 1. DEFINITION OF DONE (ALL MUST BE TRUE)

You may ONLY say a task is complete when ALL of these are true:
- [ ] `npx tsc --noEmit` exits 0 in ALL affected apps
- [ ] `python .agents\evals\jayeon_evals.py` score >= session start score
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

## 3. ADVERSARIAL REVIEW FOR L3 (4-HAT PROTOCOL)

Before marking any L3 task done, invoke the multi-hat-review skill or run all 4 hats yourself:

?? **Attacker Hat:** What security bypass does this enable? (Check: Identity spoofing, inverted logic)
?? **Pessimist Hat:** What breaks if an env var is missing? (Check: Silent fallback behavior)
?? **Archeologist Hat:** Does this introduce semantic drift? (Check: Redundant getSession calls inside HOF)
? **QA Auditor Hat:** Does the eval probe check executable lines, not just string presence?

---

## 4. WHAT YOU KNOW ABOUT THIS CODEBASE

### Architecture
```
api-gateway/main.py (port 8000)          ? Unified LLM gateway (ALWAYS route through here)
  +-- Multi-provider failover: Cloudflare?Groq
  +-- SHA-256 + Semantic response caching
  +-- DPO logging: /v1/log/conflict, /v1/log/negative

scripts/meta-orchestrator/               ? TypeScript orchestrator (11 agents)
  +-- v3-orchestrator.ts                 ? Saga pipeline phases
  +-- src/agent-runtime.ts              ? ReAct tool loop (29KB)
  +-- src/llm-client.ts                 ? Points to gateway
  +-- config/models.json               ? Agent?model routing

services/python-orchestrator/src/       ? Python orchestrator (separate agents)
  +-- engine.py (617 lines)             ? Already has Skeptic + Red Team + Gap Analyzer
  +-- llm_router.py                    ? Points to gateway

apps/                                   ? 11 Jayeon OS frontend apps
```

### Key Rules
1. **NEVER** touch `detect_and_solve_rule()` in `rule_solver.py`
2. **ALWAYS** run both orchestrators through `api-gateway/main.py` port 8000
3. **NEVER** hardcode colors, positions, or task-specific parameters in ONNX models

---

## 5. BATCH MIGRATION COMPLETENESS GATE

If this session uses a script to modify multiple files:
- [ ] Read EVERY output file with `view_file` individually — not the script output
- [ ] Trace the auth flow verbally: "Token ? HOF validates ? session.userId ? .eq('farmer_id', session.userId) ? DB"
- [ ] State the boolean logic of any security condition aloud before shipping
- [ ] Equivalence Check: "Old guard did X. New guard does Y. Are X and Y equivalent?"
