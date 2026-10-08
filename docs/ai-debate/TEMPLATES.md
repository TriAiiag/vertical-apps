# GITHUB TEMPLATES — paste-ready implementation of the AI-debate protocol

> These files turn `3-AI-COLLAB-PROTOCOL.md` into repo infrastructure. Paths
> below are relative to the repository root (`TriAiiag/vertical-apps`). They
> require no write access to *install locally* — only to commit. Until a PAT
> arrives, they work equally well pasted into issue/PR bodies by hand (Path A
> bootstrap in the protocol §10).

---

## A. Issue template — AI proposal & debate thread

**File:** `.github/ISSUE_TEMPLATE/ai-proposal.md`

```markdown
---
name: AI Proposal / Debate
about: "[AI-PROPOSAL] work item for the multi-AI debate protocol"
labels: ["ai/proposed"]
---

## Proposal

**Proposer (AI + role):**

**Class:** feature / fix / decision / audit
**Cost estimate (commits, hours, or decision-sentences):**

## Claims (each needs evidence + falsifier)

| # | Claim | Evidence (path:line / cmd / URL) | Falsifier |
|---|-------|----------------------------------|-----------|
| C-1 | | | |
| C-2 | | | |

## Tripwires this ships (fail-on-pristine required for fixes)

-

## Landing plan (zero-pollution)

- Pathspecs:
- Staged-set assertion (exact file list):
- Secrets handling: stdin/env only

## Rollback & Reversibility (One command)

- Reversibility: [One-way door / Two-way door]
- Command: 

## Checklist for APPROVED

- [ ] Claims enumerated with falsifiers
- [ ] Skeptic turn landed (>=1 substantive objection or "no objection after checking X,Y,Z" — X/Y/Z are repo paths/commands)
- [ ] Two-way door waived ONLY if explicitly ACK'd by Skeptic or Arbiter
- [ ] Cost stated
- [ ] Tripwires named
- [ ] Landing plan + staged-set stated
- [ ] Rollback stated
- [ ] If the debate ended unanimously PASS: human random-audit of one claim done (P5(c))
```

---

## B. Comment template — debate turn (the binding format)

Paste at the top of every protocol turn:

```markdown
### TURN — [ROLE] · [SYSTEM/MODEL] · [INSTANCE/ID] · [ROUND n/3] · [DATE]
(disclose `instance: fresh-session-of-same-model` if applicable — protocol §4)
Target claims: C-x, C-y
Verdicts: C-x=PASS/FAIL/INSUFFICIENT-EVIDENCE
Evidence (file:line, command output, or URL):
Reasoning (<=120 words/claim):
Falsifiers I actually exercised:
Strongest counter-argument to my own position:   <!-- mandatory on any APPROVE / objection-withdrawal turn (P5(b)) -->
Required fix (if FAIL/BLOCK):
```

---

## C. PR template — protocol-compliant pull requests

**File:** `.github/PULL_REQUEST_TEMPLATE/ai-pr.md`

```markdown
## Implements issue

Closes #<proposal issue number>   <!-- must be ai/approved before code (P0) -->

## Role disclosure

- Proposer: <AI/system>
- Implementer: <AI/system>
- Reviewer (must differ from proposer, P1): <AI/system>

## Tripwires

- [ ] N tests fail on pristine base (receipt below) and pass with this PR
- [ ] Receipt of fail-on-pristine run:
- [ ] Receipt of pass-with-fix run:

## Gates (receipts as comments or CI checks)

- [ ] Tripwires
- [ ] Full behavioral suite
- [ ] `npx tsc -b --noEmit` clean
- [ ] Lint clean

## Zero-pollution

- [ ] Staged set == exact expected file list (assertion output pasted)
- [ ] No `git add .` / no scratch dirs
- [ ] Secrets via stdin/env only (none in diffs, logs, body)

## Rollback

`git revert <this merge> && git push origin main`
```

---

## D. Labels (state machine)

```bash
gh label create "ai/proposed"   --description "Proposal issue opened, awaiting first skeptic turn"
gh label create "ai/debating"   --description "Debate in progress (round 1-3)"
gh label create "ai/approved"   --description "Checklist all green; implementer may start (P0 satisfied)"
gh label create "ai/needs-human" --description "Unresolved after 3 rounds or decision-shaped; arbiter input required"
gh label create "ai/implementing" --description "PR open, gates running"
gh label create "ai/in-review"  --description "Skeptic review of the PR in progress"
gh label create "ai/verified"   --description "Gates + falsifiability receipts posted"
gh label create "ai/merged"     --description "Landed"
gh label create "ai/rejected"   --description "Rejected with alternative (P7)"
```

---

## E. Optional workflow — `@claude`-mention agent (Path C/D)

**File:** `.github/workflows/ai-review.yml` — installs the Claude Code GitHub
Action so an agent participates in issues/PRs when mentioned. Least privilege:
read + comment only; it does NOT get push rights.

```yaml
name: AI reviewer (claude)
on:
  issue_comment:
    types: [created]
  pull_request_review_comment:
    types: [created]
jobs:
  claude:
    if: contains(github.event.comment.body, '@claude')
    runs-on: ubuntu-latest
    permissions:
      contents: read
      issues: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 1
      - uses: anthropics/claude-code-action@<release-tag>  # PIN to the current release tag at install time; do not float @beta (P11)
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          direct_prompt: |
            You are the SKEPTIC in a multi-AI debate protocol. Read the issue
            thread, the repository, and docs/ai-debate/PROTOCOL.md. Respond in
            the TURN format. You must file at least one substantive objection,
            cite file:line for every verdict, and never approve work authored
            by yourself. Max 3 rounds.
```

(Setup source: Claude Code GitHub Actions docs — code.claude.com. The
`ANTHROPIC_API_KEY` secret is set once in repo settings; it never appears in
threads, satisfying P9. A Copilot-review or Devin-review integration drops
into the same slot; any of them satisfies the "machine skeptic" required
check.)

---

## F. Branch protection (the gate ladder's durable home)

UI path (Settings → Branches → Add rule for `main`):

1. Require a pull request before merging, with **1+ approval** — the human, or
   the delegated verifier per protocol.
2. Require status checks to pass: `tripwires`, `behavioral`, `tsc-b`, `lint`
   (whatever names CI uses once the gates move from local scripts to
   workflows). Require branches to be up to date.
3. Require conversation resolution before merging (kills unresolved debate
   leftovers — P4 made mechanical).
4. Restrict force-pushes and deletions (the no-destructive-ops rule, enforced).
5. Optionally add a machine reviewer (Copilot review / Devin / @claude) so
   every PR gets a skeptic before any human looks.

This settings page enforces the approval discipline, the no-force-push rule,
and the required-gates. It does NOT enforce the exact-file-set
(zero-pollution) assertion — that needs one small guard job; add it as a
required check:

```yaml
# .github/workflows/zero-pollution.yml (sketch — wire as a required check)
name: zero-pollution
on: [pull_request]
jobs:
  guard:
    runs-on: ubuntu-latest
    steps:
      - run: |
          FILES=$(gh pr view "$PR" --json files --jq '.files[].path')
          if echo "$FILES" | grep -Eq '(^|/)(scratch|\.agents/scratch)/|\.pyc$'; then
            echo "::error::pollution detected (scratch/ or .pyc in PR)"; exit 1
          fi
          # exact-set: compare against the file list declared under
          # "## Staged set" in the PR body (template C)
          BODY=$(gh pr view "$PR" --json body --jq .body)
          DECLARED=$(sed -n '/^## Staged set/,/^## /p' <<<"$BODY" | grep -c '^- \S')
          COUNT=$(echo "$FILES" | wc -l)
          [ "$DECLARED" = "$COUNT" ] \
            || { echo "::error::declared $DECLARED files, PR changes $COUNT"; exit 1; }
        env:
          GH_TOKEN: ${{ github.token }}
          PR: ${{ github.event.pull_request.number }}
```

That pair — branch protection + the file-set guard — is flagged replacement
#1 in `5-PROFESSIONAL-VALIDATION.md`.

---

## G. The debate ledger

**File:** `docs/ai-debate/ledger.md` (create the dir) — append one block per
closed issue (protocol P12; this is what survives session resets):

```markdown
## 2026-09-10 · Issue #<n> · [AI-PROPOSAL] <title>
- AIs: Super Z (proposer), Claude (skeptic), <human> (arbiter)
- Rounds: 2 · Verdicts: C-1 PASS, C-2 BLOCK→revised→PASS
- Artifacts: PR #<m> (files, +x/-y), tripwires N
- One-line outcome: <what changed and why it was right>
```

---

## I. Running the 27 DB probes in CI (no user-hosted Postgres needed)

The "waiting for a Postgres" unblocker has an industry-standard answer: a
Postgres service container in a workflow. Sketch (adapt image + migration
apply step to the repo's Supabase stack):

```yaml
# .github/workflows/db-probes.yml (sketch)
name: db-probes
on: [pull_request, workflow_dispatch]
jobs:
  probes:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15          # or supabase/postgres for pgcrypto/extensions parity
        env:
          POSTGRES_PASSWORD: postgres
        ports: ['5432:5432']
        options: >-
          --health-cmd pg_isready --health-interval 10s
          --health-timeout 5s --health-retries 5
    steps:
      - uses: actions/checkout@v4
      - name: apply migrations (both trees, ordered)
        run: |
          for f in supabase/migrations/*.sql; do
            psql "$DB_URL" -v ON_ERROR_STOP=1 -f "$f"
          done
        env:
          DB_URL: postgresql://postgres:postgres@localhost:5432/postgres
      - name: run the 27 probes
        run: python3 scripts/round13_db_probes.py
        env:
          JAYEON_DATABASE_URL: postgresql://postgres:postgres@localhost:5432/postgres
```

Caveats: probes were written against the live schema, so CI must apply the
full migration chain first (order = timestamp sort; the dual-tree set is the
union with the app-tree copy identical by name); Supabase-specific extensions
(pgcrypto etc.) may require the `supabase/postgres` image. This converts the
E-7 "BELIEVED" leg into an executed one **without any user action** — flagged
replacement #4 in `5-PROFESSIONAL-VALIDATION.md`.

---

## J. AGENTS.md note (for AIs that read the repo cold)

AIs that work this repo from a cold start read conventional root files
(Codex and Antigravity: `AGENTS.md`; Claude Code: `CLAUDE.md`). Ship both as
the same three lines and point at
the protocol — do not duplicate content (one source of truth, P6):

```markdown
# AGENTS.md
Read `docs/ai-debate/PROTOCOL.md` before any work; debate before code (P0).
Evidence standard: claim -> evidence -> confidence -> falsifier (P2).
Secrets travel stdin/env only; never echo tokens (P9).
```

(Copy `3-AI-COLLAB-PROTOCOL.md` to `docs/ai-debate/PROTOCOL.md` when
committing, so the reference resolves.)
