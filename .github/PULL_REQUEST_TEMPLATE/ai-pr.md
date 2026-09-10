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
