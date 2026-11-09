#!/usr/bin/env python3
"""r324-env1 fresh LOCAL inventory + set-difference vs freshly captured remote ledger.
Read-only: uses `git` against /home/z/my-project/vertical-apps (origin/main), no writes.
Output: /home/z/my-project/r324-env1/local_inventory.json
"""
import json, subprocess, re, os

REPO = '/home/z/my-project/vertical-apps'
OUT = '/home/z/my-project/r324-env1'

def git(*args):
    r = subprocess.run(['git', '-C', REPO, *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {r.stderr[:300]}")
    return r.stdout

MAIN = git('rev-parse', 'FETCH_HEAD').strip()
print('main:', MAIN)

# 1. tree objects for the two migration dirs
def tree_sha(path):
    out = git('rev-parse', f'FETCH_HEAD:{path}').strip()
    return out

root_tree = tree_sha('supabase/migrations')
nested_tree = tree_sha('apps/os-gateway/supabase/migrations')
print('root migrations tree:', root_tree)
print('nested migrations tree:', nested_tree)
print('mirror identical:', root_tree == nested_tree)

# 2. recursive listing of root migrations (blob shas)
ls = git('ls-tree', '-r', 'FETCH_HEAD', '--', 'supabase/migrations')
local_files = []
for line in ls.splitlines():
    meta, path = line.split('\t')
    mode, typ, sha = meta.split()
    name = path.split('/')[-1]
    m = re.match(r'^(\d{14})_(.+)\.sql$', name)
    if m:
        ver, base = m.group(1), m.group(2)
    else:
        ver, base = None, name
    local_files.append({'path': path, 'name': name, 'blob': sha, 'version': ver, 'base': base})
print('root migration files:', len(local_files))
bad = [f['name'] for f in local_files if f['version'] is None]
print('non-conforming names:', bad if bad else 'none')
vers = [f['version'] for f in local_files]
dupv = [v for v in set(vers) if vers.count(v) > 1]
print('duplicate versions:', dupv if dupv else 'none')

# 3. nested mirror file-level equality (bytes via blob shas)
ls2 = git('ls-tree', '-r', 'FETCH_HEAD', '--', 'apps/os-gateway/supabase/migrations')
nested_blobs = {}
for line in ls2.splitlines():
    meta, path = line.split('\t')
    mode, typ, sha = meta.split()
    nested_blobs[path.split('/')[-1]] = sha
root_blobs = {f['name']: f['blob'] for f in local_files}
mirror_divergent = [n for n in set(root_blobs) | set(nested_blobs)
                    if root_blobs.get(n) != nested_blobs.get(n)]
print('mirror divergent files:', mirror_divergent if mirror_divergent else 'none (blob-identical)')

# 4. config.toml + seed state
cfg = git('show', 'FETCH_HEAD:supabase/config.toml')
seed_enabled = None
seed_paths = None
major = None
m = re.search(r'major_version\s*=\s*(\d+)', cfg)
if m: major = m.group(1)
m = re.search(r'\[db\.seed\][^[]*enabled\s*=\s*(\w+)', cfg, re.S)
if m: seed_enabled = m.group(1)
m = re.search(r'\[db\.seed\][^[]*sql_paths\s*=\s*\[([^\]]*)\]', cfg, re.S)
if m: seed_paths = m.group(1).replace('"', '').split(',')
top = git('ls-tree', '--name-only', 'FETCH_HEAD', '--', 'supabase/')
has_seed_sql = 'supabase/seed.sql' in top.split()
print('db.major_version:', major)
print('db.seed.enabled:', seed_enabled)
print('db.seed.sql_paths:', seed_paths)
print('supabase/seed.sql present:', has_seed_sql)
print('supabase/ top-level entries:', sorted(top.split()))

# 5. all supabase-ish migration locations + CI/workflow references (CLI ownership question)
alltree = git('ls-tree', '-r', '--name-only', 'FETCH_HEAD')
migdirs = sorted({ '/'.join(p.split('/')[:-1]) for p in alltree.splitlines()
                   if p.endswith('.sql') and 'migration' in p.lower() })
sql_dirs = sorted({ '/'.join(p.split('/')[:-1]) for p in alltree.splitlines() if p.endswith('.sql') })
print('directories containing *.sql with "migration" in path:', migdirs)
print('total distinct sql-containing dirs:', len(sql_dirs))
wf_hits = []
for p in alltree.splitlines():
    if p.startswith('.github/workflows/') and p.endswith(('.yml', '.yaml')):
        content = git('show', f'FETCH_HEAD:{p}')
        if 'supabase' in content.lower():
            wf_hits.append(p)
print('workflows referencing supabase:', wf_hits)

# 6. remote ledger from fresh capture
ledger_rows = json.load(open(f'{OUT}/04_ledger.json'))['rows']
remote = [(r['version'], r['name']) for r in ledger_rows]
remote_versions = [v for v, _ in remote]
print('\nremote ledger entries:', len(remote))

# 7. set differences
lv, rv = set(vers), set(remote_versions)
local_only = sorted(lv - rv)
remote_only = sorted(rv - lv)
both = sorted(lv & rv)
print('local versions:', len(lv), '| remote versions:', len(rv))
print('shared:', len(both), '| local-only:', len(local_only), '| remote-only:', len(remote_only))

# name mismatches among shared versions (same version, different name)
remote_by_v = {v: n for v, n in remote}
name_mismatch = []
for f in local_files:
    if f['version'] in remote_by_v and remote_by_v[f['version']] not in (f['name'], f['name'].rsplit('.sql')[0]):
        name_mismatch.append({'version': f['version'], 'local_name': f['name'], 'remote_name': remote_by_v[f['version']]})
print('shared-version name mismatches:', json.dumps(name_mismatch, indent=1) if name_mismatch else 'none')

result = {
    'captured_utc': __import__('datetime').datetime.now(__import__('datetime').timezone.utc).strftime('%FT%TZ'),
    'main': MAIN,
    'root_migrations_tree': root_tree,
    'nested_migrations_tree': nested_tree,
    'mirror_blob_identical': root_tree == nested_tree and not mirror_divergent,
    'mirror_divergent_files': mirror_divergent,
    'local_files': local_files,
    'local_version_count': len(lv),
    'duplicate_versions': dupv,
    'non_conforming_names': bad,
    'config': {'db_major_version': major, 'seed_enabled': seed_enabled,
               'seed_sql_paths': seed_paths, 'seed_sql_present': has_seed_sql},
    'sql_dirs': sql_dirs,
    'migration_dirs': migdirs,
    'workflows_referencing_supabase': wf_hits,
    'remote_ledger': [{'version': v, 'name': n} for v, n in remote],
    'remote_version_count': len(rv),
    'shared_versions': both,
    'local_only_versions': local_only,
    'remote_only_versions': remote_only,
    'shared_version_name_mismatches': name_mismatch,
}
with open(f'{OUT}/local_inventory.json', 'w') as f:
    json.dump(result, f, indent=1)
print('\nsaved:', f'{OUT}/local_inventory.json')
print('local-only versions:', local_only)
print('remote-only versions:', remote_only)
