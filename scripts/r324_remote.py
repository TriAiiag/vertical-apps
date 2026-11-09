#!/usr/bin/env python3
"""r324-env1 remote migration-ledger + bounded catalog capture — STRICTLY READ-ONLY.

Channel: Supabase REST rpc chair_probe_v1 (read-only SELECT channel that returns
rows; exec_sql returns void/204) with the service-role key from the established
evidence pipeline (r110-work/secrets.json) — the same project and channel prior
evidence rounds (r158/R296-ENV) used for read-only probes.
All values of secrets stay unprinted; outputs go to /home/z/my-project/r324-env1/.
"""
import json, urllib.request, urllib.error, os, sys, datetime

REPO_DIR = '/home/z/my-project'
OUT = f'{REPO_DIR}/r324-env1'
os.makedirs(OUT, exist_ok=True)

SEC = json.load(open(f'{REPO_DIR}/r110-work/secrets.json'))
SURL = SEC['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/')
KEY = SEC['SUPABASE_SERVICE_ROLE_KEY']

# hard gate: authorized project only
if 'wslcfkiocstldiyhqmww.supabase.co' not in SURL:
    print(f'FATAL: SURL host is not the authorized Tokyo project — aborting.')
    sys.exit(2)
print(f'project ref: wslcfkiocstldiyhqmww (host verified, key not printed)')

def rpc(sql, timeout=45):
    req = urllib.request.Request(
        f"{SURL}/rest/v1/rpc/chair_probe_v1",
        headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}',
                 'Content-Type': 'application/json'},
        method='POST', data=json.dumps({'q': sql}).encode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read(2000).decode()

def capture(name, sql):
    now = datetime.datetime.now(datetime.timezone.utc).strftime('%FT%TZ')
    code, body = rpc(sql)
    rec = {'name': name, 'sql': sql, 'captured_utc': now, 'http': code,
           'raw_head': body[:4000]}
    try:
        rec['rows'] = json.loads(body)
    except Exception:
        rec['rows'] = None
    with open(f'{OUT}/{name}.json', 'w') as f:
        json.dump(rec, f, indent=1)
    n = len(rec['rows']) if isinstance(rec['rows'], list) else '-'
    print(f'  {name}: HTTP {code}, {n} rows, captured {now}')
    return rec

print('1) postgres version')
v = capture('01_pg_version', "SELECT version() AS pg_version")

print('2) ledger table columns (exact fields, do not assume)')
cols = capture('02_ledger_columns',
    "SELECT column_name, data_type, is_nullable FROM information_schema.columns "
    "WHERE table_schema='supabase_migrations' AND table_name='schema_migrations' "
    "ORDER BY ordinal_position")

print('3) ledger count')
cnt = capture('03_ledger_count', "SELECT count(*) AS n FROM supabase_migrations.schema_migrations")

print('4) full ledger (version, name)')
ledger = capture('04_ledger',
    "SELECT version::text AS version, name FROM supabase_migrations.schema_migrations ORDER BY version")

print('5) extensions')
capture('05_extensions', "SELECT extname, extversion FROM pg_extension ORDER BY extname")

print('6) base tables + RLS flags (non-catalog schemas)')
capture('06_tables_rls',
    "SELECT n.nspname AS schema, c.relname AS table_name, c.relrowsecurity AS rls_enabled "
    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
    "WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') "
    "AND c.relkind IN ('r','p') ORDER BY 1,2")

print('7) views + materialized views')
capture('07_views',
    "SELECT n.nspname AS schema, c.relname AS view_name, c.relkind FROM pg_class c "
    "JOIN pg_namespace n ON n.oid=c.relnamespace "
    "WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') "
    "AND c.relkind IN ('v','m') ORDER BY 1,2")

print('8) function counts per schema')
capture('08_function_counts',
    "SELECT n.nspname AS schema, count(*) AS n_functions FROM pg_proc p "
    "JOIN pg_namespace n ON n.oid=p.pronamespace "
    "WHERE n.nspname NOT IN ('pg_catalog','information_schema') GROUP BY 1 ORDER BY 1")

print('9) trigger counts per schema')
capture('09_trigger_counts',
    "SELECT n.nspname AS schema, count(*) AS n_triggers FROM pg_trigger t "
    "JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
    "WHERE NOT t.tgisinternal AND n.nspname NOT IN ('pg_catalog','information_schema') "
    "GROUP BY 1 ORDER BY 1")

print('10) non-system schemas')
capture('10_schemas', "SELECT nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' ORDER BY 1")

# summary — safe values only
ok = v['rows'] and 'PostgreSQL 17' in str(v['rows'])
print('\nSUMMARY:')
print('  pg17 verified:', bool(ok))
try:
    print('  ledger count:', cnt['rows'][0]['n'])
    rows = ledger['rows']
    print('  ledger rows captured:', len(rows))
    print('  max version:', max(r['version'] for r in rows))
    print('  min version:', min(r['version'] for r in rows))
except Exception as e:
    print('  (ledger parse: ', e, ')')
