# ENV-1 Migration Reconciliation — forensic evidence package (r324.2)

**Classification (Chair R324 §7):** forensic evidence package with helper scripts and recovered SQL — NOT a docs-only commit. Baseline `main@fe9940a9f2879616a43c815865ca3e138a4d9f21`; the derived artifacts are produced by `scripts/r3241_correct.py`, which applies the r324.1 (Chair R324, #152/6743540641) and r324.2 (Chair R324.1 re-review, #152/6746510190) corrections in ONE deterministic pass over the r324 base artifacts @ `b4a3e9f`. Read-only: nothing in this directory performs or authorizes a live query, migration repair, replay, staging or deployment.

## Contents

- `decision-summary.md` — corrected decision summary (r324.2), incl. the NEEDS-HUMAN register
- `reconciliation_matrix.json` / `reconciliation_matrix.csv` — 169-row ledger ↔ source ↔ live reconciliation matrix
- `schema_fingerprint.json` — committed live-catalog fingerprint capture (captured output; capture itself proposer-held)
- `rename-blobsearch-r3241.json` — exhaustive reachable-blob search behind the rename attribution (3,231 blobs / 43 refs, method embedded)
- `annex-scan-r3241.json` — content search of the 21 recovered ledger SQLs over all reachable blobs
- `recovered-applied-sql/` — 21 forensic copies of ledger-recorded SQL + safety README (never executable; see its README)
- `evidence-manifest.sha256` — sha256 manifest over the committed files in this directory and the r324/r324.1 scripts

## Source identity fields (Chair R324.2-A)

- `git_blob_oid` — 40-hex Git OBJECT ID (SHA-1 object-hash algorithm, `git ls-tree`) of the local file content at baseline; NOT a SHA-256 digest.
- `content_sha256` — true 64-hex SHA-256 digest of the raw blob content (`git cat-file blob <git_blob_oid>`).
- `applied_sql_sha256` — the digest RECORDED IN THE REMOTE ledger for CLI-era entries (proposer-held capture); kept distinct from local-file identity. The after-normalization digest used for content comparisons is a separate quantity (`rename-blobsearch-r3241.json` `after_norm_sha256`).

## Reproducibility — two distinct levels

1. **Generator determinism (this branch).** Rerunning the generator on a clean clone reproduces the committed derived artifacts byte-identically (timestamps are pinned constants):

```bash
# after cloning and checking out docs/env1-migration-reconciliation-r324:
python3 scripts/r3241_correct.py --repo . --full-clone .
git status --porcelain docs/env1-migration-reconciliation scripts   # -> empty: byte-identical to the committed artifacts
```

Equivalent environment-variable form: `R324_REPO=. R324_FULL_CLONE=. python3 scripts/r3241_correct.py`. `--full-clone` may point at any clone containing the branch's full history — a branch clone always does, so `--full-clone .` is normally correct. Verified before commit: two consecutive runs produced byte-identical artifacts.

2. **Evidential reproducibility: NOT available from this branch.** The live-catalog/ledger inputs behind the classifications (raw catalog rows, statement batches, ledger metadata, function provenance, manual-corpus manifests) are PROPOSER-HELD and not committed, and the `chair_probe_v1` read-only enforcement contract is UNVERIFIED. The generator re-derives the committed artifacts from committed inputs; it does NOT re-observe the live database. Nothing here authorizes a live query, migration repair, clean replay, staging creation or deployment.

## Determinism statement

The generator reads the ORIGINAL r324 artifacts from git (`b4a3e9f`) and applies r324.1 + r324.2 in one pass — it is idempotent by construction, and rerunning it can never drift from the committed state (verified with a two-run byte-identity check before commit).

## Safety

`recovered-applied-sql/README.md` governs the recovered SQL annex: forensic-only, never executable, never copied into `supabase/migrations` without a separate authorized work order.
