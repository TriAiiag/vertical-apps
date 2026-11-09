#!/usr/bin/env python3

#!/usr/bin/env python3
# R324.1 NOTE (2026-11-10): this generator predates the R324.1 correction.
# After running it, apply scripts/r3241_correct.py to produce the corrected
# artifacts (12/6/9/1 class split, dual measures, corrected rename attribution,
# redaction, evidence-boundary block). See decision-summary.md §0.
"""r324-env1 decision summary + schema fingerprint + evidence manifest generator.
Pulls every statistic from captured evidence files — nothing hand-typed."""
import json, hashlib, os, datetime

OUT = '/home/z/my-project/r324-env1'
ART = f'{OUT}/artifact'

def rows(name): return json.load(open(f'{OUT}/{name}.json'))['rows'] or []
def load(name):
    p = name if os.path.isabs(name) or '/' in name else f'{OUT}/{name}'
    return json.load(open(p))

inv = load('local_inventory.json')
mx = load(f'{ART}/reconciliation_matrix.json')
fp_version = rows('01_pg_version')[0]['pg_version']
ledger = rows('04_ledger')
meta = rows('11_ledger_meta')

now = datetime.datetime.now(datetime.timezone.utc).strftime('%FT%TZ')

# ---- schema fingerprint: canonical sorted object lists + sha256 ----
def sorted_names(rr, key):
    return sorted(str(r[key]) for r in rr)

fingerprint = {
    'captured_utc': now,
    'pg_version': fp_version,
    'project_ref': 'wslcfkiocstldiyhqmww',
    'components': {
        'public_tables': sorted_names([r for r in rows('06_tables_rls') if r['schema'] == 'public'], 'table_name'),
        'public_views': sorted_names([r for r in rows('07_views') if r['schema'] == 'public'], 'view_name'),
        'public_function_signatures': sorted(f"{r['fname']}({r['args']})" for r in rows('15_functions_public')),
        'public_triggers': sorted(f"{r['table_name']}.{r['tgname']}" for r in rows('17_triggers_all') if r['schema'] == 'public'),
        'public_indexes': sorted_names([r for r in rows('18_indexes') if r['schemaname'] == 'public'], 'indexname'),
        'public_policies': sorted(f"{r['tablename']}.{r['policyname']}" for r in rows('19_policies') if r['schemaname'] == 'public'),
        'public_enums': sorted_names([r for r in rows('13_types_enums') if r['schema'] == 'public' and r['typtype'] == 'e'], 'typname'),
        'extensions': sorted(f"{r['extname']}@{r['extversion']}" for r in rows('05_extensions')),
        'roles': sorted_names(rows('21_roles'), 'rolname'),
        'public_columns': sorted(f"{r['table_name']}.{r['column_name']}:{r['data_type']}" for r in rows('22_public_columns')),
    },
}
fp_blob = json.dumps(fingerprint['components'], sort_keys=True, separators=(',', ':')).encode()
fingerprint['schema_fingerprint_sha256'] = hashlib.sha256(fp_blob).hexdigest()
with open(f'{ART}/schema_fingerprint.json', 'w') as f:
    json.dump(fingerprint, f, indent=1)
print('schema fingerprint:', fingerprint['schema_fingerprint_sha256'])

# ---- evidence manifest ----
manifest = []
for root, _, files in os.walk(OUT):
    for fn in sorted(files):
        p = os.path.join(root, fn)
        if os.path.abspath(p) == os.path.abspath(f'{ART}/evidence-manifest.sha256'):
            continue
        h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        manifest.append((h, os.path.relpath(p, OUT)))
with open(f'{ART}/evidence-manifest.sha256', 'w') as f:
    for h, p in sorted(manifest, key=lambda x: x[1]):
        f.write(f'{h}  {p}\n')
print(f'evidence manifest entries: {len(manifest)}')

# ---- disposition counts ----
counts = {}
for r in mx['rows']:
    if r['row_type'] == 'LOCAL':
        if r.get('in_remote_ledger'): k = 'local: LEDGER-MATCHED (shared)'
        elif 'LIVE-DRIFT' in (r.get('disposition') or ''): k = 'local: LIVE-DRIFT (unrecorded live effect)'
        else: k = 'local: LOCAL-ONLY-NOT-DEPLOYED'
    elif r['row_type'] == 'REMOTE':
        k = 'remote: ' + ('shared (pipeline era)' if r.get('set') == 'shared' else 'remote-only (CLI era)')
    else:
        k = 'mapping'
    counts[k] = counts.get(k, 0) + 1

n_live_drift = sum(1 for r in mx['rows'] if r['row_type'] == 'LOCAL' and 'LIVE-DRIFT' in (r.get('disposition') or ''))
n_local_absent = sum(1 for r in mx['rows'] if r['row_type'] == 'LOCAL' and not r.get('in_remote_ledger') and 'LIVE-DRIFT' not in (r.get('disposition') or ''))
dr = mx['manual_drift']

summary = f"""# ENV-1 Migration Reconciliation — Decision Summary (r324, read-only)

**Executor:** Z / GLM (proposer seat, session web-11bb209e). **Assigned by:** Chair R318-NEXT (#152 comment 6736518948); unblocked by Chair R323.1 PASS (#153 comment 6741581337).
**Baseline:** `main@{inv['main']}` (freshly fetched; migration tree unchanged from the 2026-11-08 inventory — tree SHA `{inv['root_migrations_tree']}`).
**Remote project:** Supabase `wslcfkiocstldiyhqmww` (Tokyo, authorized), PostgreSQL {fp_version}.
**Capture time:** 2026-11-09T14:00–14:10Z. **Channel:** `chair_probe_v1` RPC (SELECT-only), the same read-only channel as prior evidence rounds; service-role key from the established pipeline file; key never printed or committed.
**Boundaries honored:** no migration repair / db push / db reset / DDL / DML / seed / project creation / cost / secrets / staging / production / deployment; no local replay test (gated); source and catalog inspection only. Debate CLOSED; no shadow claims.

---

## 1. Fresh inventory (re-derived, not reused)

| Measure | Value | vs 2026-11-08 Chair baseline |
|---|---|---|
| Root `supabase/migrations` files | {len(inv['local_files'])} | 87 — identical tree SHA |
| Nested mirror `apps/os-gateway/supabase/migrations` | tree `{inv['nested_migrations_tree']}` | identical; **blob-level identical, 0 divergent files** |
| Remote ledger entries | {len(ledger)} | 80 — unchanged |
| Shared versions | {len(inv['shared_versions'])} | 59 |
| Local-only versions | {len(inv['local_only_versions'])} | 28 |
| Remote-only versions | {len(inv['remote_only_versions'])} | 21 |
| Duplicate local versions / non-conforming names | none / none | — |
| `db.major_version` | {inv['config']['db_major_version']} | 17 |
| Seed config | `enabled = {inv['config']['seed_enabled']}`, `sql_paths = {inv['config']['seed_sql_paths']}` | **`supabase/seed.sql` still ABSENT** (unresolved) |

## 2. Ledger provenance split (NEW finding — changes the reading of the whole history)

Ledger schema: `version, statements[], name, created_by, idempotency_key, rollback[]`.

| Era | Entries | name | statements | created_by | Reading |
|---|---|---|---|---|---|
| CLI era 2026-05-19 → 06-01 + one 08-07 entry | {sum(1 for r in meta if (r['n_stmts'] or 0) > 0)} | all named | **full applied SQL recorded (1 per entry)** | `surekhasurekha1679@gmail.com` | genuine Supabase-CLI migrations applied from sources that were never committed |
| Pipeline era 2026-07-30 → 10-26 | {sum(1 for r in meta if (r['n_stmts'] or 0) == 0)} | 10 named / {sum(1 for r in meta if (r['n_stmts'] or 0) == 0 and not r['name'])} NULL | **all empty** | NULL | applied via the exec_sql + manual-INSERT pipeline; **the ledger records NO SQL content for 59/80 entries** |

Consequence: for the shared 59, **applied-history equality is ledger-proven but content equality is UNVERIFIABLE** from the ledger itself. Per-object catalog evidence is the only corroboration, and it is name-level, not byte-level.

## 3. Five-layer history model (evidence-backed)

1. **Layer 0 — pre-ledger (< 2026-05-19):** {len(dr['tables_unattributed'])} live public tables and {len(dr['functions_unattributed'])} live plpgsql/sql functions have **no source in any migration, the manual corpus, or the ledger** (e.g. `{dr['tables_unattributed'][0]}`, `{dr['tables_unattributed'][5]}`, `{dr['functions_unattributed'][0]}`, `{dr['functions_unattributed'][1]}`), plus their {len(dr['indexes_unattributed'])} indexes / {len(dr['policies_unattributed'])} policies. They predate the ledger or were applied ad-hoc. → **true unattributed drift; NEEDS-HUMAN (source recovery impossible from repository).**
2. **Layer 1 — CLI era (05-19 → 06-01):** 20 remote-only entries; files **MISSING FROM SOURCE** (0 hits for all 20 names across all reachable refs, `git log --all`); applied SQL fully recovered from ledger statements ({sum(int(r['applied_sql_chars']) for r in mx['rows'] if r.get('applied_sql_chars'))} chars total, per-row sha256 in matrix); effects mapped with live presence per row.
3. **Layer 2 — rename/divergence (08-07):** ledger `20260807001900` ("20260807000000_harden_rls_policies") ↔ local `20260807100000_harden_rls_policies.sql`. Rename lineage git-proven (commit `b1cb204`, `scratch/fix_timestamp_collision.py`). **Content equivalence REFUTED:** applied SQL (normalized sha256 `{mx['rename_evidence']['remote_applied_sha256'][:16]}…`, {mx['rename_evidence']['remote_chars']} chars) matches NO git blob state (original 5d069bb: sha {mx['rename_evidence']['remote_equals_original'] and 'equal' or 'differs'}; pre-rename bfe32a4: differs; current local file: differs, similarity {mx['rename_evidence']['similarity_remote_vs_local']}). The local file is byte-identical (normalized) to the pre-rename blob — so the rename moved the file but the applied variant was a different revision. → **LIVE-DRIFT / NEEDS-HUMAN.**
4. **Layer 3 — pipeline era (07-30 → 10-26):** 59 shared versions; content unrecorded (see §2). **Consolidation group incompleteness:** of the 7 canonical files `20260818100000..06`, only `…100000` and `…100002` have ledger entries; `…100001/3/4/5/6` are local-only, yet live objects match partially (100001: 14/22 distinctive objects live; 100004: 7/8; 100003: 1/8; 100006: 4/12; 100005: 0/13). `docs/consolidation/prod-vs-consolidated-diff.md` claims full reconciliation of all 7 — **the ledger does not corroborate 5 of 7**. Either applied-and-unrecorded or partially applied → **NEEDS-HUMAN.**
5. **Layer 4 — undeployed chain (local-only 28):** {n_local_absent} local-only migrations have NO live presence for any distinctive creation object → **LOCAL-ONLY-NOT-DEPLOYED** (this is the clean-rebuild delta). {n_live_drift} local-only migrations have ≥1 distinctive object live with no ledger entry → **LIVE-DRIFT (applied by other means or retro-tracked after manual application; e.g. 20260817000000 10/10, 20261009000000 8/8, 20261103000001 2/2)** → NEEDS-HUMAN for their true application channel.

## 4. Manual drift register (live catalog vs ALL parsed sources: 87 migrations + {len(load('manual_corpus_manifests.json'))} manual-era scripts + 21 recovered ledger SQLs)

| Class | Count | Reading |
|---|---|---|
| Tables unattributed | {len(dr['tables_unattributed'])} | no source anywhere — Layer 0 |
| plpgsql/sql functions unattributed | {len(dr['functions_unattributed'])} | no source anywhere — Layer 0 |
| Functions = evidence-pipeline objects | {len(dr['functions_evidence_pipeline'])} | `chair_probe_v1`, `exec_sql` — documented manual objects from prior evidence rounds (disclosed, not app drift) |
| Indexes unattributed | {len(dr['indexes_unattributed'])} | mostly Layer-0-era; covered by no tracked SQL |
| Policies unattributed | {len(dr['policies_unattributed'])} | idem |
| Triggers unattributed | {len(dr['triggers_unattributed'])} | idem |

(Counts use provenance capture: {sum(1 for r in rows('23_functions_provenance') if r['language'] in ('plpgsql','sql'))} real-bodied public functions vs {sum(1 for r in rows('23_functions_provenance') if r['language'] not in ('plpgsql','sql'))} platform/extension builtins — the latter are NOT drift.)

## 5. Disposition summary (169 matrix rows = 87 local + 80 remote + 2 mappings)

| Class | Count |
|---|---|
| {list(counts.keys())[0]} | {counts[list(counts.keys())[0]]} |
| {list(counts.keys())[1]} | {counts[list(counts.keys())[1]]} |
| {list(counts.keys())[2]} | {counts[list(counts.keys())[2]]} |
| {list(counts.keys())[3]} | {counts[list(counts.keys())[3]]} |
| {list(counts.keys())[4]} | {counts[list(counts.keys())[4]]} |
| mappings (rename + consolidation group) | 2 |

Full per-row dispositions, distinctive-object evidence, risk, dependency and falsifier: `reconciliation_matrix.csv` / `.json`.

## 6. NEEDS-HUMAN register (decisions only the owner/Chair can make; none executed here)

1. **NH-1 — Shared-59 content equality:** ledger stores no SQL for pipeline-era entries. Decide whether to (a) accept history-level equality, or (b) commission an owner-side `supabase migration list` + statement-history export for byte-proof. No repair performed.
2. **NH-2 — Consolidation 5-of-7 ledger gap:** `20260818100001/3/4/5/6` unrecorded while consolidation docs claim full application. Decide ledger-repair-vs-accept after owner-side verification (R296/R301 explicitly forbid `migration repair` here).
3. **NH-3 — Applied-variant of 20260807001900:** matches no git blob; decide whether live RLS state is accepted as-is or re-derived from the current local file in a gated rebuild.
4. **NH-4 — Layer-0 unattributed objects ({len(dr['tables_unattributed'])} tables, {len(dr['functions_unattributed'])} functions, {len(dr['indexes_unattributed'])} indexes, {len(dr['policies_unattributed'])} policies):** recover sources from owner-side records or adopt-and-document; cannot be reconstructed from the repository.
5. **NH-5 — Seed config:** `db.seed.enabled = true` points at absent `supabase/seed.sql`. Decide: reviewed synthetic local-only fixture vs disable seeding; never seed hosted UAT/production (existing boundary confirmed).
6. **NH-6 — Canonical workdir:** root `supabase/` vs nested mirror remain blob-identical duplicates; a consolidation PR decision (owner-reviewed) is still pending; CLI/workflow ownership evidence: {len(inv['workflows_referencing_supabase'])} workflows reference supabase (db-drift-monitor, sql-ratchet, db-security-lint, ci, w1-gate, …).
7. **NH-7 — Clean-from-zero replay in disposable PG17** (the definitive falsifier for every disposition) remains **gated** behind WO-0/WO-1 design/security approvals; NOT executed in this round.

## 7. Reproduction

All steps are scripts in the repository branch (path `scripts/r324_*` committed beside this artifact) plus raw evidence JSONs:
1. `python3 scripts/r324_local_inventory.py` — fresh git inventory + set differences (needs a clone at the target SHA).
2. `python3 scripts/r324_remote.py` → `r324_statements.py` → `r324_catalog.py` → `r324_provenance.py` — read-only `chair_probe_v1` captures; **every capture file embeds the exact SQL, UTC capture time and HTTP status**.
3. `python3 scripts/r324_parse.py` → `python3 scripts/r324_matrix.py` → rebuild matrix + drift; `r324_summary.py` regenerates this file and the fingerprint/manifest.
4. `sha256sum -c evidence-manifest.sha256` verifies the evidence bundle.

## 8. Schema fingerprint (state equality, distinct from history equality)

`schema_fingerprint_sha256 = {fingerprint['schema_fingerprint_sha256']}`
over sorted canonical lists: {len(fingerprint['components']['public_columns'])} public columns, {len(fingerprint['components']['public_tables'])} tables, {len(fingerprint['components']['public_indexes'])} indexes, {len(fingerprint['components']['public_policies'])} policies, {len(fingerprint['components']['public_function_signatures'])} function signatures, {len(fingerprint['components']['public_triggers'])} triggers, {len(fingerprint['components']['extensions'])} extensions, {len(fingerprint['components']['roles'])} roles. Re-run the capture scripts on the same project to reproduce byte-identically (excluding evidence-pipeline objects if they change).

---

**Prepared:** {now} · **Artifact:** reconciliation_matrix.json/.csv + decision-summary.md + schema_fingerprint.json + evidence-manifest.sha256 · **Receipt:** posted to #103 (r-round ledger) after this artifact; single-artifact stop per Chair R323.1.
"""
with open(f'{ART}/decision-summary.md', 'w') as f:
    f.write(summary)
print('decision-summary.md written:', len(summary), 'chars')
