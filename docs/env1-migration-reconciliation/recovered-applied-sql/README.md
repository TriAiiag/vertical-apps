# recovered-applied-sql/ — forensic annex (NOT runnable migrations)

## What these files are

These 21 SQL files are **forensic recoveries** of the `statements[]` arrays
recorded in the remote Supabase migration ledger for the 21 entries that carry
applied SQL (the "CLI-era" metadata pattern; channel label inferred — see the
decision summary §2). They were recovered read-only via the `chair_probe_v1`
SELECT channel on 2026-11-09 and are committed here so the reconciliation
matrix is auditable from the repository.

Each file carries a three-line provenance header (`-- RECOVERED:`,
`-- created_by:`, `-- provenance:`). The header is NOT part of the applied SQL;
comparison scripts strip it before hashing.

## Safety rules (Chair R324 §7)

1. These are **historical evidence, not canonical migrations**. They are NOT
   approved for execution or replay, in any environment.
2. They must **never be copied into `supabase/migrations/`** (or the nested
   mirror) without a separate, reviewed and explicitly authorized work order.
   They are kept outside the active migration directory on purpose.
3. They must not be edited to "fix" anything — any change would destroy their
   evidentiary value. Corrections live in the reconciliation artifacts, not
   here.
4. The ledger `created_by` identity is redacted in these headers
   (r324.1, Chair §5).

## Content-level source search (r324.1)

`annex-scan-r3241.json` records a content search of every blob reachable from
every ref (3,231 blobs, 43 refs) against each file minus its header:

- **20 of 21 entries: zero content matches** — the applied SQL exists nowhere
  in reachable git history (r324's "missing from source" is content-verified,
  not only path-level).
- **`20260807001900_20260807000000_harden_rls_policies.sql`** is the one
  exception: it equals, after the stated normalization, the introduction-state
  blob of `supabase/migrations/20260807000000_harden_rls_policies.sql` at
  commit `d1e6a6c845` (2026-08-07T00:18:40Z) and its nested-mirror copy —
  see `rename-blobsearch-r3241.json` and decision-summary §4.
