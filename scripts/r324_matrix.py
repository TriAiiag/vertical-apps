#!/usr/bin/env python3

#!/usr/bin/env python3
# R324.1 NOTE (2026-11-10): this generator predates the R324.1 correction.
# The corrected artifact set is produced by running THIS pipeline on captures,
# then applying scripts/r3241_correct.py (idempotent post-processor reading the
# original r324 artifact from git b4a3e9f). Dispositions in the committed
# reconciliation_matrix reflect the r3241_correct.py output, not this script's.
"""r324-env1 reconciliation matrix builder — assembles the ENV-1 deliverable.

Inputs: r324-env1/* evidence captures + local_inventory + manifests + catalog evidence.
Outputs (artifact/): reconciliation_matrix.json, reconciliation_matrix.csv,
decision-summary.md, evidence-manifest.sha256, schema_fingerprint.json
"""
import json, csv, hashlib, os, re, subprocess, difflib

OUT = '/home/z/my-project/r324-env1'
ART = f'{OUT}/artifact'
os.makedirs(ART, exist_ok=True)
REPO = '/home/z/my-project/vertical-apps'

def rows(name): return json.load(open(f'{OUT}/{name}.json'))['rows'] or []
def load(name): return json.load(open(f'{OUT}/{name}'))

# ---------- shared SQL object parser (same regexes as r324_parse.py) ----------
RX = {
    'table': re.compile(r'CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'alter_table': re.compile(r'ALTER\s+TABLE\s+(?:ONLY\s+)?(?:IF\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'function': re.compile(r'CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?([a-zA-Z_][\w]*)\s*\(', re.I),
    'type': re.compile(r'CREATE\s+TYPE\s+(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'index': re.compile(r'CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'trigger': re.compile(r'CREATE\s+(?:OR\s+REPLACE\s+)?TRIGGER\s+([a-zA-Z_][\w]*)', re.I),
    'policy': re.compile(r'CREATE\s+POLICY\s+"?([a-zA-Z_][\w]*)"?', re.I),
    'view': re.compile(r'CREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?VIEW\s+(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'extension': re.compile(r'CREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z_][\w]*)', re.I),
    'drop_table': re.compile(r'DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][\w]*)', re.I),
    'drop_policy': re.compile(r'DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?"?([a-zA-Z_][\w]*)"?', re.I),
    'rls_enable': re.compile(r'ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?([a-zA-Z_][\w]*)\s+ENABLE\s+(?:ROW\s+LEVEL\s+SECURITY|RLS)', re.I),
    'sequence': re.compile(r'CREATE\s+SEQUENCE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][\w]*)', re.I),
}

def parse_objects(sql):
    m = {}
    for key, rx in RX.items():
        m[key] = sorted(set(x.lower() for x in rx.findall(sql)))
    return m

inv = load('local_inventory.json')
meta = {r['version']: r for r in rows('11_ledger_meta')}
allst = {r['version']: r for r in rows('04_ledger')}
stmts = {r['version']: r for r in load('all_statements.json')['rows']}
evl = load('catalog_evidence.json')['local']
evr = load('catalog_evidence.json')['remote']
lman = load('local_manifests.json')
rman = load('remote_manifests.json')
MAIN = inv['main']

# ---------- parse consolidation inventory.md mapping ----------
inv_md = subprocess.run(['git', '-C', REPO, 'show', 'FETCH_HEAD:docs/consolidation/inventory.md'],
                        capture_output=True, text=True).stdout
cons_map = {}
rowrx = re.compile(r'\|\s*\d+\s*\|\s*`([^`]+)`\s*\|.*?\|\s*`([0-9]{14}_[a-z0-9_]+\.sql)`\s*\|\s*(INCLUDE|SKIP|ARCHIVE|FIXED)', re.I)
for m in rowrx.finditer(inv_md):
    cons_map[m.group(1)] = {'target': m.group(2), 'action': m.group(3)}
print(f'consolidation inventory mappings parsed: {len(cons_map)}')

# ---------- shared-object suppression → distinctive objects ----------
def creation_objects(manifest):
    o = manifest['objects']
    out = {}
    for k in ['table', 'function', 'type', 'index', 'trigger', 'policy', 'view', 'sequence', 'extension']:
        if o.get(k): out[k] = o[k]
    return out

all_local_objs = {}   # kind -> set of names
for v, m in lman.items():
    for k, names in creation_objects(m).items():
        all_local_objs.setdefault(k, set()).update(names)
for v, m in rman.items():
    for k, names in creation_objects(m).items():
        all_local_objs.setdefault(k, set()).update(names)

def distinctive(manifest):
    d = {}
    for k, names in creation_objects(manifest).items():
        uniq = []
        for n in names:
            c_local = sum(1 for mm in lman.values() if n in mm['objects'].get(k, []))
            c_remote = sum(1 for mm in rman.values() if n in mm['objects'].get(k, []))
            if c_local + c_remote == 1:
                uniq.append(n)
        if uniq: d[k] = uniq
    return d

def ev_of(evidence, dist):
    """flatten presence flags for distinctive objects"""
    flags = []
    for k, names in dist.items():
        for n in names:
            flags.append((k, n, bool(evidence['objects'].get(k, {}).get(n, False))))
    p = sum(1 for _, _, x in flags if x)
    return flags, p, len(flags)

# ---------- manual drift: live objects not created by any parsed migration ----------
# ALSO parse the manual-era corpus (apps/os-gateway/scripts/sql/** incl. archived/)
# so drift remainder excludes objects whose source is the documented manual era.
manual_dir = 'apps/os-gateway/scripts/sql'
tree_out = subprocess.run(['git', '-C', REPO, 'ls-tree', '-r', '--name-only', 'FETCH_HEAD', '--', manual_dir],
                          capture_output=True, text=True).stdout
manual_files = [p for p in tree_out.splitlines() if p.endswith('.sql')]
manual_objs = {}
for kind in ['table', 'function', 'type', 'index', 'trigger', 'policy', 'view', 'sequence']:
    manual_objs[kind] = set()
manual_parsed = {}
for p in manual_files:
    raw = subprocess.run(['git', '-C', REPO, 'show', f'FETCH_HEAD:{p}'], capture_output=True).stdout
    sql = raw.decode('utf-8', errors='replace')
    om = parse_objects(sql)
    manual_parsed[p] = {'objects': om}
    for k in manual_objs:
        manual_objs[k].update(om.get(k, []))
with open(f'{OUT}/manual_corpus_manifests.json', 'w') as f:
    json.dump(manual_parsed, f, indent=1)
print(f'manual corpus parsed: {len(manual_files)} sql files')

live_tables = {(r['schema'], r['table_name']) for r in rows('06_tables_rls')}
live_views = {(r['schema'], r['view_name']) for r in rows('07_views')}
live_funcs = {r['fname'].lower() for r in rows('15_functions_public')}
live_trigs = {r['tgname'].lower() for r in rows('17_triggers_all')}
live_idx = {r['indexname'].lower() for r in rows('18_indexes') if r['schemaname'] == 'public'}
live_pol = {r['policyname'].lower() for r in rows('19_policies') if r['schemaname'] == 'public'}

known_tables = set(all_local_objs.get('table', set())) | set(all_local_objs.get('drop_table', set()))
known_trigs = set(all_local_objs.get('trigger', set()))
known_idx = set(all_local_objs.get('index', set()))
known_pol = set(all_local_objs.get('policy', set())) | set(all_local_objs.get('drop_policy', set()))
known_funcs = set(all_local_objs.get('function', set()))

def classify(live_set, known_migration, known_manual):
    covered = sorted(o for o in live_set if o in known_manual and o not in known_migration)
    unknown = sorted(o for o in live_set if o not in known_migration and o not in known_manual)
    return covered, unknown

cov_t, unk_t = classify({t for s, t in live_tables if s == 'public'}, known_tables, manual_objs['table'])
cov_i, unk_i = classify(live_idx, known_idx, manual_objs['index'])
cov_p, unk_p = classify(live_pol, known_pol, manual_objs['policy'])
cov_g, unk_g = classify(live_trigs, known_trigs, manual_objs['trigger'])

# functions: use provenance capture — only real-bodied (plpgsql/sql) functions are
# created objects; C/internal are platform/extension builtins, not drift.
fprov = rows('23_functions_provenance')
real_funcs = {r['fname'].lower() for r in fprov if r['language'] in ('plpgsql', 'sql')}
EVIDENCE_PIPELINE_OBJECTS = {'chair_probe_v1', 'chair_smoke_v1', 'exec_sql'}
cov_f = sorted(f for f in real_funcs if f in manual_objs['function'] and f not in known_funcs)
pipel_f = sorted(f for f in real_funcs if f in EVIDENCE_PIPELINE_OBJECTS)
unk_f = sorted(f for f in real_funcs if f not in known_funcs and f not in manual_objs['function']
               and f not in EVIDENCE_PIPELINE_OBJECTS)

drift = {
    'tables_covered_by_manual_era': cov_t,
    'tables_unattributed': unk_t,
    'indexes_covered_by_manual_era': cov_i,
    'indexes_unattributed': unk_i,
    'policies_covered_by_manual_era': cov_p,
    'policies_unattributed': unk_p,
    'triggers_covered_by_manual_era': cov_g,
    'triggers_unattributed': unk_g,
    'functions_covered_by_manual_era': cov_f,
    'functions_evidence_pipeline': pipel_f,
    'functions_unattributed': unk_f,
    'notes': ('functions list restricted to plpgsql/sql-bodied objects (145 C + 4 internal '
              'catalog entries are extension/platform builtins, not drift); evidence-pipeline '
              'objects are documented manual objects created by prior evidence rounds '
              '(r158/r322 receipts) — provenance disclosed, not app drift'),
}
print('manual-drift classification:',
      {k: len(v) for k, v in drift.items() if k.endswith('unattributed')},
      '| covered-by-manual-era:',
      {k: len(v) for k, v in drift.items() if 'covered' in k},
      '| evidence-pipeline:', len(pipel_f))

# ---------- special: rename candidate content comparison ----------
def norm(s):
    return '\n'.join(ln.rstrip() for ln in s.replace('\r\n', '\n').split('\n') if ln.strip())

rename = {}
remote_sql_1900 = stmts['20260807001900']['statements'][0]
local_1000 = subprocess.run(['git', '-C', REPO, 'show',
    'FETCH_HEAD:supabase/migrations/20260807100000_harden_rls_policies.sql'],
    capture_output=True, text=True).stdout
pre = subprocess.run(['git', '-C', REPO, 'show',
    'bfe32a492b4b975b5895b0add08afd662a0f0a44:supabase/migrations/20260807000000_harden_rls_policies.sql'],
    capture_output=True, text=True).stdout
orig = subprocess.run(['git', '-C', REPO, 'show',
    '5d069bb:supabase/migrations/20260807000000_harden_rls_policies.sql'],
    capture_output=True, text=True).stdout
rn, ln, pn, on = norm(remote_sql_1900), norm(local_1000), norm(pre), norm(orig)
rename = {
    'remote_version': '20260807001900', 'remote_ledger_name': allst['20260807001900']['name'],
    'remote_applied_sha256': hashlib.sha256(rn.encode()).hexdigest(), 'remote_chars': len(rn),
    'local_version': '20260807100000', 'local_norm_sha256': hashlib.sha256(ln.encode()).hexdigest(),
    'local_chars': len(ln),
    'pre_rename_blob_sha256': hashlib.sha256(pn.encode()).hexdigest(),
    'pre_rename_commit': 'bfe32a492b4b975b5895b0add08afd662a0f0a44',
    'original_commit': '5d069bb',
    'rename_commit': 'b1cb20472a74607d0d4809c0e4c58e499ea20119',
    'local_equals_pre_rename_blob': ln == pn,
    'remote_equals_local': rn == ln,
    'remote_equals_pre_rename': rn == pn,
    'remote_equals_original': rn == on,
    'similarity_remote_vs_local': round(difflib.SequenceMatcher(None, rn, ln).ratio(), 4),
    'git_rename_evidence': 'commit b1cb204 "fix(migrations): resolve timestamp collision on 20260807000000 by renaming harden_rls_policies to 20260807100000"; scratch/fix_timestamp_collision.py in tree',
}
print('rename comparison: local==pre-rename blob:', rename['local_equals_pre_rename_blob'],
      '| remote==local:', rename['remote_equals_local'],
      '| sim:', rename['similarity_remote_vs_local'])

# ---------- build matrix rows ----------
matrix = []

RISK = {
    'shared': 'MEDIUM — history recorded but applied SQL not stored in ledger; content drift vs local file cannot be excluded at history level',
    'local_only_absent': 'LOW for live state (no live effect evidence); HIGH for clean rebuild (file never applied anywhere)',
    'local_only_present': 'HIGH — live schema carries objects with NO ledger entry; history and schema disagree',
    'remote_legacy': 'MEDIUM — effects verified live but source file missing from repository entirely',
    'rename': 'HIGH — applied variant matches no git blob; local successor is a different SQL revision',
}
FALSIFIER = {
    'shared': 'Replay local file in disposable PG17 from zero and diff object set against catalog snapshot (gated; not executed this round)',
    'local_only_absent': 'Probe catalog for the distinctive objects (negative result expected; captured in evidence)',
    'local_only_present': 'Trace the live object to its creating migration; if none, ledger is incomplete — owner-side `supabase migration list` cross-check',
    'remote_legacy': 'Object-name presence in catalog snapshot (captured); full column/definition diff requires pg_dump comparison (gated)',
    'rename': 'Owner-side fetch of the CLI-applied statement history vs git blob at bfe32a4 (owner decision required)',
}

# local rows (87)
for f in inv['local_files']:
    v = f['version']
    shared = v in inv['shared_versions']
    m = lman[v]
    dist = distinctive(m)
    flags, p, tot = ev_of(evl[v], dist)
    row = {
        'row_type': 'LOCAL', 'version': v, 'name': f['name'], 'path': f['path'],
        'git_blob_sha256_placeholder': f['blob'],
        'in_remote_ledger': shared,
        'ledger_name_for_version': allst[v]['name'] if shared else None,
        'ledger_created_by': meta[v]['created_by'] if shared else None,
        'distinctive_objects': [{'kind': k, 'name': n, 'live': x} for k, n, x in flags],
        'live_evidence': f'{p}/{tot}',
        'content_equality': None, 'disposition': None, 'confidence': None,
        'risk': None, 'dependency': 'ordering by 14-digit version within root supabase/migrations (canonical workdir pending owner confirmation)',
        'falsifier': None, 'notes': '',
    }
    if shared:
        row['disposition'] = 'LEDGER-MATCHED (applied-history equality) — content equality UNVERIFIABLE (ledger records no statements for pipeline-applied entries)'
        row['content_equality'] = 'UNVERIFIABLE'
        row['confidence'] = 'history-level: HIGH (version present); content-level: NONE'
        row['risk'] = RISK['shared']; row['falsifier'] = FALSIFIER['shared']
        if v in ('20260818100000', '20260818100002'):
            row['notes'] = 'consolidation file whose version IS ledger-recorded (pipeline era)'
    else:
        if p == 0 and tot > 0:
            row['disposition'] = 'LOCAL-ONLY-NOT-DEPLOYED (distinctive creation objects absent from live catalog)'
            row['content_equality'] = 'N/A (not applied)'
            row['confidence'] = 'MEDIUM-HIGH (name-based catalog evidence; DO-block internals not parsed)'
            row['risk'] = RISK['local_only_absent']; row['falsifier'] = FALSIFIER['local_only_absent']
        elif tot == 0:
            row['disposition'] = 'LOCAL-ONLY-NOT-DEPLOYED (no distinctive creation objects parsed; presence indeterminate)'
            row['content_equality'] = 'N/A'
            row['confidence'] = 'LOW (no parseable distinctive objects — DML-only or dynamic SQL)'
            row['risk'] = RISK['local_only_absent']; row['falsifier'] = FALSIFIER['local_only_absent']
        else:
            row['disposition'] = 'LIVE-DRIFT — distinctive creation objects PRESENT in live catalog with NO ledger entry (applied by other means, or equivalent effect from a different recorded entry); NEEDS-HUMAN'
            row['content_equality'] = 'UNVERIFIABLE'
            row['confidence'] = 'MEDIUM (name-based evidence)'
            row['risk'] = RISK['local_only_present']; row['falsifier'] = FALSIFIER['local_only_present']
    if v == '20260807100000':
        row['disposition'] = 'MATCHED-RENAMED lineage git-proven (b1cb204); CONTENT EQUIVALENCE REFUTED — applied variant (remote 20260807001900) matches no git blob and differs from this file (sim %.2f) → LIVE-DRIFT / NEEDS-HUMAN' % rename['similarity_remote_vs_local']
        row['content_equality'] = 'REFUTED vs applied variant'
        row['confidence'] = 'HIGH (byte-level comparison, sha256 recorded)'
        row['risk'] = RISK['rename']; row['falsifier'] = FALSIFIER['rename']
        row['notes'] = 'local file is byte-identical (normalized) to pre-rename blob bfe32a4'
    matrix.append(row)

# remote rows (80)
for v in sorted(allst):
    named = allst[v]['name']
    shared = v in inv['shared_versions']
    if shared:
        matrix.append({
            'row_type': 'REMOTE', 'version': v, 'name': named,
            'ledger_created_by': meta[v]['created_by'], 'statements_recorded': meta[v]['n_stmts'],
            'set': 'shared',
            'disposition': ('LEDGER-ENTRY-ONLY — applied-history equality with local file; applied SQL NOT recorded (statements empty); content equality UNVERIFIABLE' +
                            ('; consolidation file' if v in ('20260818100000', '20260818100002') else '')),
            'content_equality': 'UNRECORDED',
            'confidence': 'history-level: HIGH; content-level: NONE',
            'risk': RISK['shared'], 'falsifier': FALSIFIER['shared'], 'notes': '',
        })
    else:
        sm = rman[v]
        dist = distinctive({'objects': sm['objects']})
        flags, p, tot = ev_of(evr[v], dist)
        disp = 'REMOTE-ONLY-HISTORICAL — MISSING FROM SOURCE (file never committed to any reachable git ref); applied SQL RECOVERED from ledger statements; effects mapped; live presence %d/%d of distinctive creation objects' % (p, tot)
        if v == '20260807001900':
            disp = 'REMOTE-ONLY — rename lineage to local 20260807100000 git-proven, CONTENT EQUIVALENCE REFUTED (applied SQL sha256 %s differs from every git blob state; sim %.2f vs local successor) → LIVE-DRIFT / NEEDS-HUMAN' % (rename['remote_applied_sha256'][:16], rename['similarity_remote_vs_local'])
        matrix.append({
            'row_type': 'REMOTE', 'version': v, 'name': named,
            'ledger_created_by': meta[v]['created_by'], 'statements_recorded': meta[v]['n_stmts'],
            'applied_sql_sha256': sm['sql_sha256'], 'applied_sql_chars': sm['sql_chars'],
            'set': 'remote-only', 'disposition': disp,
            'live_evidence': f'{p}/{tot}',
            'distinctive_objects': [{'kind': k, 'name': n, 'live': x} for k, n, x in flags],
            'content_equality': 'RECOVERED (applied SQL captured)' if v != '20260807001900' else 'REFUTED vs local successor',
            'confidence': 'MEDIUM-HIGH (name-based catalog evidence)',
            'risk': RISK['rename'] if v == '20260807001900' else RISK['remote_legacy'],
            'falsifier': FALSIFIER['remote_legacy'] if v != '20260807001900' else FALSIFIER['rename'],
            'notes': 'source file absent from all reachable refs (git log --all over name: 0 hits)' if v != '20260807001900' else '',
        })

# cross-mapping rows
matrix.append({
    'row_type': 'MAPPING', 'version': '20260807001900 <-> 20260807100000',
    'disposition': 'MATCHED-RENAMED (lineage) — git-proven rename commit b1cb204 + scratch/fix_timestamp_collision.py; content equivalence REFUTED at byte level',
    'evidence': rename, 'notes': 'R296-ENV §2 candidate hypothesis tested and REJECTED at content level',
})
cons_group = []
for ver, nm in [(v, lman[v]['name']) for v in sorted(lman) if v.startswith('202608181000')]:
    recorded = ver in inv['shared_versions']
    e = evl[ver]
    cons_group.append({'version': ver, 'name': nm, 'ledger_recorded': recorded,
                       'live_evidence': f"{e['present']}/{e['total']}"})
matrix.append({
    'row_type': 'MAPPING', 'version': '20260818100000..20260818100006 (7-file consolidation group)',
    'disposition': 'PARTIALLY RECORDED — only 20260818100000 and 20260818100002 have ledger entries; 5 of 7 have NO ledger entry despite consolidation docs claiming full production reconciliation (docs/consolidation/prod-vs-consolidated-diff.md); per-file live-object evidence recorded per row',
    'files': cons_group,
    'notes': 'effects present live for some unrecorded files (e.g. 20260818100001 14/22, 20260818100004 7/8) while others absent (20260818100005 0/13) — mixed provenance, NEEDS-HUMAN',
})

with open(f'{ART}/reconciliation_matrix.json', 'w') as f:
    json.dump({'baseline_main': MAIN, 'remote_project_ref': 'wslcfkiocstldiyhqmww',
               'rows': matrix, 'rename_evidence': rename, 'manual_drift': drift,
               'consolidation_inventory_mappings': cons_map}, f, indent=1)

# ---------- CSV ----------
with open(f'{ART}/reconciliation_matrix.csv', 'w', newline='') as f:
    w = csv.writer(f)
    w.writerow(['row_type', 'version', 'name', 'set/ledger', 'disposition', 'content_equality', 'live_evidence', 'created_by', 'applied_sql_sha256', 'notes'])
    for r in matrix:
        w.writerow([r.get('row_type'), r.get('version'), r.get('name'),
                    r.get('set') or ('shared' if r.get('in_remote_ledger') else 'local-only') if r.get('row_type') == 'LOCAL' else r.get('set', ''),
                    r.get('disposition'), r.get('content_equality', ''), r.get('live_evidence', ''),
                    r.get('ledger_created_by') or '', r.get('applied_sql_sha256', ''), r.get('notes', '')])

print(f'matrix rows: {len(matrix)} (87 local + 80 remote + 2 mappings expected = 169)')
print('saved matrix + csv')
