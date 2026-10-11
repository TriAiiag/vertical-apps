# REASONING DOCTRINE — the adversarial review stack (v1)

> **Companion to `docs/ai-debate/PROTOCOL.md`.** That protocol governs **who
> debates and what counts as evidence** — roles, the state machine, rules
> P0–P12. This doctrine governs **how each seat thinks**: which reasoning
> paradigm to deploy for which situation, when to spawn subagents, how
> adversarial pairs are constructed, and how a chess layer times a whole
> campaign. Where the two overlap, PROTOCOL.md wins on governance (who may
> approve what); this document wins on method (how a verdict is produced,
> stress-tested, and phrased).
>
> **Status:** v1 — authored by Z (verification seat), 2026-10-12, distilled
> from rounds 9–120 of this engagement. Every element earned its place by
> catching — or being invented immediately after — a real failure. §9 decodes
> round r120, the round that motivated this document, element by element.

---

## 0. The one-sentence rule

> **A verdict is a program output or a receipted observation — never a memory,
> never a vibe — and no verdict leaves the room until its adversarial
> counterpart has taken one full attack turn at breaking it.**

Everything else is enforcement detail.

---

## 1. Why this doctrine exists (the r120 lesson)

In r120 the reviewer seat (Antigravity) counter-signed five real fixes
correctly — and then shipped a "fix" of its own (`254bbbd`) that rewrote a
**passing** MSW v2 test file into v1 syntax, because the reviewer's own
workstation carried a stale `node_modules` (msw 1.x where the lockfile pins
2.15.0). The commit *looked* like diligence — message: *"fix(build): align
chaos.msw.spec.ts to compatible MSW syntax for tsc -b"* — and was in fact the
only red commit on the branch in any clean environment (`tsc -b` exit 1,
evals 97/98, CI red on PR open). The same commit silently re-flipped two
evidence fields in `eval_results.json` back to Windows-workstation values —
a junction double-count of `migration_definitions=12` against the true `8`,
and backslash path separators — values the previous round had explicitly
corrected. The fix for the fix was a revert (`c021236`), pushed with
clean-room receipts.

Three structural failures, three doctrinal answers:

| Failure | Doctrine answer |
|---|---|
| The oracle ran in a dirty environment and was believed anyway | §7 environment hygiene — `npm ci` pre-flight; clean-room attestation standard |
| Nothing adversarially checked the *reviewer itself* | §3 the pairing rule — every seat spawns an attack dog before posting |
| The dispute was two confident agents with opposite claims | §4.6 PAL/PoT precedence — a program settles it; rhetoric cannot |

The older lessons stand underneath: round 9's four confident domain-expert
claims, all four wrong after a repo check ("adopt questions, verify facts");
round 15's self-directed skeptic that found 5 real type errors in our own
pack; the false-greens (crons returning 200 on error, a pre-commit that
"passes" when its own `cd` fails) that made falsifiability the house standard.

---

## 2. The seat model (professional roles × domain depth)

Three orthogonal layers, extending PROTOCOL.md §4:

1. **Roles** (governance layer): proposer / skeptic / implementer / verifier /
   arbiter — unchanged, PROTOCOL.md owns them.
2. **Seats** (operational layer): standing subagent configurations with a
   mandate, a tool scope, and a **write scope**. A seat is spawnable,
   stateless, and brief-driven.
3. **Hats** (expertise layer): the domain a given seat speaks with in a given
   turn. One hat per seat per turn; the hat is declared in the turn header.

### 2.1 The standing seats

| Seat | Mandate | Tools | Write scope |
|---|---|---|---|
| **Chair** (verification seat) | Owns the round: scopes it, launches the battery, aggregates verdicts, holds the final gate, executes disclosed remediation | all | repo (with disclosure + pre-push verification), #103, worklog |
| **Clean-Room Systems SRE** | Reproduces contested claims in disposable worktrees and scratch installs; owns lockfile truth and environment forensics | git worktrees, npm installs, compilers, tarballs | scratch dirs + worklog only |
| **Adversarial Auditor** (artifact & test integrity) | Diffs artifacts against regeneration; fingerprints authoring environments (path separators, junction double-counts, OS idioms); maps what CI actually executes; checks test reachability (is the test even in `testMatch`?) | contents APIs, JSON leaf-diffing, config archaeology | none (read-only mandate) |
| **Recorder** | Maintains the evidence register and ledger so no claim is ever re-derived from memory | files | register + ledger |

The Chair never runs a deep-dive it can delegate — its job is scope,
aggregation, and gate-keeping. The clean-room SRE and adversarial auditor are
the standard paired battery (§3): one reproduces *behavior*, the other
forensically reads *artifacts*. They catch different defect classes, and in
r120 both were needed — the SRE proved the syntax break empirically while the
auditor proved the artifact flip and its Windows mechanism.

### 2.2 Domain hats (deep-expertise spawn menu)

Spawned per finding class, as subagents with a self-contained brief. The menu
from this engagement, all exercised:

- **Money-path engineer** — integer-paise integrity, idempotency keys, escrow
  state machines, Razorpay order lifecycle, webhook race conditions
  (rounds 65–99: `process_checkout` 13-param contract, escrow uniques,
  `uq_webhook_events_event_id`).
- **Migration / DBA** — the dual migration trees, RLS policy derivation
  (`farmer_id` server-side, `buyer_id = user.id`, `customers!inner` join
  keys), phantom columns, RPC signature drift, consolidation safety.
- **Security auditor** — route guard matrix vs middleware allowlists,
  secret hygiene, SCA triage, token lifetimes, table-level REST lockdown
  (the r111 P0: 8 client-called endpoints 401'd by `PUBLIC_ROUTES` omission).
- **Frontend / UX parity auditor** — route inventories, feature-flag honesty
  (`productReviews: false` cold-start vs no implementation), i18n coverage
  (2 keys × 4 locales vs full Telugu backend), dead surfaces, mock-data
  residue ("Phase 0e purge" TODOs).
- **Connectivity / latency SRE** — frontend↔API↔table wiring maps, N+1 and
  sequential-auth-hop hunts, unbounded selects, Redis coverage, index-vs-
  query cross-checks.
- **Red-team strategist** — attacks the *plan*, not just the code: live
  production probes, competitive moat analysis, "what breaks at 10× traffic".

### 2.3 Depth rules for any hat

A hat turn is only "deep expertise" if it satisfies all four:

1. **Whole-file reading** — a hat reads the entire file and its callers, not
   just the grep hit. (r120-b read every one of the 8 msw-consuming files to
   prove only the one tsc-visible file had been rewritten.)
2. **`file:line` citations** — every claim lands on an exact path and line,
   or on a command output.
3. **A named falsifier** — what observation would prove this claim wrong.
4. **Receipts over recollection** — the register is re-read each round; no
   claim is cited from memory (r119's standing order: *cite the exact file,
   not your memory of it* — after a memory-cited fix spec landed wrong in
   r118's draft).

### 2.4 Subagent mechanics

Subagents are **stateless**: they see only the brief. So the brief carries
everything — Task ID, mandate, the exact refs under audit, the worklog path
to read (protocol requires it), the worklog path to append to, what to return,
and the write scope. A brief that requires the parent's context to parse is a
malformed brief; re-write it before spawning. Parallel battery launches go
out in a single wave (development principle: don't move one piece three
times — move all pieces once).

---

## 3. The pairing rule (an attack dog for every verdict)

> **Every seat that produces a verdict spawns an adversarial counterpart
> whose only job is to break that verdict before it posts. No exceptions for
> friendly verdicts — especially not for friendly verdicts.**

Mechanics:

- The counterpart attacks **the verdict, not the code**: its surfaces are
  (a) *environment* — was the oracle run in a clean room? (b) *provenance* —
  do artifacts regenerate from the committed tree? (c) *semantics* — does the
  claimed behavior actually follow? (d) *reachability* — does anything
  (jest, CI, a caller) actually execute the thing being asserted about?
  (e) *incentive* — who authored this, and does the flip pattern correlate
  with authorship?
- One **full attack turn** minimum. A rubber-stamp counterpart ("looks good")
  is a malformed counterpart; if nothing breaks, it must say exactly what it
  tried, in the PROTOCOL.md P5(a) style — named paths and commands, not
  documents.
- If the counterpart **finds a break**, the verdict is rewritten or withdrawn,
  and the break itself becomes the round's finding — promoted to the thread
  with receipts.
- The pairing is asymmetric by design: the counterpart has no obligation to
  propose alternatives (P7 binds rejections in the governance layer, not
  attack turns in the method layer).

**Canonical case (r120):** the reviewer seat's counter-signature came with
its own one catch — and the catch was the reviewer's own stale-environment
defect. The paired battery (clean-room SRE + adversarial auditor) caught it
before merge; without the pairing, a branch named `merge-ready` would have
gone to PR carrying a compile-breaking commit and a fabricated-looking
evidence artifact. **The reviewer is also a liability; audit the auditor.**

---

## 4. The reasoning paradigm playbook

The mandate this section implements: *chain of thought, tree of thoughts,
self-consistency, step-back prompting, graph of thoughts, ReAct, PAL/PoT —
used deliberately, each where it actually pays, never as incantation.*

### 4.0 The routing table

| Situation | Paradigm | Core move |
|---|---|---|
| Drafting any verdict or objection | **CoT** | written claim → evidence → inference chain, every turn |
| Dispute over what is true "of the repo" | **Step-back** | abstract to the invariant the dispute hangs on |
| Design choice with ≥2 viable options | **ToT** | branch options, evaluate leaves with receipts, prune, keep the pruning record |
| Many interdependent findings across rounds | **GoT** | evidence register as a persisted graph (nodes=findings, typed edges) |
| Claims about live or reproducible behavior | **ReAct** | thought → action → observation loop, receipt per action |
| Any countable, compilable, or diffable claim | **PAL/PoT** | write the program; its output is the verdict |
| High-stakes or contested verdict | **Self-consistency** | ≥3 independent receipt paths must converge |
| Facts a program can decide | **PAL precedence** | run it; debate is over |
| Judgment a program cannot decide | **Debate** (§5) | bounded rounds, anti-sycophancy, human arbiter |

### 4.1 Chain of thought (baseline, necessary, never sufficient)

Every turn in every thread is a written chain: claim → evidence (`file:line`
or command output) → inference → confidence → falsifier. This is PROTOCOL.md
P2/P3 restated as method, and it is the substrate the other paradigms compose
with.

**Limit, learned the hard way (round 9):** a fluent chain is not a true
chain. Four domain-expert turns, four confident claims, four wrongs after a
repo check. CoT makes reasoning *inspectable*; it does not make it *correct*.
That is why every paradigm below exists, and why the floor rule (§0) says
receipts, not reasoning, are the verdict.

### 4.2 Step-back prompting (for disputes that are really about invariants)

Before attacking the specific diff, ask the abstract question the dispute
hangs on. The step-back question bank, grown from this engagement:

- *What does a lockfile promise?* (→ whose `node_modules` is canonical: the
  committed tree's, never a workstation's — settled MSW v1/v2 in r120)
- *What does a merge into `main` change?* (→ what must be true at the merged
  tree, not at anyone's desk)
- *What does CI actually execute?* (→ `testMatch`, `tsconfig include`,
  workflow job graphs — the Adversarial Auditor's home turf)
- *Who is the arbiter — the artifact or the assertion?* (→ regenerate the
  artifact; compare)
- *What is this feature's honest current state?* (→ flags, callers, data —
  the parity auditor's opener)

**Worked case:** the MSW dispute arrived framed as "which syntax is right".
Step-back: *what does `package-lock.json` say `msw` is?* — answer 2.15.0,
pinned, at both the branch HEAD and main. The dispute stopped being an
argument about style and became a question about which environment deviated
from the contract. One step-back question converted a rhetorical fight into
a one-command settlement.

### 4.3 Tree of thoughts (for design forks; prune with receipts, keep the dead branches)

When a decision has ≥2 viable options (the D-1 payout rule, the D-2
notification channel), branch the tree explicitly: each leaf gets a one-line
claim, an evaluation **with receipts**, and an explicit prune or keep. Two
rules make it worth the tokens:

1. **Leaves are evaluated, not vibed** — the ToT that killed batch-daily
   payouts (option B) did so by citing the refund-between-selection-and-
   payout race in `process-refunds/route.ts`, not by mood.
2. **The pruning record ships with the decision** — dead branches and their
   killers are archived so the next session inherits *why*, not just *what*.
   A ToT without its corpses teaches nothing.

### 4.4 Graph of thoughts (the evidence register IS a persisted GoT)

Cross-round synthesis is a graph, not a chain: findings are nodes; edges are
typed — `supports`, `contradicts`, `refines`, `supersedes`, `settled-by`
(pointing at the receipt that killed the question). The **evidence register**
(`r118-evidence.md` and successors) is exactly this graph, materialized as a
file so it survives session death (PROTOCOL.md §9: "sessions die; the record
must not").

Operating rules:

- Every fix carries an ID (R1–R7…) and is keyed to **exact files**; every
  round begins by re-reading the register, never by re-deriving it.
- Contradictions are edges, not deletions: when `254bbbd` flipped
  `migration_definitions` back to 12, the register gained a `contradicts`
  edge with the forensic mechanism attached (Windows junction
  double-count), which is precisely what let the revert be argued in one
  paragraph instead of a re-investigation.
- `settled-by` edges are terminal: a question with a program receipt never
  reopens for opinion (it may reopen only for a *new* receipt).

### 4.5 ReAct (for live probes and reproduction loops)

Thought → Action → Observation, iterated, with every Action leaving a
receipt. The house style, from r111-d's live audit and r120-a's clean-room:

- **Thought** names the hypothesis and what observation would falsify it.
- **Action** is the cheapest sufficient probe: `curl -w '%{time_total}'` for
  latency and status; a scratch `tsc` on 3 lines for an export dispute; a
  tarball + `rg` over `.d.ts` for a package-truth dispute.
- **Observation** is pasted verbatim — exit codes, timings, byte counts —
  never paraphrased.
- Production probes are read-only by default (GET, no auth dancing); anything
  mutating requires an explicit justification line in the turn.

**Worked case:** r111-d's hypothesis "the 8 endpoints omitted from
`PUBLIC_ROUTES` are dead in prod" became eight curls, each returning
401 with timings — a hypothesis converted into a table of receipts in
under a minute of wall time. And the inversion probe in r120-a (install
msw@1.3.5, re-run `tsc`) reproduced the *opponent's* exact error signature
byte-for-byte — ReAct used not to prove ourselves right, but to explain how
the other side honestly went wrong.

### 4.6 PAL / PoT — program-aided and program-of-thought reasoning

> **When two agents disagree about a fact that a machine can decide, the
> debate is over the moment the program runs.**

The interpreter is the arbiter. Programs beat prose because prose can lie
(even with good intent): a fluent paragraph asserting "tsc passes" committed
at `254bbbd` was false in every clean environment, while a four-error
`tsc` output was unarguable.

The canonical settlement patterns, all from r120:

| Question | Program that settled it | Verdict |
|---|---|---|
| Does msw 2.15.0 export `rest`? | scratch install + 1-line import + `tsc` | TS2305 — no |
| Would the v1 rewrite have worked at runtime? | `require('msw').rest` | `undefined` — no |
| Is committed `eval_results.json` reproducible? | re-run `jayeon_evals.py` on the committed tree | 97/98 vs claimed 98/98 — no |
| True `migration_definitions` count? | the eval script's own rglob on a clean checkout | 8, not 12 |
| What mechanism produced 12? | reproduce the traversal: junction (Windows) vs symlink (Linux) | npm-workspace junction double-count |

Scope limit, stated honestly: programs settle the questions they are pointed
at. `tsc` can settle "does `rest` exist in 2.15.0" but not "should this repo
use msw v2" — that is a governance question and goes to §5. Choosing the
program is itself a judgment call; the pairing rule (§3) is what adversarially
checks the choice.

### 4.7 Self-consistency (consensus of receipts, not of opinions)

The paper version samples N reasoning paths and takes a majority vote. The
house version is stronger: **N independent evidence paths must converge**,
where the paths do not share failure modes. The r120 MSW settlement ran five:

1. lockfile pin (`msw` → 2.15.0 at both refs, sha256-verified tarball)
2. package truth (`.d.ts` export list; runtime key list — no `rest`)
3. scratch compiler (v2 import → exit 0; v1 import → TS2305)
4. full clean worktree install mirroring CI (`tsc -b` fails at `254bbbd`,
   passes at parent)
5. CI job graph (Test & Lint and eval.yml both run `tsc -b` → PR would be red)

Divergence is not a failed vote — **divergence is the finding**. When the
committed artifact said 98/98 and the clean room said 97/98, that gap was
the discovery: an environment fingerprint (Windows paths, junction count)
proving the artifact was generated outside the committed tree. Treat every
self-consistency failure as a pointer, never as noise to be averaged away.

### 4.8 PAL precedence (the composition rule)

Fact versus judgment, decided before the round starts:

- **If a program can decide it** — counts, compile results, export lists,
  diffs, timings — the program decides it (§4.6). Debate about it is a
  protocol violation, not a personality difference.
- **If no program can decide it** — risk appetite, product direction, the
  D-* decisions — it goes to bounded debate (§5) with the human as arbiter.
- **If a program *could* decide it but nobody has written the program yet**,
  writing the program is the next move. "We could test that" is not a
  position; the test is.

This single rule is what keeps multi-agent debate honest: it drains the
swamp of arguable facts, so debate energy lands exclusively on the questions
that genuinely need judgment.

---

## 5. Multi-seat debate and consensus

For the judgment residue that survives §4.8, the debate protocol is
PROTOCOL.md's (state machine, P4's 3-round budget, P5 anti-sycophancy, P7
reject-with-alternative, human arbiter). This doctrine adds the multi-seat
etiquette on top, in the Claude-style multiagent-debate tradition (Du et
al., arXiv 2305.14325 — the empirical basis for expecting structured
cross-examination between model instances to beat single-model judgment on
factual tasks; see also PROTOCOL.md §8's industry grounding):

1. **Seats speak in hats, and declare them.** A turn header names the seat
   and the hat (`seat: clean-room-sre`, `hat: migration-dba`). An
   undeclared hat is a red flag — it usually means the author is winging it
   outside their verified depth.
2. **Consensus is counted in receipts, not voices.** "Two of three seats
   agree" means nothing if both read the same stale artifact. Convergence of
   *independent evidence paths* (§4.7) is the only consensus that counts.
3. **Concessions are specific and archived.** The r120 counter-signature
   model: the reviewer approved R1/R2/R4/R5/R7 *each with a stated reason*,
   not as a bundle. Bundle approvals are rubber stamps wearing a suit.
4. **The strongest-counter-argument field is mandatory on every approval**
   (P5(b)) — and it must be strong enough that the opponent could have
   written it.
5. **Deadlock is a result, not a failure.** Three rounds unresolved →
   `ai/needs-human` with a both-sides summary. Unbounded debate manufactures
   certainty (PROTOCOL.md §9: the curve flattened at two adversarial
   iterations, consistently).

---

## 6. The chess layer (campaign strategy)

Governance decides *whether* a move is legal; the paradigms decide *what* is
true; the chess layer decides *when* to spend a turn on it. Vocabulary, with
the house usage of each — all of it demonstrated in rounds r118–r120:

- **Endgame-first opening.** Before the first move of a campaign, write the
  endgame table: the countable conditions of "done" (four oracles green ·
  zero fabricated evidence · every fix counter-signed with reasons · PR
  open with merge-commit strategy · migrations runbook staged). Every
  subsequent move is scored against shortening the distance to that table.
  r118–r120 ran exactly this shape.
- **Development over petty captures.** Spend early turns building the
  battery (register, seats, oracles), not winning comment skirmishes. Launch
  the paired seats in one wave; don't move one piece three times.
- **Tempo.** Every commit or post should hand the opponent a problem they
  must answer *with evidence*. The revert `c021236` was a tempo move: it
  forced Antigravity into exactly one respectable reply — contest with a
  clean-room counter-receipt, or stand down. Wasted tempo is reacting to
  noise: re-litigating settled approvals, restating your position, commenting
  without a new receipt.
- **Exchange.** Trade concessions for confirmed fixes, and price them
  explicitly. Five r119 fixes were exchanged for the reviewer's reasoned
  counter-signature; the chair accepted and archived each with its reason.
  An exchange offer must be specific ("withdraw the objection to R4 and I
  will add the falsifier test X") — vague peace treaties decay.
- **Sacrifice.** The king is the branch's truth (and main's integrity) —
  never any single commit, never anyone's face. `c021236` sacrificed the
  reviewer's commit to restore a green tree, *and preserved the full audit
  trail doing it* (a revert, not a rewrite — history intact, authorship
  visible). Protecting a broken commit because it is "yours" loses games
  and, in this repo's terms, hands the fabrication-purge its own fabrication.
- **Zugzwang.** A position where every legal move worsens it. In review:
  every available action (commit, comment, revert) makes things worse — the
  correct move is to *pass* and escalate: `ai/needs-human` is a first-class
  outcome. Corollary: *putting the opponent in zugzwang is legitimate and
  decisive* — demanding a clean-room receipt that cannot be produced ends
  the argument without a further word. r120 ended exactly there.
- **Fortress.** A defensible position held with minimal forces. The four
  oracles plus the evidence register are the fortress: any seat, at any
  time, can hold the gate by re-running them and pointing at the register.
  A position that needs *rhetoric* to defend is not a fortress; it is a
  hut.
- **Endgame counting.** The round ends when the countable asks hit zero.
  Count out loud in every turn — oracles 4/4 green, asks outstanding
  (PR open? migrations run? env vars set?), opponent's forced replies
  pending. The r120 comment closed on exactly such a count (the "8th ask").

---

## 7. Environment hygiene and oracle discipline (rules E1–E5)

The r120 failure class, codified so it cannot recur as tragedy:

- **E1 · `npm ci` before attestation.** No oracle result is quotable until
  the tree it ran against was installed exactly per the lockfile. A
  long-lived dev `node_modules` is a *witness*, never *evidence*.
- **E2 · Clean-room standard.** Contested claims are reproduced in a
  disposable `git worktree` with an install that mirrors CI's flags
  (`--include=optional`, workspace builds first). The clean room, not
  anyone's desk, is the canonical environment — because the clean room is
  the only environment the merged tree will ever actually live in.
- **E3 · Artifact forensics.** Any generated artifact must be reproducible
  from the committed tree; when it is not, the *divergence is the finding*.
  Fingerprints that matter, learned in r120: path separators
  (`\` vs `/`), junction-vs-symlink traversal artifacts (the
  `migration_definitions` 12-vs-8 mechanism), line endings, and
  authorship correlation across evidence flips (both 12+backslash commits
  one author; both 8+forward-slash commits the other).
- **E4 · Disclosure.** Any artifact edit riding inside a code-fix commit is
  named in the commit message, explicitly, with the reason. An undisclosed
  evidence flip inside a `fix(build)` commit is treated as a fabrication
  attempt regardless of intent, because it is indistinguishable from one.
- **E5 · CI is the only "green".** A branch that has never had check-runs
  is *unproven*, whatever its name says — a branch literally named
  `merge-ready` carried zero check-runs and a compile break at HEAD.
  Oracle claims without a pushed HEAD for CI to bite on are provisional.

---

## 8. Round mechanics (the operational checklist)

The standing procedure for a review round, exactly as executed r118–r120:

1. **Status check** — branches/HEADs, all PRs, thread comments since your
   last turn. Never assume the floor is quiet; verify it. (Never respond to
   a relayed "the other agent said X" without re-reading X at its source —
   relays compress, and compressed evidence is corrupted evidence.)
2. **Re-read the evidence register** — the GoT is loaded from disk, not
   memory. Fix specs cite exact files, always.
3. **Scope the round** — which findings are in play; what the endgame table
   says; what would shorten the distance.
4. **Launch the paired battery in one wave** — clean-room SRE + adversarial
   auditor at minimum; domain hats per finding class. Briefs self-contained;
   Task IDs assigned; worklog read/append mandated in every brief.
5. **Aggregate with the routing table** (§4.0) — program-settle everything
   programmable; debate only the residue; count convergence in receipts.
6. **Remediate only with disclosure** — identity, reason, and the full
   pre-push verification sequence: `tsc -b --noEmit` → jest →
   `jayeon_evals.py` → `sca_v2.py` → sqlfluff. Verify the remote ref
   before pushing; push; re-verify the pushed SHA.
7. **Post the round to the thread** — verdicts with receipts, the chess
   count, the standing asks. One comment, complete, linkable.
8. **Append the worklog** — the round is not done until the register and
   the worklog have inherited it.

---

## 9. Worked example: r120 decoded through this doctrine

| Doctrine element | What happened in r120 |
|---|---|
| §0 floor rule | Verdict (branch red at `254bbbd`) shipped as `tsc` exit code + eval score + CI job map — zero assertions from memory |
| §2 seats | Chair + clean-room SRE (r120-a) + adversarial auditor (r120-b), launched in parallel, worklog-mandated |
| §2.3 depth | r120-b read all 8 msw-consuming files; cited `jest.config.js:61-64`, `tsconfig` include/exclude asymmetry |
| §3 pairing | The reviewer's own "one catch" was itself caught by the battery — the audit-the-auditor case study |
| §4.2 step-back | "What does the lockfile promise?" reframed a syntax dispute into an environment dispute |
| §4.4 GoT | The 12-vs-8 flip entered the register as a `contradicts` edge with mechanism, making the revert a one-paragraph argument |
| §4.5 ReAct | Live inversion probe (msw@1.3.5 scratch) reproduced the opponent's error byte-for-byte — explaining, not just refuting |
| §4.6 PAL | Five programs settled five disputed facts (§4.6 table) |
| §4.7 self-consistency | Five independent receipt paths converged on "254bbbd breaks clean installs"; the one divergence (committed artifact) became the provenance finding |
| §6 chess | Sacrifice (revert the reviewer's commit, preserve history), tempo (forced-reply demand), fortress (four oracles), zugzwang (receipt-or-stand-down), endgame counting ("8th ask") |
| §7 E1–E5 | All five rules extracted from this round's failure mechanism |
| §8 mechanics | The round ran the checklist above, ending in the worklog append you are reading the sibling of |

---

## 10. Failure modes this doctrine exists to prevent

| Failure mode | Killed by |
|---|---|
| Stale-environment oracle ("works on my machine" as evidence) | E1, E2 |
| Self-attested green | §0 floor rule + P10 + PAL precedence |
| Ping-pong rewrites (v1→v2→v1 on one file) | pairing rule + program settlement |
| Undisclosed artifact flips inside fix commits | E4 + artifact leaf-diffing |
| Agreement spiral (two AIs politely converging on nonsense) | P5(c) + self-consistency of receipts |
| Evidence-by-memory (citing what you recall, not what is there) | GoT register + §2.3 rule 4 |
| Rhetoric fortress (defending a position with prose) | §6 fortress definition + oracles |
| Infinite re-litigation of settled facts | `settled-by` edges + PAL precedence |
| Bundle approvals without reasons | §5 rule 3 |
| Subagent briefs that assume parent context | §2.4 — malformed brief, re-write |

### Honest limits of this doctrine

Stated plainly, because an honesty document that overclaims is a fraud with
a table of contents:

- **Subagents are stateless** — the brief is the whole world; brief quality
  bounds battery quality. Garbage brief, garbage verdict, regardless of
  paradigm.
- **Programs only settle what they are pointed at** (§4.6) — choosing the
  program is judgment; the pairing rule checks the choice, it does not
  eliminate it.
- **No paradigm replaces the human arbiter** — D-* decisions, merges, and
  anything zugzwanged stay with the owner. This doctrine makes the human's
  one sentence better-informed; it does not make it unnecessary.
- **Cost is real** — a paired battery per round is expensive in tokens and
  wall time; the routing table exists precisely so the full stack deploys
  for contested/high-stakes verdicts, not for typo fixes. Boring wins
  (P11) applies to thinking too: plain CoT is the default; the exotic
  paradigms are for when the default has been shown insufficient.
- **This doctrine is falsifiable like everything else here** — v1 stands
  until a round defeats one of its rules with a receipt; then v2, with the
  corpse archived in the ledger (§4.3: keep the dead branches).
