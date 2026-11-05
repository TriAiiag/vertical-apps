# pending-posts-r181 — paste-ready delivery channel

The sandbox PAT (post-2026-11-03 rotation) has Contents:write but **not** Issues:write or Pull-requests:write (scope-probed this round: ref create/delete 201/204; comment POST 403; PR POST 403). Until the scopes change, chair receipts/comments ship here for the owner to paste.

| File | Paste where | What it is |
|---|---|---|
| `pr146-adjudication-comment.md` | PR #146 comment | r180 adjudication summary (full report lives one directory up) |
| `pr142-cron-gate-review.md` | PR #142 review comment | PAY-N2/N3: activate-payout-upi needs a KYC re-check + conditional update; belongs in #142's money-truth scope |
| `i103-receipt.md` | Issue #103 comment | r180/r181 dispatch→receipt ledger entry |
| `pr-body-farmer-routes.md` | PR body for branch `fix/r181-farmer-route-mapping-and-payout-gates` | Application patch PR description |
| `pr-body-workflow-hardening.md` | PR body for branch `docs/r181-review-workflow-hardening` | Governance/docs PR description |

If Issues:write is re-granted, the chair re-posts these verbatim and deletes nothing (append-only rule).

**Caveats of this channel (r181 shadow-A SA-8):** pasted comments are authored by the owner's account, not the chair's token — attribution is by stated signature only; timestamps reflect paste time, not write time; and the files are mutable on the branch until pasted. The git history of this directory is the integrity backstop.
