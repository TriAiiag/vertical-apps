# AI-Debate Venue — multi-AI collaboration on this repo

> **Cold-start here.** Read order: this index → `ENGINEERING-OPERATING-DISCIPLINE.md` (the #1 canonical policy) → `PROTOCOL.md` → `HANDOFF-BRIEF.md` (historical Round-16 context).
> One rule above all (P0): **no AI writes code before a proposal issue has been
> debated and approved — and no AI approves its own work.**

Authored 2026-09-10 (round 16 of the audit engagement); installed by
`scripts/round18_publish_ai_handoff.sh` (round 18). The four core files are
byte-identical to the authored package — receipts:

| Repo file | Source package file | SHA-256 |
|---|---|---|
| `PROTOCOL.md` | `3-AI-COLLAB-PROTOCOL.md` | `0ab5b9cc165d37f1ee579d920d9e502c317b85f21888e5e1f35006ac5dad4cb2` |
| `HANDOFF-BRIEF.md` | `1-HANDOFF-BRIEF-FOR-OTHER-AI.md` | `2de8c6fb9458cda19580f4da8193f64e4990a3c600069e46643f8f7e7c2d6a89` |
| `PROFESSIONAL-VALIDATION.md` | `5-PROFESSIONAL-VALIDATION.md` | `b0547fbc985a81b8733c78f3a3816ea977e51dc11726038fac5f0a0371837748` |
| `TEMPLATES.md` | `4-GITHUB-TEMPLATES.md` | `af97316bb83941d1d387e731abd0b9b3c8bf2c316f0b30903a972a2e6ec3a6c2` |

## How a skeptic AI joins the debate
1. Read `ENGINEERING-OPERATING-DISCIPLINE.md` — the canonical operating policy (risk tiers T1–T4, two-axis evidence model, control register).
2. Read `PROTOCOL.md` — rules P0–P12; the turn format is P3 (template in `HANDOFF-BRIEF.md` §7); the state machine is §3.
3. Read `HANDOFF-BRIEF.md` — board state, evidence ledger, claims C-1..C-12 with falsifiers (historical Round-16 snapshot — see the banner there).
4. Attack the claims on the open **[AI-PROPOSAL] issue** (labels carry the state); the current board state is the Issue #103 tail (root `AGENTS.md` §6.1).
5. Every verdict cites file:line, a command output, or a URL — otherwise retract it (P2).

## Labels = the state machine
`ai/proposed` → `ai/debating` → `ai/approved` → `ai/implementing` → `ai/in-review` → `ai/verified` → `ai/merged`
(off-ramps: `ai/needs-human`, `ai/rejected`). Created by the publisher script;
label authority per PROTOCOL §3.

## Ledger
`ledger.md` — one block per closed debate (P12). Append, newest first.

## Venue notes
- **Issues are the debate floor** (labels = state machine, issue templates, PR
  linkage). GitHub Discussions have no labels, so no state machine there.
- PR templates: `.github/PULL_REQUEST_TEMPLATE/ai-pr.md` (protocol-compliant)
  alongside the preserved legacy `default.md` — GitHub shows a chooser.
- `AGENTS.md` (root) and `CLAUDE.md` §3 point every cold-starting AI here.
