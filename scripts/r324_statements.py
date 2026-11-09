#!/usr/bin/env python3
"""r324-env1 capture ledger metadata + applied statements arrays — READ-ONLY.
Batched queries (chair_probe_v1, SELECT-only). Raw statements saved locally;
secret-pattern scan reports counts only, never values.
"""
import json, urllib.request, urllib.error, os, re, datetime

OUT = '/home/z/my-project/r324-env1'
SEC = json.load(open('/home/z/my-project/r110-work/secrets.json'))
SURL = SEC['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/'); KEY = SEC['SUPABASE_SERVICE_ROLE_KEY']
assert 'wslcfkiocstldiyhqmww.supabase.co' in SURL

def rpc(sql, timeout=60):
    req = urllib.request.Request(f"{SURL}/rest/v1/rpc/chair_probe_v1",
        headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'},
        method='POST', data=json.dumps({'q': sql}).encode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read(500).decode()

def cap(name, sql):
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%FT%TZ')
    code, body = rpc(sql)
    rec = {'name': name, 'sql': sql, 'captured_utc': now, 'http': code}
    try: rec['rows'] = json.loads(body)
    except Exception: rec['rows'] = None
    with open(f'{OUT}/{name}.json', 'w') as f: json.dump(rec, f, indent=1)
    n = len(rec['rows']) if isinstance(rec['rows'], list) else '-'
    print(f'  {name}: HTTP {code}, {n} rows')
    return rec

# 1. metadata for all 80 entries (provenance of each ledger row)
meta = cap('11_ledger_meta',
    "SELECT version::text AS version, name, created_by, idempotency_key, "
    "COALESCE(array_length(statements,1),0) AS n_stmts, "
    "COALESCE(array_length(rollback,1),0) AS n_rb "
    "FROM supabase_migrations.schema_migrations ORDER BY version")

# 2. full statements arrays, batched by version range (20 per batch)
rows = json.load(open(f'{OUT}/04_ledger.json'))['rows']
versions = [r['version'] for r in rows]
batches = [versions[i:i+20] for i in range(0, len(versions), 20)]
all_stmts = []
for i, b in enumerate(batches):
    vlist = ','.join(f"'{v}'" for v in b)
    rec = cap(f'12_statements_batch_{i+1}',
        "SELECT version::text AS version, statements, rollback "
        f"FROM supabase_migrations.schema_migrations WHERE version IN ({vlist}) ORDER BY version")
    if rec['rows']: all_stmts.extend(rec['rows'])

# 3. secret-pattern scan over captured statements (counts + versions only)
PATTERNS = {
    'live_key': r'(sk_live|rzp_live)_[A-Za-z0-9]{8,}',
    'bearer_jwt': r'eyJ[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}\.[A-Za-z0-9_\-]{20,}',
    'password_literal': r"password\s*=\s*'[^']{6,}'",
    'secret_literal': r"secret\s*=\s*'[^']{8,}'",
    'apikey_literal': r"(api_?key)\s*=\s*'[^']{8,}'",
}
hits = {k: [] for k in PATTERNS}
for row in all_stmts:
    blob = '\n'.join(row.get('statements') or [])
    for k, pat in PATTERNS.items():
        if re.search(pat, blob, re.I):
            hits[k].append(row['version'])
print('\nsecret-pattern scan (versions only, no values):')
for k, vs in hits.items():
    print(f'  {k}: {vs if vs else "none"}')

# 4. stats
n_stmt_total = sum(r.get('n_stmts') or 0 for r in (meta['rows'] or []))
zero_stmts = [r['version'] for r in (meta['rows'] or []) if (r.get('n_stmts') or 0) == 0]
with_stmts = [r['version'] for r in (meta['rows'] or []) if (r.get('n_stmts') or 0) > 0]
print(f'\nentries with statements>0: {len(with_stmts)}; zero-statements: {len(zero_stmts)}; total statements: {n_stmt_total}')
print('created_by values:', sorted({r.get('created_by') or 'NULL' for r in (meta['rows'] or [])}))
print('with idempotency_key:', [r['version'] for r in (meta['rows'] or []) if r.get('idempotency_key')][:10])
with open(f'{OUT}/all_statements.json', 'w') as f:
    json.dump({'captured_utc': datetime.datetime.now(datetime.timezone.utc).strftime('%FT%TZ'), 'rows': all_stmts}, f, indent=1)
print('saved:', f'{OUT}/all_statements.json ({len(all_stmts)} rows)')
