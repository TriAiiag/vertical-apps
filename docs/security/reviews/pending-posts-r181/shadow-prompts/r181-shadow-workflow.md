# R181-SHADOW-WORKFLOW — verbatim dispatch

Dispatched 2026-11-05, Task tool, subagent_type=general-purpose, model=sonnet (executed on glm-5.3). Target: the unpushed governance branch `docs/r181-review-workflow-hardening`.

---

You are ADVERSARIAL SHADOW A (Task ID: R181-SHADOW-WORKFLOW). Attack a governance/documentation change BEFORE it is pushed. Research only — do NOT modify/create/delete files, no network calls, no credentials.

MATERIAL (read all):
1. /home/z/my-project/r181-work/repo-docs/docs/security/reviews/2026-11-05-r181-workflow-conformance-and-hardening.md — the conformance audit + amendments (main artifact under attack)
2. /home/z/my-project/r181-work/repo-docs/AGENTS.md — root governance file, already amended (§6.5 A5, §7 A1/A2/A4, §8 A3)
3. /home/z/my-project/r181-work/repo-docs/.agents/AGENTS.md — DB protocol, amended at §7 with A6 (note: CRLF file — check the git diff sanity via reading the file)
4. /home/z/my-project/r181-work/repo-docs/docs/security/reviews/pending-posts-r181/ — README, pr142-cron-gate-review.md, i103-receipt.md, pr-body-farmer-routes.md, pr-body-workflow-hardening.md
5. Context: /home/z/my-project/r181-work/repo-docs/docs/ai-debate/PROTOCOL.md (unchanged), and the r180 report at docs/security/reviews/2026-11-05-r180-ai-route-candidates-adjudication.md

Repo worktree: /home/z/my-project/r181-work/repo-docs (branch docs/r181-review-workflow-hardening, based on origin/main 902d900, not yet committed? — files are in working tree). You may also read /home/z/my-project/r181-work/repo (branch fix/r181-farmer-route-mapping-and-payout-gates, the companion patch) for cross-checks.

GROUND TRUTH (take as fact):
- r180 executed 2 shadow agents (context/payout), r181 executed 1 patch shadow; the other "seats" were chair-run analyses with tool probes.
- The sandbox PAT has Contents:write, lacks Issues:write and Pull-requests:write (probed).
- The companion patch branch exists with HEAD fe245bd, tests 20/20, red-leg 13/16, phase-6 12/12, sweep 136/136.
- CUSTODY-1, PAY-N2/N3, CTX-N1, DRIFT-1, L1-L6 are all real findings from this round.

ATTACK VECTORS:
1. **Self-serving audit**: is the conformance table (§1) grading the chair's own work too generously? Find any row where "MET" overstates reality given the evidence described. Is "PARTIAL, disclosed" honest about the 7-seat issue?
2. **Amendment quality**: for each of A1-A6 — can it be gamed? Does it create perverse incentives (e.g., A3: could someone satisfy it with a trivially-weak "behavior test" that also can't fail? A2: could the execution-log table be filled with fabricated agent IDs? what would falsify it?). Is any amendment unactionable or redundant with existing text?
3. **Internal consistency**: do the amendments contradict AGENTS.md §1-§5, PROTOCOL.md, or each other? Does the audit doc's §4 execution log match what the amendments require (practice-what-you-preach check)?
4. **Factual accuracy**: do the cited line numbers/files exist and say what's claimed (verify: AGENTS.md §6 item 5, §7, §8; .agents/AGENTS.md §7; jayeon_evals.py:1322 area on the patch worktree; init_schema.sql:219)?
5. **The paste-ready channel**: is the pending-posts approach consistent with PROTOCOL §P6 ("the record rule is about where decisions live")? Is anything lost by not being in #103 (e.g., timestamping, immutability)? Does the README overstate or understate the constraint?
6. **The PR bodies**: do they make claims the branches don't satisfy? Check pr-body-farmer-routes.md claims against the actual patch worktree (test counts 20/20, red-leg 13/16, phase-6 12/12, sweep 136/136; commit count 3; HEAD fe245bd; the "no live regression" argument).
7. **Missing amendments**: is there a loophole the round exposed that L1-L6 miss? (Think: the worktree/stale-checkout hazard, the npm workspace partial-install trap, shadow prompts not being archived, the .ghtoken in-repo-at-my-project path vs AGENTS.md's ~/.ghtoken-pat convention, receipt of FAILURE (the 403 mid-round) not being in any ledger...)

RETURN FORMAT (single final message, under 700 words):
## Verdict
PUSH | FIX-FIRST
## Blocking issues
- [SA-1] severity | claim | exact evidence (file + quoted text) | fix
## Non-blocking
- same format
## Audit-honesty assessment
- one paragraph: is §1 grading fair? which rows would you re-grade?
## Missing amendments
- bullet list with one-line justification each
