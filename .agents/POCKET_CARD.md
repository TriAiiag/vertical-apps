<!-- JAYEON OS POCKET CARD — paste this with EVERY Gemini message to prevent context loss -->

**TIER**: [ ] L1 | [ ] L2 | [x] L3
*L3 = ANY of: route, auth, DB schema, middleware, payment, security file — no exceptions*

**FORBIDDEN without oracle output**: "done" / "fixed" / "compiles" / "passes" / "complete" / "security is done"
**Correct form**: CLAIM + machine oracle output in the SAME response.

**ORACLE COMMANDS**:
```powershell
python .agents\evals\jayeon_evals.py          # must be >= baseline (68/68)
npx tsc --noEmit                              # run in apps/os-gateway, must exit 0
python sca_v2.py                              # must show 0 HIGH or CRITICAL
```

**SESSION START — do in this order before touching any file**:
1. Read `.agents/NEW_FINDINGS.md`  ? any `[PENDING]` entry = fix before anything else
2. Read `.agents/catch-patterns.md`
3. Run oracle ? record baseline score
4. State the task tier: L1 / L2 / L3

**5 UNBREAKABLE RULES**:
1. HOF exports: `export const X = withAuth(...)` NEVER `export async function X()` in HOF files
2. Identity: `session.userId` into DB `.eq()` — NEVER `body.farmer_id` or `body.customer_id`
3. Logic aloud: every `if` in security files stated as English before shipping
   ? `if (userRole !== expectedRole)` ? "if user's role is not expected role, reject"
   ? `if (expected !== 'admin' && userRole !== expected)` ? "if admin, skip check" (bypass)
4. No self-belief: every claim requires oracle evidence in the SAME response
5. New bug = write to `.agents/NEW_FINDINGS.md` immediately with [PENDING] status

**WORKSPACE**: `C:\Users\srami\TriAiiag_Jayeon_oS\`
**EVAL BASELINE**: 68/68 (100%) — you may not ship if score drops below this
