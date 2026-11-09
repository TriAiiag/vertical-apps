# ENV-1 Migration Reconciliation — Decision Summary (r324.2 corrected)

**Classification (Chair R324 §7):** forensic evidence package with helper scripts and recovered SQL — not a docs-only commit. No application source or canonical migration file is changed by the r324, r324.1 or r324.2 commits.
**Executor:** Z / GLM (proposer seat, session web-11bb209e). **Assignment chain:** Chair R318-NEXT (#152/6736518948) → r324 artifact → Chair R324 review REVISE (#152/6743540641) → r324.1 correction (receipt #103/6746352380) → Chair R324.1 re-review REVISE / NOT PASS (#152/6746510190) → this bounded r324.2 correction (A/B/C). Single correction, then stop for Chair re-verification.
**Baseline:** `main@fe9940a9f2879616a43c815865ca3e138a4d9f21` (unchanged by r324/r324.1/r324.2; branch-only commits). **Remote project:** Supabase `wslcfkiocstldiyhqmww`, PostgreSQL PostgreSQL 17.6 on aarch64-unknown-linux-gnu.
**Captures:** 2026-11-09T14:00–14:19Z via the read-only `chair_probe_v1` SELECT channel (see §7 — its enforcement contract is UNVERIFIED in the committed record). **r324.1/r324.2 ran NO new live query**; every correction below derives from committed evidence and local git history.
**Boundaries honored (unchanged hard stops):** no migration repair / db push / db reset / DDL / DML / seed / project creation / cost / secrets / staging / production / deployment; no local replay (gated); #152 remains open NOT PASS pending Chair re-verification.

---

## 0. Correction register — r324.1 (Chair R324) and r324.2 (Chair R324.1 re-review)

| Chair R324 item | Correction applied |
|---|---|
| §1 local-only arithmetic | 28 rows re-split: **12 negative parsed-object / 6 parser-indeterminate / 9 positive distinctive-name / 1 rename** (was 18 "not deployed" / 10 "live" with the six 0/0 rows and the rename row conflated in). No 0/0 row is called "not deployed". Per-effect fingerprint evidence attached to each of the six (§3 below). |
| §2 denominators | Both measures now defined and recorded per consolidation file (all-parsed vs distinctive); the receipt's `20261103000001` "2/2" is corrected to *signature-level presence, body equivalence UNKNOWN*. |
| §3 parser scope / Layer-0 | "No source anywhere" narrowed to *unmatched by name-based parsing in the enumerated source corpus*; 158 indexes / 97 policies / 15 triggers listed as separate unattributed catalogue counts; pre-ledger timing inference removed. |
| §4 rename claim | **Withdrawn and corrected:** the exhaustive blob search (3,231 blobs, 43 refs, method in `rename-blobsearch-r3241.json`) attributes the applied SQL to the file's introduction-state blob at `d1e6a6c845` — the r324 comparison had covered only three later states. "Byte-identical (normalized)" replaced by precise raw-byte vs after-normalization statements. |
| §5 provenance labels | Channel labels marked INFERRED (metadata-pattern-consistent); personal email redacted from all corrected material (matrix, CSV, this summary, annex headers). |
| §6 evidence boundary | Raw captures declared proposer-held and not committed; script prerequisites recorded; `chair_probe_v1` contract marked UNVERIFIED; manifest scope stated. |
| §7 classification / safety | This header + `recovered-applied-sql/README.md` (forensic-only, never executable, never copy into `supabase/migrations` without a separate authorized work order). |
| **R324.2-A** source identity | `git_blob_sha256_placeholder` (40-hex Git blob OBJECT IDs, SHA-1 object-hash algorithm) renamed `git_blob_oid`; algorithm stated in the matrix `source_identity` block; true 64-hex `content_sha256` added per LOCAL row; both added as CSV columns; `applied_sql_sha256` kept distinct (remote-ledger recorded digest, proposer-held capture). |
| **R324.2-B** rename classification | Class renamed `RENAME-CONTENT-MISMATCH` → `MATCHED-RENAMED-REVISION-DELTA`; explicit three-way disposition recorded as `rename_disposition` (JSON), in the CSV disposition text and in §4 below; ambiguous stale "REJECTED at content level" note replaced with scope-explicit wording (rejection = equivalence with the CURRENT local file ONLY; the historical rename hypothesis is NOT rejected). |
| **R324.2-C** portability / determinism | `scripts/r3241_correct.py` paths are now CLI args / env vars (`--repo`, `--full-clone`, `R324_REPO`, `R324_FULL_CLONE`); clean-clone deterministic invocation documented in `README.md`; verified: two consecutive runs produce byte-identical artifacts; no claim that live-derived evidence is regenerable from the branch. |

## 1. Fresh inventory (unchanged from r324; re-stated for completeness)

87 root `supabase/migrations` files; nested mirror blob-identical (0 divergent files); 80 remote ledger entries; 59 shared / 28 local-only / 21 remote-only; no duplicate versions; `supabase/seed.sql` still ABSENT while seed config remains enabled (NH-5).

## 2. Ledger provenance split (labels INFERRED — see caveat)

| Group (inferred from metadata pattern) | Entries | statements[] | created_by | Reading |
|---|---|---|---|---|
| "CLI-era" pattern: 2026-05-19 → 06-01 + 20260807001900 | 21 | full applied SQL recorded (1 per entry) | owner identity populated (redacted) | consistent with genuine Supabase-CLI applications from sources never committed — INFERRED, no CLI audit record captured |
| "pipeline-era" pattern: 2026-07-30 → 10-26 | 59 | all empty | NULL | consistent with the exec_sql + manual-INSERT pipeline — INFERRED; the ledger records NO SQL content for 59/80 entries |

Version-history presence is recorded; SQL-content equality for the shared 59 is NOT verifiable from the ledger statements (NH-1). For the 21 recovered entries, r324.1 content-searched every reachable git blob (`annex-scan-r3241.json`): **20 of 21 have zero content matches** in all 3,231 reachable blobs — MISSING FROM SOURCE is now content-verified, not just path-level; the one exception is `20260807001900` (§4 below).

## 3. Local-only 28 — corrected split with per-effect evidence

| Class | Count | Meaning |
|---|---|---|
| NEGATIVE-PARSED-OBJECT (0/N, N>0) | 12 | all distinctive creation objects absent from live catalog — name-based evidence for the parsed objects only, not proof of no effect |
| PARSER-INDETERMINATE (0/0) | 6 | no distinctive creation object parsed — disposition from per-effect evidence below |
| POSITIVE-NAME-PRESENCE (P/Q) | 9 | ≥1 distinctive object name present live with NO ledger entry — name-level; function-name presence ≠ body equivalence |
| MATCHED-RENAMED-REVISION-DELTA | 1 | see §4 — three-way disposition (historical applied revision matched / current successor = later revision / live-policy equivalence NEEDS-HUMAN) |

Per-effect evidence for the six parser-indeterminate rows (from the committed schema fingerprint — assertions verified by `scripts/r3241_correct.py`):

- **20260814000005_rebac_and_storage_rls:** `orders.farmer_id` ABSENT from live public columns; policy "Farmer reads orders" ABSENT from live policies → negative column+policy-level evidence for the public-schema effects; **storage-schema effects UNKNOWN** (fingerprint covers public only).
- **20260825000005_encrypt_bank_fields:** `farmers.bank_account_number_encrypted`, `bank_ifsc_encrypted`, `bank_fields_key_version` all ABSENT; plaintext `bank_account_number`/`bank_ifsc_code` still PRESENT → negative column-level evidence.
- **20260825000006_encrypt_voice_keys:** `symmetric_key_encrypted`, `symmetric_key_version` ABSENT; plaintext `symmetric_key` PRESENT → negative column-level evidence.
- **20261020000000_products_stock_flag_backfill:** DML-only UPDATE — data state invisible to a schema fingerprint → **UNKNOWN / NEEDS-HUMAN**.
- **20261103000000_wo_d_partially_refunded_state:** CHECK constraint `orders_payment_status_allowed` not represented in the fingerprint → **UNKNOWN / NEEDS-HUMAN** (the `payment_status` column itself is PRESENT but created by earlier migrations — not probative).
- **20261103000001_wo_d_cod_release_lane:** both function signatures PRESENT live (`find_releaseable_orders(p_limit integer)`, `release_escrow_for_order(p_order_id uuid, p_threshold bigint)`) → positive name/signature-level presence; **CREATE OR REPLACE body equivalence UNKNOWN**.

Positive-name rows include 20260817000000 10/10, 20261009000000 7/7 (full list in the matrix). Consolidation-group files carry both measures (§5).

## 4. Rename / divergence row — corrected attribution (r324.1)

`20260807000000_harden_rls_policies.sql` timeline (all facts git-verified; hashes after the stated normalization):

1. **2026-08-07T00:18:40Z** — `d1e6a6c845` ("fix(sprint-e): … RLS hardening …") introduces the file; root blob `0266059108` + nested-mirror copy `1e571f18d1…`.
2. **2026-08-07T00:19:00Z** — remote ledger entry `20260807001900` (created_by: owner identity populated) applies EXACTLY that revision — after-norm sha256 `d51d20b8e826e74c…`, 1642 chars — **20 seconds after the commit**.
3. **2026-08-18T12:55:06Z** — `5d069bb` revises the file (never applied under this version).
4. **2026-08-18T12:59:28Z** — `bfe32a492b` fixes quote syntax (never applied). The current local file is **raw-byte identical** to this blob (equal sha256 before and after normalization — r324's "byte-identical (normalized)" was imprecise; both hold).
5. **2026-08-18T13:04:05Z** — `b1cb20472a` renames to `20260807100000` (timestamp-collision fix).

**r324 claim withdrawn:** "the applied variant matches NO git blob state" — the r324 comparison covered only the current local file, `bfe32a4` and `5d069bb`, missing the oldest state. The exhaustive search (3,231 blobs, 43 refs) finds exactly two content matches after normalization: the introduction-state root blob and its nested-mirror copy. **Residual divergence (unchanged conclusion, now attributed):** live RLS is the Sprint-E revision; the current local file is two revisions later (similarity applied-vs-current 0.4809) → accept-live vs gated re-derive remains NEEDS-HUMAN (NH-3).

**Three-way disposition (r324.2, Chair R324.2-B; recorded verbatim as `rename_disposition` in the matrix JSON):**

- **Historical applied revision** — CONTENT MATCH after the documented normalization (CRLF→LF; per-line trailing whitespace stripped; blank lines dropped): the applied SQL of ledger `20260807001900` equals the introduction-state git blob `0266059108268248d418d4feb7fe0531f79b1475` at `d1e6a6c845ac74f88f2966ff9986cf93176e5123` (2026-08-07T00:18:40Z) and its nested-mirror copy. NOT rejected — CONFIRMED.
- **Current tracked successor `20260807100000`** — LATER REVISION, NOT content-equivalent to the applied revision (`5d069bb` + `bfe32a4` unapplied; raw-byte identical to the `bfe32a4` blob; similarity applied-vs-current 0.4809).
- **Migration effect / live-policy equivalence** — NOT ESTABLISHED; still needs separate verification (NEEDS-HUMAN, NH-3). Live RLS = Sprint-E introduction revision; accept-live vs gated re-derive is an owner/Chair decision. No equivalence claim is made or implied.

Scope clarification (Chair R324.2-B): the historical rename hypothesis is NOT rejected. The r324-era "REJECTED at content level" note on the mapping row applied only to equivalence with the current local file and is replaced accordingly in the matrix and CSV.

## 5. Consolidation group — both measures, reconciled

Of the 7 canonical files `20260818100000..06`, only `…100000` and `…100002` have ledger entries. Live-object evidence per file, both measures (definitions in the matrix `measure_definitions`):

| File | all parsed creation objects | distinctive objects | ledger |
|---|---|---|---|
| 20260818100000 | 7/7 | (shared row) | recorded |
| 20260818100001 | 14/22 | 9/17 | NOT recorded |
| 20260818100002 | 5/7 | (shared row) | recorded |
| 20260818100003 | 1/8 | 1/2 | NOT recorded |
| 20260818100004 | 7/8 | 4/5 | NOT recorded |
| 20260818100005 | 0/13 | 0/13 | NOT recorded |
| 20260818100006 | 4/12 | 3/11 | NOT recorded |

The r324 summary quoted the first measure and the matrix the second without defining either — reconciled here. Either way, 5 of 7 files have no ledger entry while `docs/consolidation/prod-vs-consolidated-diff.md` claims full reconciliation → applied-and-unrecorded or partially applied (NH-2). Name-level evidence only; function-name presence is not body equivalence.

## 6. Manual drift register (scope-narrowed)

| Class | Count | Reading |
|---|---|---|
| Tables unmatched by name-based parsing in the enumerated corpus | 22 | creation time NOT established by this evidence |
| plpgsql/sql functions unmatched (same method) | 14 | idem |
| Functions = evidence-pipeline objects | 2 | `chair_probe_v1`, `exec_sql` — disclosed manual objects from prior evidence rounds |
| Indexes (separate catalogue count) | 158 | parent-object relationships not established |
| Policies (separate catalogue count) | 97 | idem |
| Triggers (separate catalogue count) | 15 | idem |

Enumerated corpus: current root migration tree at `fe9940a`, the 64-file manual SQL corpus (`apps/os-gateway/scripts/sql`), and the 21 recovered ledger SQLs. The parser is regex-based with documented limits (see matrix `manual_drift.scope_note`); claims are scoped to what it can support. 145 C-language + 4 internal catalogue entries are platform/extension builtins (not drift).

## 7. Evidence boundary and reproducibility (Chair R324 §6)

- **Raw captures are proposer-held and NOT committed** (ledger metadata, statement batches, catalog rows, function provenance, manual-corpus manifests). The committed evidence is limited to: the derived artifacts (this summary, matrix, fingerprint), the 21 recovered SQL annex files, and the scripts. **The outputs are not independently reproducible from this branch alone.**
- **Script prerequisites:** `scripts/r324_*.py` (r324 inventory/parsing round) use fixed `/home/z/my-project/...` paths and read a service-role key from an external local secrets file (never printed or committed) — not runnable from a clean clone without that environment. `scripts/r3241_correct.py` is PORTABLE (Chair R324.2-C): repository and full-clone paths are CLI arguments (`--repo`, `--full-clone`) or environment variables (`R324_REPO`, `R324_FULL_CLONE`); it reads committed artifacts and local git history only, no secrets. `r3241_blobsearch.py` / `r3241_annexscan.py` read committed data plus a local full clone (methods embedded in their JSON outputs). See `README.md` for the clean-clone deterministic invocation and the two-level reproducibility statement.
- **Generator determinism (verified):** rerunning `scripts/r3241_correct.py` on a clean branch clone reproduces the matrix, CSV, this summary, `README.md` and the manifest byte-identically (generation timestamps are pinned constants; two-run byte-identity check performed before commit). Generator determinism over committed inputs is distinct from evidential reproducibility — the live-derived inputs remain proposer-held, so the classifications are NOT independently re-derivable from the branch.
- **`chair_probe_v1(q text)` read-only enforcement contract: UNVERIFIED** — its definition, security mode, owner and ACL were not captured. The channel is the same one used by prior evidence rounds, but no committed artifact proves the RPC enforces SELECT-only.
- **Manifest scope:** `evidence-manifest.sha256` hashes committed branch files only.
- **No new live query was run for r324.1 or r324.2.** The exhaustive blob/annex searches ran against a local full clone (methods embedded in their JSON outputs).

## 8. Schema fingerprint (unchanged)

`schema_fingerprint_sha256 = 608ef6b2ab92efbd60e0bf5a118f77886abf077c7b4c1a1e19bf7146ae3dc7d1` over sorted canonical lists captured 2026-11-09T14:19:30Z: 962 public columns, 97 tables, 259 indexes, 157 policies, 220 function signatures, 8 triggers. State equality, distinct from history equality.

## 9. NEEDS-HUMAN register (decisions only the owner/Chair can make; none executed)

1. **NH-1** shared-59 content equality: accept history-level equality or commission an owner-side statement-history export.
2. **NH-2** consolidation 5-of-7 ledger gap: verify and decide ledger repair vs accept (repair forbidden to Z here).
3. **NH-3** applied variant of `20260807001900` — **now attributed** to the introduction-state blob (`d1e6a6c845`): decide whether the live Sprint-E RLS state is accepted as-is or re-derived from the current local file in a gated rebuild.
4. **NH-4** unattributed catalogue objects (22 tables, 14 functions, 158 indexes, 97 policies, 15 triggers — unmatched by name-based parsing in the enumerated corpus): owner-side source recovery or adopt-and-document.
5. **NH-5** seed policy: `db.seed.enabled = true` with absent `supabase/seed.sql` — reviewed synthetic local-only fixture vs disable.
6. **NH-6** canonical workdir: root vs nested mirror remain blob-identical duplicates; owner-reviewed consolidation PR pending.
7. **NH-7** clean-from-zero replay in disposable PG17 (definitive falsifier for every disposition) — gated behind WO-0/WO-1 approvals; NOT executed.

---

**Prepared (r324.2):** 2026-11-09T18:05:00Z · **Generator:** `scripts/r3241_correct.py` — one deterministic pass over the r324 base @ `b4a3e9f` applying r324.1 (generated 2026-11-09T16:57:19Z) + r324.2 · **Correction of:** r324.1 artifact @ `b1f0b6e` · **Stop:** single bounded r324.2 correction; #152 remains open, NOT PASS, pending Chair re-verification.
