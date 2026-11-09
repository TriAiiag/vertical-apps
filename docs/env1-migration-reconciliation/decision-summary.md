# ENV-1 Migration Reconciliation — Decision Summary (r324, read-only)

**Executor:** Z / GLM (proposer seat, session web-11bb209e). **Assigned by:** Chair R318-NEXT (#152 comment 6736518948); unblocked by Chair R323.1 PASS (#153 comment 6741581337).
**Baseline:** `main@fe9940a9f2879616a43c815865ca3e138a4d9f21` (freshly fetched; migration tree unchanged from the 2026-11-08 inventory — tree SHA `0b59795952508894a989d78359c8334c9e2ba8b5`).
**Remote project:** Supabase `wslcfkiocstldiyhqmww` (Tokyo, authorized), PostgreSQL PostgreSQL 17.6 on aarch64-unknown-linux-gnu, compiled by gcc (GCC) 15.2.0, 64-bit.
**Capture time:** 2026-11-09T14:00–14:10Z. **Channel:** `chair_probe_v1` RPC (SELECT-only), the same read-only channel as prior evidence rounds; service-role key from the established pipeline file; key never printed or committed.
**Boundaries honored:** no migration repair / db push / db reset / DDL / DML / seed / project creation / cost / secrets / staging / production / deployment; no local replay test (gated); source and catalog inspection only. Debate CLOSED; no shadow claims.

---

## 1. Fresh inventory (re-derived, not reused)

| Measure | Value | vs 2026-11-08 Chair baseline |
|---|---|---|
| Root `supabase/migrations` files | 87 | 87 — identical tree SHA |
| Nested mirror `apps/os-gateway/supabase/migrations` | tree `0b59795952508894a989d78359c8334c9e2ba8b5` | identical; **blob-level identical, 0 divergent files** |
| Remote ledger entries | 80 | 80 — unchanged |
| Shared versions | 59 | 59 |
| Local-only versions | 28 | 28 |
| Remote-only versions | 21 | 21 |
| Duplicate local versions / non-conforming names | none / none | — |
| `db.major_version` | 17 | 17 |
| Seed config | `enabled = true`, `sql_paths = ['./seed.sql']` | **`supabase/seed.sql` still ABSENT** (unresolved) |

## 2. Ledger provenance split (NEW finding — changes the reading of the whole history)

Ledger schema: `version, statements[], name, created_by, idempotency_key, rollback[]`.

| Era | Entries | name | statements | created_by | Reading |
|---|---|---|---|---|---|
| CLI era 2026-05-19 → 06-01 + one 08-07 entry | 21 | all named | **full applied SQL recorded (1 per entry)** | `surekhasurekha1679@gmail.com` | genuine Supabase-CLI migrations applied from sources that were never committed |
| Pipeline era 2026-07-30 → 10-26 | 59 | 10 named / 49 NULL | **all empty** | NULL | applied via the exec_sql + manual-INSERT pipeline; **the ledger records NO SQL content for 59/80 entries** |

Consequence: for the shared 59, **applied-history equality is ledger-proven but content equality is UNVERIFIABLE** from the ledger itself. Per-object catalog evidence is the only corroboration, and it is name-level, not byte-level.

## 3. Five-layer history model (evidence-backed)

1. **Layer 0 — pre-ledger (< 2026-05-19):** 22 live public tables and 14 live plpgsql/sql functions have **no source in any migration, the manual corpus, or the ledger** (e.g. `ai_security_policies`, `failed_pipeline_runs`, `anonymize_user_data`, `calculate_farmer_reputation`), plus their 158 indexes / 97 policies. They predate the ledger or were applied ad-hoc. → **true unattributed drift; NEEDS-HUMAN (source recovery impossible from repository).**
2. **Layer 1 — CLI era (05-19 → 06-01):** 20 remote-only entries; files **MISSING FROM SOURCE** (0 hits for all 20 names across all reachable refs, `git log --all`); applied SQL fully recovered from ledger statements (69270 chars total, per-row sha256 in matrix); effects mapped with live presence per row.
3. **Layer 2 — rename/divergence (08-07):** ledger `20260807001900` ("20260807000000_harden_rls_policies") ↔ local `20260807100000_harden_rls_policies.sql`. Rename lineage git-proven (commit `b1cb204`, `scratch/fix_timestamp_collision.py`). **Content equivalence REFUTED:** applied SQL (normalized sha256 `d51d20b8e826e74c…`, 1642 chars) matches NO git blob state (original 5d069bb: sha differs; pre-rename bfe32a4: differs; current local file: differs, similarity 0.4809). The local file is byte-identical (normalized) to the pre-rename blob — so the rename moved the file but the applied variant was a different revision. → **LIVE-DRIFT / NEEDS-HUMAN.**
4. **Layer 3 — pipeline era (07-30 → 10-26):** 59 shared versions; content unrecorded (see §2). **Consolidation group incompleteness:** of the 7 canonical files `20260818100000..06`, only `…100000` and `…100002` have ledger entries; `…100001/3/4/5/6` are local-only, yet live objects match partially (100001: 14/22 distinctive objects live; 100004: 7/8; 100003: 1/8; 100006: 4/12; 100005: 0/13). `docs/consolidation/prod-vs-consolidated-diff.md` claims full reconciliation of all 7 — **the ledger does not corroborate 5 of 7**. Either applied-and-unrecorded or partially applied → **NEEDS-HUMAN.**
5. **Layer 4 — undeployed chain (local-only 28):** 18 local-only migrations have NO live presence for any distinctive creation object → **LOCAL-ONLY-NOT-DEPLOYED** (this is the clean-rebuild delta). 10 local-only migrations have ≥1 distinctive object live with no ledger entry → **LIVE-DRIFT (applied by other means or retro-tracked after manual application; e.g. 20260817000000 10/10, 20261009000000 8/8, 20261103000001 2/2)** → NEEDS-HUMAN for their true application channel.

## 4. Manual drift register (live catalog vs ALL parsed sources: 87 migrations + 64 manual-era scripts + 21 recovered ledger SQLs)

| Class | Count | Reading |
|---|---|---|
| Tables unattributed | 22 | no source anywhere — Layer 0 |
| plpgsql/sql functions unattributed | 14 | no source anywhere — Layer 0 |
| Functions = evidence-pipeline objects | 2 | `chair_probe_v1`, `exec_sql` — documented manual objects from prior evidence rounds (disclosed, not app drift) |
| Indexes unattributed | 158 | mostly Layer-0-era; covered by no tracked SQL |
| Policies unattributed | 97 | idem |
| Triggers unattributed | 15 | idem |

(Counts use provenance capture: 71 real-bodied public functions vs 149 platform/extension builtins — the latter are NOT drift.)

## 5. Disposition summary (169 matrix rows = 87 local + 80 remote + 2 mappings)

| Class | Count |
|---|---|
| local: LEDGER-MATCHED (shared) | 59 |
| local: LOCAL-ONLY-NOT-DEPLOYED | 18 |
| local: LIVE-DRIFT (unrecorded live effect) | 10 |
| remote: remote-only (CLI era) | 21 |
| remote: shared (pipeline era) | 59 |
| mappings (rename + consolidation group) | 2 |

Full per-row dispositions, distinctive-object evidence, risk, dependency and falsifier: `reconciliation_matrix.csv` / `.json`.

## 6. NEEDS-HUMAN register (decisions only the owner/Chair can make; none executed here)

1. **NH-1 — Shared-59 content equality:** ledger stores no SQL for pipeline-era entries. Decide whether to (a) accept history-level equality, or (b) commission an owner-side `supabase migration list` + statement-history export for byte-proof. No repair performed.
2. **NH-2 — Consolidation 5-of-7 ledger gap:** `20260818100001/3/4/5/6` unrecorded while consolidation docs claim full application. Decide ledger-repair-vs-accept after owner-side verification (R296/R301 explicitly forbid `migration repair` here).
3. **NH-3 — Applied-variant of 20260807001900:** matches no git blob; decide whether live RLS state is accepted as-is or re-derived from the current local file in a gated rebuild.
4. **NH-4 — Layer-0 unattributed objects (22 tables, 14 functions, 158 indexes, 97 policies):** recover sources from owner-side records or adopt-and-document; cannot be reconstructed from the repository.
5. **NH-5 — Seed config:** `db.seed.enabled = true` points at absent `supabase/seed.sql`. Decide: reviewed synthetic local-only fixture vs disable seeding; never seed hosted UAT/production (existing boundary confirmed).
6. **NH-6 — Canonical workdir:** root `supabase/` vs nested mirror remain blob-identical duplicates; a consolidation PR decision (owner-reviewed) is still pending; CLI/workflow ownership evidence: 9 workflows reference supabase (db-drift-monitor, sql-ratchet, db-security-lint, ci, w1-gate, …).
7. **NH-7 — Clean-from-zero replay in disposable PG17** (the definitive falsifier for every disposition) remains **gated** behind WO-0/WO-1 design/security approvals; NOT executed in this round.

## 7. Reproduction

All steps are scripts in the repository branch (path `scripts/r324_*` committed beside this artifact) plus raw evidence JSONs:
1. `python3 scripts/r324_local_inventory.py` — fresh git inventory + set differences (needs a clone at the target SHA).
2. `python3 scripts/r324_remote.py` → `r324_statements.py` → `r324_catalog.py` → `r324_provenance.py` — read-only `chair_probe_v1` captures; **every capture file embeds the exact SQL, UTC capture time and HTTP status**.
3. `python3 scripts/r324_parse.py` → `python3 scripts/r324_matrix.py` → rebuild matrix + drift; `r324_summary.py` regenerates this file and the fingerprint/manifest.
4. `sha256sum -c evidence-manifest.sha256` verifies the evidence bundle.

## 8. Schema fingerprint (state equality, distinct from history equality)

`schema_fingerprint_sha256 = 608ef6b2ab92efbd60e0bf5a118f77886abf077c7b4c1a1e19bf7146ae3dc7d1`
over sorted canonical lists: 962 public columns, 97 tables, 259 indexes, 157 policies, 220 function signatures, 8 triggers, 11 extensions, 15 roles. Re-run the capture scripts on the same project to reproduce byte-identically (excluding evidence-pipeline objects if they change).

---

**Prepared:** 2026-11-09T14:19:30Z · **Artifact:** reconciliation_matrix.json/.csv + decision-summary.md + schema_fingerprint.json + evidence-manifest.sha256 · **Receipt:** posted to #103 (r-round ledger) after this artifact; single-artifact stop per Chair R323.1.
