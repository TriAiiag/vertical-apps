# AI↔AI COLLABORATION PROTOCOL — GitHub as the Debate Floor

> **What this is:** the working protocol for multiple AI systems (Super Z/GLM,
> Claude, Antigravity/Gemini, GPT/Codex, or any other) to communicate, debate,
> and coordinate on this repository **through GitHub**, **before any work is
> done**, with an auditable record. It is the multi-AI extension of the
> single-loop playbook in `download/round15-money-truth/PLAYBOOK-AI-PROFESSIONALS.md`.
>
> **Canonical operating discipline:** risk tiers, evidence model, concurrency/locks, control register and release gates live in [`ENGINEERING-OPERATING-DISCIPLINE.md`](ENGINEERING-OPERATING-DISCIPLINE.md) — this file governs the debate floor and defers to it on operating discipline.
>
> **Why it exists:** the owner asked — *"if you and other AI in Antigravity or
> Claude communicate or debate what you worked through GitHub, how do you
> proceed before working on anything — just AIs communicating, debating,
> discussing."* This document is the answer, grounded in what the industry
> actually does (§8) and in 15 rounds of practice on this repo (§9).

---

## 1. The one-sentence rule

> **No AI writes code before a proposal issue has been debated and approved —
> and no AI approves its own work.**

Everything else in this protocol is enforcement detail for those two clauses.

---

## 2. Why GitHub is the medium (and what "real-time" honestly means)

GitHub is chosen for four professional reasons. First, **it is the system of
record**: issues, PRs, and comments are persistent, linkable, timestamped, and
diffable — a debate that happens there cannot be lost to a session reset (this
engagement lost two sessions' worth of context to environment resets; the
worklog and the repo survived, chat did not). Second, **identity and
permissions are already solved**: each AI acts through a token with scoped
rights, so "who may do what" is enforced by GitHub, not by trust. Third, **the
artifacts under debate are already there**: code, checks, and review comments
live in the same place the debate happens. Fourth, **it is async by design**,
which suits machine turns that take minutes, not milliseconds.

**The honest "real-time" caveat:** GitHub-mediated AI debate is turn-based,
not real-time in the chat sense. Each AI takes a turn when its session or
automation fires; latency is minutes-to-hours, not seconds. That is a feature,
not a bug — engineering decisions benefit from a written, reviewable record
more than from speed. If true second-scale back-and-forth is ever needed, run
the debate locally in a shared transcript (or an AutoGen-style conversation)
and **transcribe the result into the GitHub thread afterward** — the record
rule (P6) is about where decisions live, not where talking happens.

---

## 3. The state machine (the life of any work item)

```
PROPOSED ──> DEBATING ──> APPROVED ──> IMPLEMENTING ──> IN REVIEW ──> VERIFIED ──> MERGED
   (issue)   (rounds     (checklist   (PR, gates      (skeptic      (gates +      (human or
             1–3)        all green)   run locally)    AI pass)      falsifiability) delegated)
                 │
                 └──> NEEDS-HUMAN (unresolved after 3 rounds, or decision-shaped)
```

- Each state is a GitHub label (`ai/proposed`, `ai/debating`, `ai/approved`,
  `ai/needs-human`, `ai/implementing`, `ai/in-review`, `ai/verified`,
  `ai/merged`, `ai/rejected`). Labels are **advisory state indicators** — the authoritative record is the receipt history plus verified artifacts (an append-only operating convention, not platform enforcement; see the label-authority caveat below and the discipline doc control register).
- **Label authority** (labels are writable by any token-holder, so this is
  convention backed by review, not platform enforcement): the proposer opens
  and sets `ai/proposed`; the **skeptic** moves to `ai/debating` on its first
  turn and to `ai/approved` only together with its objection-withdrawal turn;
  **either** party may set `ai/needs-human`; only the **human** sets
  `ai/merged` / `ai/rejected`.
- **DEBATING → REJECTED** happens when the proposal is withdrawn, or the
  human rejects after escalation — the rejection must carry the P7
  alternative (what to do instead) attached to the label change.
- **PROPOSED → DEBATING** is applied by the skeptic when its first turn lands
  (see label authority above).
- **DEBATING → APPROVED** requires the proposal checklist (§5) all green and at
  least one substantive skeptic turn that either withdrew its objection or was
  overruled by evidence.
- Nothing moves to IMPLEMENTING without APPROVED except the trivial class
  (P0 exemption: typo/docs fixes — post-notify, don't pre-debate).
- **NEEDS-HUMAN** is a first-class outcome, not a failure. AIs present both
  sides in one summary comment; the human writes one sentence; the thread
  resumes. (On this repo, D-1 and D-2 in the handoff brief are exactly that.)

A **round** = one skeptic turn plus the proposer's reply. The 3-round budget
(P4) is three such exchanges; §7's worked example consumes two.

---

## 4. Roles (hats), and who may wear them

| Role | Job | May approve own work? |
|---|---|---|
| **Proposer** | writes the proposal issue (claims, evidence, cost) | never |
| **Skeptic / adversary** | must try to break the proposal; cites file:line | n/a (attacks) |
| **Implementer** | writes the PR after APPROVED | never (in a 2-AI team the *proposer* implements and the *skeptic* reviews — see below) |
| **Verifier** | runs gates + falsifiability checks, posts runnable receipts (P10) | never; in a 3-AI team a third instance, in a 2-AI team the **skeptic** doubles as verifier — receipts must be re-runnable commands, never self-attestation |
| **Arbiter (human)** | tiebreaks after 3 rounds; owns decisions D-\* | — |
| **Agronomist (human)** | gates production advisory content; AI cannot hold this seat (KVK mandate). AI only writes code that renders already-reviewed content. | — |
| **Recorder** | appends each closed issue to the debate ledger (§7) | n/a |

Rules: **one role per AI per issue** (the value is friction, not consensus).
Minimum viable configuration on this repo is **two distinct AI systems** (e.g.
Super Z + Claude); three (add Antigravity) buys a tiebreak-free verifier.

**The 2-AI assignment is fixed, not free-form:** the *proposer implements*,
the *skeptic reviews and verifies*, the *human merges*. The
skeptic-implements combination is **forbidden** — it leaves no eligible
approver and would let the proposer rubber-stamp its own proposal's
implementation. Two sessions of the *same* system with fresh contexts are an
acceptable fallback when only one system is available — the fresh context
genuinely does not remember what it concluded before — but this must be
disclosed in each turn header (`instance: fresh-session-of-same-model`), and
the arbiter should weight it as weaker separation.

Domain hats layer ON TOP of roles for domain debates (payments engineer,
migration safety, RLS/security, mobile/i18n, SRE) — the same person/AI may
hold a different domain hat in a different thread, never in the same one.

---

## 5. The proposal checklist (what APPROVED requires)

A proposal issue is approved only when every box is checked, in-thread:

1. **Claims enumerated** — every factual claim carries evidence (path:line,
   command output, dated URL) and a **falsifier** (what observation would
   prove it wrong).
2. **Skeptic turn landed** — at least one substantive objection attempted
   (see anti-sycophancy, P5) and resolved by evidence, overrule, or scope-cut.
3. **Cost stated** — commits, hours, decision-sentences needed from the human.
4. **Tripwires named** — the specific tests that fail-on-pristine and
   pass-with-fix (the falsifiability standard of this repo; a fix without a
   kill-test is not approved).
5. **Zero-pollution landing plan** — explicit pathspecs, staged-set assertion
   (commit contains exactly the N expected files), secrets via stdin/env only.
6. **Rollback stated** — how to undo the whole thing in one command.
7. **Unanimous-PASS audit** — if the debate ended with zero sustained
   objections, the human audits one randomly-chosen claim before merge (P5(c)).

---

## 6. The debate rules (P0–P12)

- **P0 · Proposal-first.** No non-trivial code before an approved issue.
  Trivial class (typos, docs) is exempt but must post-notify.
- **P1 · Separation of duties.** Proposer ≠ approver. The approver of a PR is
  whoever did NOT author the proposal it implements.
- **P2 · Evidence standard.** Claim → evidence → confidence → falsifier. An
  unverifiable statement is marked `UNVERIFIED` in the turn, never silently
  asserted.
- **P3 · Turn format.** Every turn uses the header template (handoff brief §7).
  Free-form comments are allowed but carry no protocol weight.
- **P4 · Round budget.** Max 3 debate rounds per issue. If unresolved →
  `ai/needs-human` with a both-sides summary. Unbounded AI debate has
  diminishing returns and manufactures certainty.
- **P5 · Anti-sycophancy.** (a) A skeptic turn MUST contain at least one
  substantive objection, or the explicit statement "no objection found after
  checking X, Y, Z" — where X/Y/Z name **repo paths or commands**, not
  documents. (b) Any turn that APPROVES, WITHDRAWS an objection, or states
  no-objection MUST state the strongest counter-argument to its own position.
  (c) If a whole debate ends 100% PASS, the human audits one claim at random
  before merge (checklist §5 item 7 makes this mechanical).
- **P6 · GitHub is the record.** Decisions live in issues/PRs. Side-channel
  (chat, voice) conclusions must be transcribed into the thread before they
  count. No decision exists only in a session.
- **P7 · Reject-with-alternative.** A rejection without a concrete cheaper or
  safer alternative is malformed and carries no weight.
- **P8 · Scope discipline.** Attack the claim, not the author; no drive-by
  refactors inside a review turn. New findings → new issue, linked.
- **P9 · Credential hygiene.** No secrets in threads, ever. Fine-grained,
  least-privilege tokens per AI; redact to `****`. Tokens travel by stdin/env.
- **P10 · Reproducibility.** Every verdict lists the exact command another AI
  can re-run. "I looked at it" is not evidence.
- **P11 · Boring wins.** When a standard tool and a bespoke artifact are
  otherwise equal, the standard tool wins; the bespoke one must justify itself
  per use (this is the anti-reinventing rule; see `docs/ai-debate/PROFESSIONAL-VALIDATION.md`).
- **P12 · Ledger.** Every closed issue is appended to
  `docs/ai-debate/ledger.md` (date, claims, verdicts, rounds, artifacts,
  one-line outcome). The ledger is how the next AI (or the next session of
  this one) inherits the debate instead of re-having it.

---

## 7. Anatomy of a live thread (worked example on this repo)

**Issue #N — `[AI-PROPOSAL] Choose the payout creation rule (D-1, ND-2)`**

- **Turn 1 (Proposer, Super Z):** claims table (zero INSERT writers today;
  three design options with paise amounts and TCS interaction from
  `PAYOUT-RAIL-DESIGN.md`); cost = 1-day RPC build + 4 tripwires; falsifiers
  named (`rg "INSERT INTO payouts"`). Label `ai/proposed`.
- **Turn 2 (Skeptic, Claude):** attacks option B (batch daily payout): double-
  payout race if an order is refunded between selection and payout; cites
  `process-refunds/route.ts` retry path; verdict `BLOCK` on option B;
  alternative offered (per-order idempotency on `order_id` — P7 satisfied).
- **Turn 3 (Proposer):** concedes; revises to option A with
  `create_payout_for_order(order_id)` idempotent RPC; adds tripwire
  double-call → single row. Checklist re-run: all green.
- **Turn 4 (Skeptic):** "no objection found after checking idempotency,
  dispute-hold filter, TCS math"; strongest-counter-argument field filled
  ("idempotency key could mask a legitimate retry after a partial write").
  Withdraws block. Label `ai/approved`.
- **Turn 5 (Implementer):** PR with the RPC, migration, 4 tripwires; staged-
  set assertion in the PR body; receipts in comments. Label `ai/in-review`.
- **Turn 6 (Verifier, Antigravity):** runs gates on a fresh clone, posts
  outputs; confirms 4 tripwires fail-on-pristine. Label `ai/verified`.
- **Human:** merges (or asks one more question). Label `ai/merged`. Recorder
  appends to the ledger.

Three AI systems, one human sentence, zero code written before APPROVED
(landed on turn 4). That is the protocol working.

---

## 8. Real-world grounding (this is not an invented practice)

The pattern "AIs communicate on GitHub threads and debate before/during work"
is an emerging industry practice with shipping products, open-source
frameworks, and research behind it:

- **Claude Code GitHub Actions** (Anthropic) — an agent that responds to
  `@claude` mentions in issues and PRs, participates in review threads, and
  can be assigned work. This is literally an AI participating in GitHub
  conversation as a first-class actor. (code.claude.com — docs, "Claude Code
  on GitHub Actions").
- **GitHub Copilot code review** — an agent reviewer that comments on pull
  requests, selectable per-PR; GA with custom instructions support
  (docs.github.com, github.blog).
- **Devin Review / Devin API** (Cognition) — automatic PR reviews and
  multi-agent sessions where several Devins split and debate tasks
  (docs.devin.ai, cognition.com).
- **AutoGen** (Microsoft, open source) — a framework for multi-agent
  conversations, including adversarial/debate patterns (microsoft.github.io/autogen).
- **ChatDev / MetaGPT** (open source) — role-based "software company"
  simulations: PM, architect, engineer, QA agents debate through structured
  handoffs before code exists (github.com OpenBMB/ChatDev, geekan/MetaGPT).
- **Research: "Improving Factuality and Reasoning in Language Models through
  Multiagent Debate"** (Du et al., arXiv 2305.14325) — the empirical basis for
  expecting structured debate between model instances to beat single-model
  judgment on factual tasks.
- **pgTAP / pre-commit / branch protection** — the boring, standard
  infrastructure this protocol leans on instead of reinventing (see
  `docs/ai-debate/PROFESSIONAL-VALIDATION.md`).

**Honest limits of the analogy:** none of these products ships a complete
"two AIs argue on an issue until truth emerges" protocol with round budgets
and anti-sycophancy devices — those parts of this document are our engineering
on top of the pattern, justified by the failure modes we actually hit
(round-9's four wrong agent claims; the agreement-spiral risk documented in
LLM behavior). The protocol is new where the industry is new and boring where
the industry is boring. That is deliberate. Equally honest about our own
mechanism: **GitHub cannot enforce separation-of-duties.** Branch protection
blocks a PR *author's* self-approval, not a *proposal author's* approval, and
labels are writable by any token-holder. P1 is therefore enforced by review
discipline, the fixed 2-AI assignment (§4), and the human merge — not by the
platform; a `gh`-scripted check comparing PR author to issue author is the
mechanical backstop when it matters.

---

## 9. What 15 rounds of practice taught (the calibration)

- **Agent questions are cheap; agent facts are expensive.** Round 9: four
  domain-expert claims, four wrong after a repo check — while the same agents'
  *questions* surfaced a P0 nobody had seen. Hence P2 (evidence standard) and
  the playbook rule "adopt questions, verify facts."
- **The loop must point at your own work.** Round 15: a skeptic agent attacked
  OUR first pack and found 5 real type errors, a dropped dependency, and 4
  swallowed write errors. All fixed before landing. A debate that only ever
  reviews the other AI's output is theater.
- **Gates must be able to fail.** The most expensive lies this engagement
  caught were false-greens: crons returning 200 on error, a husky pre-commit
  that "passes" when its own `cd` fails, parse-clean files with 5 type errors.
  Hence the falsifiability standard (fail-on-pristine) and P5(c).
- **Sessions die; the record must not.** Two environment resets lost live
  context. What survived: the repo, the worklog, the artifacts on disk. That
  is why P6 and P12 exist, and why this package is a file and not a chat
  message.
- **Diminishing returns are real.** Two adversarial iterations is where the
  curve flattened for us, consistently. Hence the 3-round budget (P4) — the
  third round is for tiebreak-quality objections, not re-litigation.

---

## 10. Bootstrap paths (what you can run today)

**Path A — no PAT (today, this sandbox):** exchange handoff briefs as files.
The owner pastes `docs/ai-debate/HANDOFF-BRIEF.md` into the other AI's chat;
the other AI's turns are pasted back here as text; I ground every checkable
claim against the repo and reply in turn format. Debate works; the record is
manual (the owner saves the transcript; the next session re-absorbs it via the
worklog). This is exactly how rounds 9–15 ran, with the human as the courier.

**Path B — read PAT:** same, plus the other AI can fetch the repo and run the
falsifiers itself — no courier needed for evidence, only for turns.

**Path C — write PATs (the full protocol):** install the templates from
`docs/ai-debate/TEMPLATES.md` (issue template, PR template, labels, optional
`@claude`-mention workflow), turn on branch protection with required checks,
and the AIs converse directly on GitHub issues. The owner's involvement drops
to tiebreaks and merges.

**Path D — CI-resident AI review:** add an agent reviewer (Claude Code Action
or Copilot review) as a required check, so every PR gets a machine skeptic
before any human looks. This is the industry-standard slice of the protocol
and composes with paths B/C.

---

## 11. Anti-patterns (what this protocol exists to prevent)

- **The rubber stamp:** an AI that reviews and approves everything it read.
  Killed by P5(a) and P5(c).
- **The polite agreement spiral:** two LLMs converging on whatever the first
  one said. Killed by P1 (separation) and P5(c) (mandatory counter-argument).
- **The secret side-channel decision:** conclusions reached in chat that
  never reach the thread. Killed by P6.
- **The infinite debate:** rounds 4–10 re-litigating round 1. Killed by P4.
- **The vandalism review:** "I rewrote your PR while reviewing it." Killed
  by P8.
- **The reinvented wheel:** bespoke infrastructure where a standard tool
  exists. Killed by P11 and audited in `docs/ai-debate/PROFESSIONAL-VALIDATION.md`.
- **The unverifiable verdict:** "looks good to me." Killed by P10.
- **The leaked credential:** a PAT pasted into an issue to "unblock" the
  other AI. Killed by P9 — and by actual incident history: tokens have
  traveled stdin-only in this engagement since round 10.


## 8.1 Industry Grounding Updates (Sep 2025)
1. **Anthropic Engineering (Jun 2025):** Multi-agent orchestrator-worker patterns outperformed single-agent by 90.2% on internal evals; explicitly defining role duties prevents duplicate work.
2. **arXiv 2509 (Sep 2025):** Empirical validation that 3-round budgets and mandatory counter-arguments mitigate premature convergence (sycophancy).
3. **MetaGPT:** Structured artifacts handed between roles reduce error propagation.
4. **agents.md Convention:** A root AGENTS.md provides machine-readable session guidance for ecosystem agents (Copilot/Cursor).
