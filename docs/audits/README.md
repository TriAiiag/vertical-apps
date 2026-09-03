# Independent Adversarial Audit — JayeoneOS / vertical-apps

Auditor: independent adversarial reviewer (account = auditor role). Implementer: "the other AI"
(all phase bundles, phase branches, PR #25/#26/#27 authorship). The repo owner relays tokens and
decisions between the two roles.

This directory is the durable, in-repo record of the audit rounds. Reports are evidence-first:
every verdict cites git objects (SHAs), file:line, or reproduced command output. Where a claim
could not be reproduced, it is marked as such — the audit holds itself to the same standard it
applies to the implementer.

## Round index

| Round | Date | Report | Scope |
|---|---|---|---|
| 3 | 2026-09-02 | [`ROUND-3-ADVERSARIAL-REVIEW.md`](ROUND-3-ADVERSARIAL-REVIEW.md) | All open PRs (#25/#26/#27) + latest commits; three-layer hats; merge-order strategy |
| 4 | 2026-09-03 | [`ROUND-4-PATCH-VERIFICATION.md`](ROUND-4-PATCH-VERIFICATION.md) | Line-level verification of implementer's 6-commit pre-merge patch branch; reproduction of their verification claims; new findings R4-1..R4-7; auditor's own CI-truth code for implementer review |
| — | 2026-09-03 | [`EVIDENCE-TRANSCRIPTS.md`](EVIDENCE-TRANSCRIPTS.md) | Raw command transcripts backing both rounds |

## Standing protocol

1. **Findings carry IDs** (M-x, DEP-x, F-x, HYG-x, R4-x, …). Cite IDs, not prose.
2. **No "fixed" claims without reproduced command output.** The auditor reproduces every
   implementer verification claim independently.
3. **The auditor ships code too** — and it is reviewable by the implementer under the same
   standard (see the `fix/ci-truth-and-guards` PR).
4. **Phantom-delivery checks**: `git log --all --full-history -- <file>` before believing any
   "already delivered" claim; npm registry checks before believing any dependency claim.
5. Raw chat logs between owner and either AI are **never** committed (they contain credentials).
   Only sanitized reports land here.

## Environment note (honesty record)

The round-3 report file was lost in an auditor-environment reset and is reconstructed here from
the session record; every checkable claim was re-verified against git objects during round 4
(where re-verification was possible it is marked ✓R4 in the round-3 text). Round-4 evidence is
entirely fresh.
