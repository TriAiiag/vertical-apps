#!/usr/bin/env python3
"""r324-env1 detailed catalog object capture — READ-ONLY SELECTs via chair_probe_v1.
Gives per-object evidence for migration-effect reconciliation: types, functions,
triggers, indexes, policies, sequences, roles, columns of public schema.
"""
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
    n = len(rec['rows']) if isinstance(rec['rows'], list) else '-'
    print(f'  {name}: HTTP {code}, {n} rows')
    return rec

NONCAT = "NOT IN ('pg_catalog','information_schema','pg_toast')"

cap('13_types_enums',
    f"SELECT n.nspname AS schema, t.typname, t.typtype FROM pg_type t "
    f"JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname {NONCAT} "
    f"AND t.typtype IN ('e','d') ORDER BY 1,2")
cap('14_composite_types',
    f"SELECT n.nspname AS schema, t.typname FROM pg_type t "
    f"JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname {NONCAT} "
    f"AND t.typtype='c' AND NOT EXISTS (SELECT 1 FROM pg_class c WHERE c.reltype=t.oid) ORDER BY 1,2")
cap('15_functions_public',
    "SELECT p.proname AS fname, pg_get_function_identity_arguments(p.oid) AS args, "
    "p.prokind AS kind FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace "
    "WHERE n.nspname='public' ORDER BY 1,2")
cap('16_functions_other',
    f"SELECT n.nspname AS schema, p.proname AS fname FROM pg_proc p "
    f"JOIN pg_namespace n ON n.oid=p.pronamespace "
    f"WHERE n.nspname {NONCAT} AND n.nspname <> 'public' ORDER BY 1,2")
cap('17_triggers_all',
    f"SELECT n.nspname AS schema, c.relname AS table_name, t.tgname FROM pg_trigger t "
    f"JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace "
    f"WHERE NOT t.tgisinternal AND n.nspname {NONCAT} ORDER BY 1,2,3")
cap('18_indexes',
    f"SELECT schemaname, tablename, indexname FROM pg_indexes "
    f"WHERE schemaname {NONCAT} ORDER BY 1,2,3")
cap('19_policies',
    f"SELECT schemaname, tablename, policyname, cmd FROM pg_policies "
    f"WHERE schemaname {NONCAT} ORDER BY 1,2,3")
cap('20_sequences',
    f"SELECT n.nspname AS schema, c.relname AS seqname FROM pg_class c "
    f"JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname {NONCAT} "
    f"AND c.relkind='S' ORDER BY 1,2")
cap('21_roles',
    "SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname NOT LIKE 'pg_%' ORDER BY 1")
cap('22_public_columns',
    "SELECT table_name, column_name, data_type, is_nullable, column_default "
    "FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name, ordinal_position")

print('done')
