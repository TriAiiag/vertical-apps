#!/usr/bin/env python3
"""r183 — Full public-schema policy + grant census (closes the lost p29 dump gap).

Read-only, catalog-only, via the pre-disclosed chair_probe_v1 channel
(service-role-only, SELECT-only). Emits the full pg_policies dump for schema
public plus the anon/authenticated table-grant dump, so the ACTIVE-vs-LATENT
classification of the permissive-policy class is evidence-backed per table.
No row data is read. No writes. Credentials never printed.
"""
import json, urllib.request, urllib.error, datetime

SEC = json.load(open('/home/z/my-project/r110-work/secrets.json'))
URL, KEY = SEC['NEXT_PUBLIC_SUPABASE_URL'], SEC['SUPABASE_SERVICE_ROLE_KEY']

def rpc(fn, body, timeout=90):
    req = urllib.request.Request(
        f"{URL}/rest/v1/rpc/{fn}",
        headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}',
                 'Content-Type': 'application/json'},
        method='POST', data=json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:500]

POLICIES_Q = (
    "SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check "
    "FROM pg_policies WHERE schemaname='public' ORDER BY tablename, policyname")

GRANTS_Q = (
    "SELECT grantee, table_name, privilege_type "
    "FROM information_schema.role_table_grants "
    "WHERE table_schema='public' AND grantee IN ('anon','authenticated') "
    "ORDER BY grantee, table_name, privilege_type")

out = {"probe": "r183 full policy+grant census",
       "channel": "public.chair_probe_v1 (service-role, SELECT-only, pre-disclosed r158)",
       "generated_utc": datetime.datetime.utcnow().isoformat() + "Z",
       "generator": "scripts/r183_policy_grant_census.py"}

for name, q in (("policies", POLICIES_Q), ("grants", GRANTS_Q)):
    code, body = rpc('chair_probe_v1', {'q': q})
    if code == 200:
        out[name] = {"http": 200, "count": None, "rows": json.loads(body)}
        out[name]["count"] = len(out[name]["rows"])
    else:
        out[name] = {"http": code, "error": body[:300]}

# Derive the ACTIVE anonymous-read class: USING true (or with_check-only tables
# separately) on SELECT to public/anon AND an anon SELECT grant on the table.
if out.get("policies", {}).get("http") == 200 and out.get("grants", {}).get("http") == 200:
    anon_select = {g["table_name"] for g in out["grants"]["rows"]
                   if g["grantee"] == "anon" and g["privilege_type"] == "SELECT"}
    auth_select = {g["table_name"] for g in out["grants"]["rows"]
                   if g["grantee"] == "authenticated" and g["privilege_type"] == "SELECT"}
    active_anon, permissive_only = [], []
    for p in out["policies"]["rows"]:
        if p["cmd"] == "SELECT" and (p["qual"] or "").strip().lower() == "true":
            roles = p["roles"] or []
            if ("public" in roles or "anon" in roles):
                t = p["tablename"]
                if t in anon_select:
                    active_anon.append(t)
                else:
                    permissive_only.append(t)
    out["derived"] = {
        "active_anon_read_tables": sorted(set(active_anon)),
        "active_anon_read_count": len(set(active_anon)),
        "permissive_policy_but_no_anon_select_grant": sorted(set(permissive_only)),
        "anon_select_granted_tables_count": len(anon_select),
        "auth_select_granted_tables_count": len(auth_select),
    }

path = '/home/z/my-project/r183-work/clone/policy_grant_census.json'
json.dump(out, open(path, 'w'), indent=2)
print(json.dumps({k: v for k, v in out.items() if k != 'policies' and k != 'grants'}, indent=2))
print("policies:", out["policies"].get("count"), "| grants:", out["grants"].get("count"))
print("artifact ->", path)
