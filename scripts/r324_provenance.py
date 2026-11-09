#!/usr/bin/env python3
"""r324-env1 provenance capture: owner/language/body for public functions + table owners.
READ-ONLY. Lets the drift register separate platform-builtin, evidence-pipeline,
and genuinely unattributed objects."""
import json, urllib.request, urllib.error, os, datetime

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
    print(f'  {name}: HTTP {code}, {len(rec["rows"]) if isinstance(rec["rows"], list) else "-"} rows')
    return rec

cap('23_functions_provenance',
    "SELECT p.proname AS fname, l.lanname AS language, r.rolname AS owner, "
    "COALESCE(length(p.prosrc), 0) AS prosrc_len, pg_get_function_identity_arguments(p.oid) AS args "
    "FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
    "JOIN pg_language l ON l.oid=p.prolang JOIN pg_roles r ON r.oid=p.proowner "
    "WHERE n.nspname='public' ORDER BY 1,2")
cap('24_table_owners',
    "SELECT n.nspname AS schema, c.relname AS table_name, r.rolname AS owner "
    "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
    "JOIN pg_roles r ON r.oid=c.relowner "
    "WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') "
    "AND c.relkind IN ('r','p') ORDER BY 1,2")

fp = json.load(open(f'{OUT}/23_functions_provenance.json'))['rows']
langs = {}
owners = {}
for r in fp:
    langs[r['language']] = langs.get(r['language'], 0) + 1
    owners[r['owner']] = owners.get(r['owner'], 0) + 1
print('public functions by language:', langs)
print('public functions by owner:', owners)
plpgsql_named = [r['fname'] for r in fp if r['language'] in ('plpgsql','sql') and r['prosrc_len'] > 0]
print('functions with real bodies (plpgsql/sql):', len(plpgsql_named))
