#!/usr/bin/env python3
"""r324-env1 object-manifest parser — extracts schema-object references from SQL.
Approximate regex extraction (documented, conservative); feeds the reconciliation
matrix with per-object live-catalog evidence. Read-only.
"""
import json, subprocess, re

REPO = '/home/z/my-project/vertical-apps'
OUT = '/home/z/my-project/r324-env1'

def norm_sql(s):
    # strip line comments and block comments for safer regex hits (keep -- comments removal simple)
    s = s.replace('\r\n', '\n')
    return s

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

def parse_sql(sql):
    sql = norm_sql(sql)
    m = {}
    for key, rx in RX.items():
        m[key] = sorted(set(x.lower() for x in rx.findall(sql)))
    return m

def git_show(path, ref='FETCH_HEAD'):
    r = subprocess.run(['git', '-C', REPO, 'show', f'{ref}:{path}'], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ''

# --- local files ---
inv = json.load(open(f'{OUT}/local_inventory.json'))
local_manifests = {}
for f in inv['local_files']:
    local_manifests[f['version']] = {'name': f['name'], 'blob': f['blob'], 'objects': parse_sql(git_show(f['path']))}

# --- remote statements (21 CLI-era entries) ---
allst = json.load(open(f'{OUT}/all_statements.json'))['rows']
remote_manifests = {}
for r in allst:
    sql = '\n'.join(r.get('statements') or [])
    remote_manifests[r['version']] = {'name': None, 'objects': parse_sql(sql),
                                      'sql_sha256': __import__('hashlib').sha256(sql.encode()).hexdigest(),
                                      'sql_chars': len(sql)}

with open(f'{OUT}/local_manifests.json', 'w') as f:
    json.dump(local_manifests, f, indent=1)
with open(f'{OUT}/remote_manifests.json', 'w') as f:
    json.dump(remote_manifests, f, indent=1)

# --- catalog presence sets ---
def rows(name):
    return json.load(open(f'{OUT}/{name}.json'))['rows'] or []

cat = {}
cat['tables'] = {(r['schema'], r['table_name']) for r in rows('06_tables_rls')}
cat['views'] = {(r['schema'], r['view_name']) for r in rows('07_views')}
cat['functions'] = {r['fname'].lower() for r in rows('15_functions_public')}
cat['functions_other'] = {(r['schema'], r['fname'].lower()) for r in rows('16_functions_other')}
cat['triggers'] = {r['tgname'].lower() for r in rows('17_triggers_all')}
cat['indexes'] = {r['indexname'].lower() for r in rows('18_indexes') if r['schemaname'] == 'public'}
cat['policies'] = {r['policyname'].lower() for r in rows('19_policies') if r['schemaname'] == 'public'}
cat['enums'] = {r['typname'].lower() for r in rows('13_types_enums') if r['typtype'] == 'e' and r['schema'] == 'public'}
cat['sequences'] = {r['seqname'].lower() for r in rows('20_sequences') if r['schema'] == 'public'}
cat['extensions'] = {r['extname'] for r in rows('05_extensions')}

PRESENCE = {
    'table': lambda o: ('public', o) in cat['tables'],
    'alter_table': lambda o: ('public', o) in cat['tables'],
    'function': lambda o: o in cat['functions'],
    'type': lambda o: o in cat['enums'],
    'index': lambda o: o in cat['indexes'],
    'trigger': lambda o: o in cat['triggers'],
    'policy': lambda o: o in cat['policies'],
    'view': lambda o: ('public', o) in cat['views'],
    'extension': lambda o: o in cat['extensions'],
    'drop_table': lambda o: ('public', o) in cat['tables'],
    'drop_policy': lambda o: o in cat['policies'],
    'rls_enable': lambda o: ('public', o) in {t for t in cat['tables'] if True},
    'sequence': lambda o: o in cat['sequences'],
}
CHECK_KINDS = ['table', 'function', 'type', 'index', 'trigger', 'policy', 'view', 'sequence', 'extension']

def evidence(manifest):
    """objects of creation kinds with live presence flags + present/total"""
    ev = {}
    for k in CHECK_KINDS:
        objs = manifest['objects'].get(k, [])
        if objs:
            ev[k] = {o: bool(PRESENCE[k](o)) for o in objs}
    n_present = sum(sum(1 for v in d.values() if v) for d in ev.values())
    n_total = sum(len(d) for d in ev.values())
    return {'objects': ev, 'present': n_present, 'total': n_total}

ev_local = {v: evidence(m) for v, m in local_manifests.items()}
ev_remote = {v: evidence(m) for v, m in remote_manifests.items()}

with open(f'{OUT}/catalog_evidence.json', 'w') as f:
    json.dump({'local': ev_local, 'remote': ev_remote,
               'catalog_counts': {k: len(v) for k, v in cat.items()}}, f, indent=1)

# --- quick console digest ---
print('catalog counts:', {k: len(v) for k, v in cat.items()})
print('\nLOCAL-ONLY 28 — distinctive-object live evidence:')
for v in inv['local_only_versions']:
    e = ev_local[v]
    print(f"  {v} {local_manifests[v]['name'][:44]:46s} objects {e['present']}/{e['total']}")
print('\nREMOTE-ONLY 21 — effect objects live evidence:')
for v in inv['remote_only_versions']:
    e = ev_remote[v]
    print(f"  {v} {str(remote_manifests[v]['name'])[:44]:46s} objects {e['present']}/{e['total']}  sql={remote_manifests[v]['sql_chars']}ch")
