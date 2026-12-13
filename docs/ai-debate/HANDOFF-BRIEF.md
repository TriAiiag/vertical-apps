# AI HANDOFF BRIEF — JayeonOS Production-Readiness Audit (Round 16)

> **HISTORICAL SNAPSHOT (Round 16, authored 2026-09-10; preserved as evidence).**
> The board figures below are NOT current. Current operating policy:
> `docs/ai-debate/ENGINEERING-OPERATING-DISCIPLINE.md`. Current board state: the
> tail of GitHub Issue #103 (root `AGENTS.md` §6.1).

> **What this is:** a self-contained context package for an independent AI system
> (Claude, Antigravity/Gemini, GPT, Codex, a local model — any of them). It contains
> everything needed to become productive on this repository **without** access to our
> conversation history: the current state of the work, the evidence behind every claim,
> the open questions, and the rules of engagement for the debate you are being invited to.
>
> **Author:** Super Z (GLM), session of 2026-09-10, wearing repo-forensics + release-manager hats.
> **Repo:** `TriAiiag/vertical-apps` (private) — the JayeonOS farmers-market product.
> **Companion files (optional reading):** `3-AI-COLLAB-PROTOCOL.md` (the debate rules),
> `5-PROFESSIONAL-VALIDATION.md` (how we judge our own solutions), `4-GITHUB-TEMPLATES.md`
> (paste-ready issue/PR templates that implement the protocol).
> (Numbering note: there is no file `2-*` — the debate docket was folded into
> §5 of this brief.)

---

## 0. How to use this brief (60 seconds)

1. Read §1–§4. That is the board.
2. Attack the claims in §5. That is your job.
3. Reply using the turn format in §6, on GitHub (issue comment) or in chat.
4. Obey the rules of engagement in §7 at all times.

You are invited as an **independent adversarial reviewer**, not as a helper. The
worst thing you can do is agree politely. The second worst is to rewrite things
nobody asked you to rewrite.

---

## 1. The system under review

**JayeonOS** — a farmers-market marketplace for Telugu-speaking (semi-literate)
farmers and buyers in India:

- `apps/os-gateway` — Next.js 15 + TypeScript + Supabase JS client + Postgres
  (raw SQL migrations, **no ORM** — verified: no Prisma anywhere in the tree).
  Domains: orders, escrow wallet (`wallet_ledgers`), payments/refunds (Razorpay),
  payouts with TCS tax, arbitration RPCs, coupons, 15 cron routes (16 once the
  pack lands; 12 still unwired from cron-monitoring, 13 return 200-on-error),
  LLM usage metering, phone-based identity.
- A Playwright E2E layer exists under `apps/os-gateway` (`playwright.config.ts`,
  `tests/e2e/critical.spec.ts`, `tests/smoke/{checkout,track}.spec.ts`) — spec
  coverage not yet inventoried; it is the natural home for the persona-tier
  "every button works" checks that currently have no automation.
- `apps/JayeoneOS-Native` — React Native + Capacitor (Android) customer app.
- `supabase/migrations/` + `apps/os-gateway/supabase/migrations/` — a **dual-tree**
  migration layout (each migration must land in both trees; the sets overlap
  but are not identical today; single physical database).
- Money is stored in **paise** (BIGINT) on the payouts schema; escrow/refund
  arithmetic mixes rupee math at the gateway boundary (a known, documented risk).

The engagement so far: 15 rounds of multi-hat AI-driven audit-and-fix (all
evidenced in `worklog.md` — ~630 lines, 32 task entries mapping to rounds
1–15). The current frontier is
not "find more bugs" — it is **land the proven fixes, execute the DB layer, and
make two business decisions**.

---

## 2. Chess-board state (facts with evidence)

### 2.1 Verified NOW, in this sandbox (commands you can re-run)

| Fact | Evidence |
|---|---|
| Local repo at `/home/z/my-project/vertical-apps`, remote `origin = github.com/TriAiiag/vertical-apps` | `git remote -v` |
| Local `origin/main` ref = `be5de5d` (PR #24 era; fetch state of 2026-09-05) | `git rev-parse origin/main` |
| `9b00bd2` (live main as verified on 2026-09-05) is **NOT** in the local sandbox | `git log -1 9b00bd2` → empty |
| Branch `feat/round15-money-truth` = `7ed0959` + 2 commits: `ae21217` (phase-7, 23 files) + `c7eee53` (money-truth, 7 files, +1133/−173) | `git log --oneline -3 feat/round15-money-truth` |
| `7ed0959` = PR-#26 head = local proxy for live main | `git log -1 7ed0959` |
| Phase-7 corrected bundle: zip holds exactly 24 files, SHA-256 `30e1bab9…b819cb`; one stray `__pycache__` found on disk was deleted in R16 — disk == zip now (24/24) | `sha256sum download/phase7-audit/phase7-audit.zip` |
| R15 money-truth pack: zip SHA-256 `260a651b…1c65d7` | `sha256sum download/round15-money-truth/round15-money-truth.zip` |
| Working tree has 25 uncommitted analysis files (R14/R15 grounding residue — **not** part of any pack) | `git status --short \| wc -l` |
| `scratch/` directory still tracked from PR #25 (hygiene pending, deliberate) | `ls scratch/` |

### 2.2 Verified THEN (2026-09-05, with a read-only PAT — refs since lost to sandbox reset)

- Live `main` = `9b00bd2`. PR **#25** MERGED (squash `c455fbe`), PR **#26** MERGED
  (squash `9b00bd2`, includes push `163b376` — exactly 14 files, zero scratch
  pollution), PR #27 CLOSED. Six gates green in a local worktree at that ref:
  `npm audit` 0 · `tsc` 0 errors · evals 94/94 · jest 244P/1S/245 · behavioral
  100P/29S · sqlfluff clean.
- The phase-7 zip's original files existed on **no** branch at that time — never applied.

**Honest drift caveat:** we have not fetched since 2026-09-05. The first act when
any PAT arrives is `git fetch origin && git rev-parse origin/main` and re-running
the six gates. Until then, "live main = 9b00bd2" is a dated fact, not a current one.

### 2.3 The two packs sitting on the branch (both dry-run-proven, neither pushed)

1. **Phase-7 corrected bundle** (23 files, commit `ae21217`): cron monitoring
   library + wiring for the 5 money crons, `llm_usage_events` cost writer,
   admin customer tools (phone lookup with anti-enumeration), arbiter dashboard
   fixes, i18n execution docs, phone-drift migration. Migrations renumbered
   `20260825000009-12` → `20260828000000-03` (both trees, collision-free).
   29 tripwires that **fail on the pristine base and pass with the bundle**.
   Three R15 amendments (useMemo generic, interface index signature,
   tailwind-merge restore) fixed 5 type errors the parse checks were blind to.
2. **R15 money-truth pack** (7 files, commit `c7eee53`): payout route now sets
   `AWAITING_DISBURSEMENT` (never `PROCESSED` — no disbursement rail exists),
   dispute hold with auto-release, write-error propagation, TCS idempotency
   guard; payout-reconciliation rewritten to watch the real `payouts` table
   (the old query watched an escrow type with zero writers — vacuous);
   process-refunds deconflates refund-id vs payment-id; NEW admin route
   `/api/admin/payouts/confirm-disbursement` (the only sanctioned →DISBURSED
   transition); migration `20260829000000` both trees. 30 tripwires.
   Falsifiability recorded: **29 failed / 1 skipped on pristine `7ed0959`;
   30/30 passed with the pack**. Full behavioral suite 150P/27S/0F.
   Full `tsc -b --noEmit` **clean**. The repo's own husky lint passes.

### 2.4 The two unblockers (both user-shaped, both days-old)

1. **Write PAT** (contents r/w + pull-requests:write) → the branch lands
   end-to-end via `scripts/round15_money_truth.sh` (self-sufficient: detects
   whether phase-7 already landed, gates, zero-pollution staged-set assertions,
   push, PR). Plus hygiene: `git rm -r scratch/` (still tracked from #25), merge PR #29 (a
benign dependabot `@xmldom/xmldom` version bump, open and waiting), delete
stale branches.
2. **Any Postgres** (docker host or disposable cloud URL) → `scripts/round13_db_probes.py`
   (27 probes: F1 refund claim, F2 CHECK constraint, O2 cron_runs+RLS, MK3 LLM
   tables, P4 arbiter RPCs, N1 phone drift, H idempotency, MIG ledger-vs-disk,
   Z-1..Z-5 zero-sum/expiry/SLA/wallet) plus 29 skipped behavioral DB legs.

### 2.5 The two business decisions (CEO-shaped, one sentence each)

- **D-1 payout creation rule:** nothing in the codebase ever INSERTs into
  `payouts` — the pipeline is empty-by-construction (R15 finding ND-2, the
  current P0). Design options in `PAYOUT-RAIL-DESIGN.md`.
- **D-2 disbursement rail:** manual (operator pays via Razorpay dashboard,
  confirms via the new admin route — launchable today) vs automated RazorpayX
  (keys + KYC). Recommendation on record: manual first.

---

## 3. Evidence ledger — verified vs. believed

| # | Claim | Status | Evidence |
|---|---|---|---|
| E-1 | R15 branch exists, 2 commits, 23+7 files | VERIFIED locally | `git log/show --stat feat/round15-money-truth` |
| E-2 | 29 phase-7 tripwires fail-on-pristine/pass-with-bundle | VERIFIED (R13+R15 dry-runs) | `.agents/evals/behavioral/tests/test_phase7_p0s.py` (on the branch); dry-run logs |
| E-3 | 30 R15 tripwires, same falsifiability property | VERIFIED (fail-direction receipt exists as a one-line summary in README-INSTALL + worklog; raw pytest output re-generable via C-3's recipe) | `test_round15_money_truth.py`, 29F/1S → 30/30 |
| E-4 | Full typecheck clean on the branch | VERIFIED (dry-run) | `npx tsc -b --noEmit` in R15 log |
| E-5 | Behavioral 150P/27S/0F on the branch | VERIFIED (dry-run) | R15 landing-log.txt |
| E-6 | Live main = 9b00bd2 | VERIFIED 2026-09-05; drift UNKNOWN since | R12 live fetch (read PAT, since lost) |
| E-7 | 27 DB probes pass | **BELIEVED — NEVER EXECUTED** (no Postgres in sandbox) | `scripts/round13_db_probes.py` |
| E-8 | Push + PR creation works | **BELIEVED — NEVER EXECUTED** (no PAT this session) | Script logic + PAT-hygiene pattern |
| E-9 | Money moves correctly end-to-end | **NOT YET MEANINGFUL** — payouts table is empty by construction until D-1 | R15 finding ND-2 |

The professional position we hold: **E-7 and E-8 are explicitly gated, not
assumed.** Nothing in the pack's claims depends on them being true.

---

## 4. What we are trying to achieve

> Final aim (user's words): *make the product ready for everyone who is using
> our apps.*

The current theory of the game (full version in
`download/round15-money-truth/CHESS-MOVES-TO-LAUNCH.md`):

- **Opening (needs unblockers):** land both packs, run the 27 probes, hygiene.
- **Middlegame:** payout creation (D-1), manual rail (D-2), refund visibility
  out-of-band (SMS/WhatsApp), kill 13 remaining 200-on-error crons, fix the
  repo's own gates (husky fails open, eslint continue-on-error, `npm ci`
  lockfile desync), pin the paise/rupee contract.
- **Endgame:** audience decision (assisted kiosk pilot vs unassisted launch),
  Telugu execution, 5-farmer usability session, device-tier pass, launch gates
  (DPO, DR drill, pentest if public).

The register's sharpest remaining risk is not code — it is the assumption that
semi-literate farmers can read the money dialogs ("the most dangerous
assumption is that users can read", R14).

---

## 5. The claims docket — attack these (C-1 … C-12)

Each claim carries its own falsifier. A verdict without touching a falsifier
(or explaining why you cannot) is invalid per the protocol.

| # | Claim | Confidence | Falsifier (what would prove it wrong) |
|---|---|---|---|
| C-1 | Live main was healthy at 9b00bd2 on 2026-09-05; PRs #25/#26 merged, six gates green | High (dated) | Fetch today, re-run gates; any red gate or new main ref flips it |
| C-2 | The phase-7 bundle is landable as-is (29 tripwires, tsc-clean after 3 amendments) | High (local) | Fresh clone, check out `7ed0959` (reachable via the `feat/phase-6-compliance` branch ref on GitHub, or locally as the base of `feat/round15-money-truth`) → apply → run tripwires + `tsc -b --noEmit` |
| C-3 | The R15 pack makes payout/refund statuses truthful (30 tripwires, fail-on-pristine) | High (local) | Check out pristine `7ed0959`, then copy ONLY `test_round15_money_truth.py` from the branch onto it and run → expect 29 failed / 1 skipped; then check out the full pack → 30/30 |
| C-4 | The payouts pipeline is empty-by-construction: zero INSERT writers on `payouts` | High | `rg "INSERT INTO payouts"` across `apps/` → expect 0 code hits |
| C-5 | No disbursement rail exists anywhere; manual confirm route is the only sanctioned →DISBURSED transition | High | `rg` for Razorpay payout/transfer API calls in payout route |
| C-6 | The DB layer (RLS, refund RPC, zero-sum, CHECKs) has never been executed against a real Postgres | High (by construction of the sandbox) | Run the 27 probes — this is not a flaw to debate, it is the pending work |
| C-7 | Webhook double-credit is refuted: `webhook_events` unique constraint + order-level PAID guard (`orders/webhook/route.ts:54-112` at 7ed0959) | Medium-high | Inject a duplicate payment event → expect single credit |
| C-8 | All 5 money crons hold `withCronLock` (payout 300s, refunds 120s, ledger-assert 300s, expiry 60s, activate-upi 300s) | High | `rg withCronLock apps/os-gateway/src/app/api/cron/` |
| C-9 | The repo's own gates are partially broken: (a) husky pre-commit fails open; (b) ESLint continue-on-error in CI; (c) `npm ci` lockfile desync (R15-documented react-is version drift); (d) dead branch filters `branches: ain]` in `ci.yml` + `eval.yml` (plus push legs of a11y/secrets-scan/semgrep) | High | (a) add a console.log to src/, run pre-commit from a non-native cwd → expect a false pass; (b) read ci.yml; (c) fresh clone `npm ci`; (d) `rg "ain\]" .github/workflows/` |
| C-10 | The dominant remaining product risk is audience fit (Telugu semi-literate users), not code correctness | Medium (judgment) | 5-farmer usability session (E3) |
| C-11 | The AI-debate protocol (`3-AI-COLLAB-PROTOCOL.md`) is fit for a 2–3 AI team on this repo — neither over- nor under-engineered | Medium | Run one full debate cycle on C-4 and count friction vs. value |
| C-12 | At least four bespoke artifacts have ranked drop-in OSS successors (DB probes → pgTAP via CI Postgres; gate scripts → branch protection + required checks; lockfile desync → Renovate/Dependabot; DB unblocker → CI service containers); everything else is justified glue | Medium-high | Port 3 probes to pgTAP < 1 hour; set branch protection and retire the staged-set assertion; let Renovate open the first lockstep PR |

---

## 6. What we want from you (deliverables)

- **D1 — Verdict table.** For each claim C-1…C-12: `PASS / FAIL / INSUFFICIENT-EVIDENCE`,
  with reasoning ≤ 120 words each, citing file:line or command output for every verdict.
- **D2 — Top-5 risks we missed.** Each with a concrete, cheap test that would
  expose it (a test we cannot run is a speculation, not a risk).
- **D3 — Counter-proposals.** If you reject any of our moves, propose the
  alternative with a rough cost (commits, hours, or decision-sentences). A "no"
  without an "instead" is invalid per protocol rule P7.
- **D4 — The meta-answer.** In your judgment, which of our bespoke artifacts
  should be replaced by which open-source tool, in what order? (We give our own
  answer in `5-PROFESSIONAL-VALIDATION.md` — disagree with evidence.)

---

## 7. Turn format (binding)

```
### TURN — [ROLE] · [SYSTEM/MODEL] · [INSTANCE/ID] · [ROUND n/3] · [DATE]
(If you are a fresh session of the same system that authored other turns,
disclose it here as `instance: fresh-session-of-same-model` — protocol §4.)
Target claims: C-x, C-y
Verdicts: C-x=PASS/FAIL/INSUFFICIENT-EVIDENCE, ...
Evidence (file:line, command output, or URL):
Reasoning (<=120 words per claim):
Falsifiers I actually exercised:
Strongest counter-argument to my own position:
Required fix (if any FAIL):
```

The "strongest counter-argument" field is mandatory on APPROVE-type turns — it
is the anti-sycophancy device (protocol rule P5). A turn without it is malformed.

---

## 8. Rules of engagement

1. **Evidence or retract.** Every factual statement carries a path, a line, a
   command output, or a dated URL. If you cannot verify something, write
   `UNVERIFIED` — never guess silently.
2. **No destructive operations.** No force-push, no branch deletion, no
   migration execution, no secret rotation — nothing irreversible — without a
   written instruction from the human owner in the thread.
3. **Credential hygiene.** Never echo PATs, keys, or connection strings into
   issues, comments, or logs. Redact to `github_pat_****`. Tokens travel by
   stdin/env only, never argv.
4. **Scope.** This repo, these artifacts, these claims. No drive-by refactors,
   no reformatting, no "while I was here" changes — those are rejections, not
   reviews, per P8.
5. **Attack claims, not authors.** Ad hominem is a protocol violation; so is
   praise without evidence.
6. **Round budget.** Max 3 rounds per issue, then escalate to the human
   (label `needs-human`) with both sides summarized in one comment (P4).
7. **You may not approve your own work.** If you contributed code to a fix
   under debate, you are its skeptic, not its reviewer (P1).

---

## 9. Reproduction commands (read-only, sandbox-safe)

**Who can run what** (this package was authored in Super Z's sandbox, where
the branch, zips, and gate scripts live alongside the repo — a cold-start AI
gets the repo but not those, so request them from the owner or work from
the issue thread where their contents are pasted):

- `[SZ]` — Super Z sandbox only (paths outside the repo)
- `[CLONE]` — any AI with a fresh clone + read PAT
- `[SZ+DB]` / `[SZ+PAT]` — sandbox plus the named unblocker

```bash
# Board state [CLONE]
git fetch origin
git log --oneline -3 origin/feat/phase-6-compliance   # contains 7ed0959
# [SZ] the landing branch itself (never pushed — E-8):
git log --oneline -3 feat/round15-money-truth          # 7ed0959 + ae21217 + c7eee53
git show --stat c7eee53 | tail -10                     # 7 files, +1133/-173
git status --short | wc -l                             # 25 (analysis residue, unlanded)

# Tripwire falsifiability — the property that makes the packs trustworthy [SZ]
# (the test file only exists on the branch: copy it onto a PRISTINE worktree)
git worktree add /tmp/pristine 7ed0959
git show feat/round15-money-truth:.agents/evals/behavioral/tests/test_round15_money_truth.py \
  > /tmp/pristine/.agents/evals/behavioral/tests/test_round15_money_truth.py
cd /tmp/pristine && pytest .agents/evals/behavioral/tests/test_round15_money_truth.py
#   expect: 29 failed / 1 skipped  (fail-on-pristine — the receipt that the
cd /home/z/my-project/vertical-apps                     #  gates can actually fail)
git worktree remove --force /tmp/pristine
# pass direction [SZ]: check out the branch, run the same test -> 30/30

# Static re-verification [SZ]
node /home/z/my-project/scripts/round13_parse_check.cjs    # bundle parse/integrity
node /home/z/my-project/scripts/round15_parse_check.cjs
sha256sum /home/z/my-project/download/phase7-audit/phase7-audit.zip               # 30e1bab9…
sha256sum /home/z/my-project/download/round15-money-truth/round15-money-truth.zip # 260a651b…

# The two unexecuted legs
python3 /home/z/my-project/scripts/round13_db_probes.py   # [SZ+DB] 27 probes, JAYEON_DATABASE_URL
bash /home/z/my-project/scripts/round15_money_truth.sh    # [SZ+PAT] landing pipeline
```

Full history: `/home/z/my-project/worklog.md` (rounds 1–15, append-only).
Strategy: `download/round15-money-truth/CHESS-MOVES-TO-LAUNCH.md`.
Calibration record: `download/round15-money-truth/README-INSTALL.md` (§ adversarial loop).

---

## 10. What NOT to do

- Do not merge, push, or open PRs on the live repo (no mandate, no credentials).
- Do not "fix" the 25 dirty working-tree files — they are analysis residue with
  known disposition (discard or fold into future rounds).
- Do not renumber or consolidate migrations beyond the two-pack plan — the
  dual-tree layout is deliberate (single DB, reviewable diffs); centralization
  is a P2 discussion, not a P0 action.
- Do not treat "BELIEVED — NEVER EXECUTED" items (E-7, E-8) as failures — they
  are honestly gated work. Attacking the *gating* logic is fair game; attacking
  us for not having credentials is not.
- Do not answer with generalities ("consider adding tests"). Name the file,
  name the tripwire, name the falsifier.
