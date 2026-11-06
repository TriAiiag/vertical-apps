#!/usr/bin/env python3
"""r183 — F-02 materiality census (read-only, AGGREGATE-ONLY, no row values).

Corrects the Phase-0 register's severity frame for the ACTIVE anonymous-read
exposure class: counts (not values) of farmers rows with phone / bank / IFSC /
PAN / UPI populated, plus total row count. Channel: public.chair_probe_v1
(service-role-only, SELECT-only, pre-disclosed r158). Zero writes.
"""
import json, urllib.request, urllib.error

SEC = json.load(open('/home/z/my-project/r110-work/secrets.json'))
URL, KEY = SEC['NEXT_PUBLIC_SUPABASE_URL'], SEC['SUPABASE_SERVICE_ROLE_KEY']

def rpc(fn, body, timeout=60):
    req = urllib.request.Request(
        f"{URL}/rest/v1/rpc/{fn}",
        headers={'apikey': KEY, 'Authorization': f'Bearer {KEY}',
                 'Content-Type': 'application/json'},
        method='POST', data=json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()[:800]

Q = """
SELECT count(*) AS total,
       count(*) FILTER (WHERE phone IS NOT NULL AND btrim(phone) <> '') AS with_phone,
       count(*) FILTER (WHERE bank_account_number IS NOT NULL AND btrim(bank_account_number) <> '') AS with_bank,
       count(*) FILTER (WHERE bank_ifsc_code IS NOT NULL AND btrim(bank_ifsc_code) <> '') AS with_ifsc,
       count(*) FILTER (WHERE pan_number IS NOT NULL AND btrim(pan_number) <> '') AS with_pan,
       count(*) FILTER (WHERE payout_upi_id IS NOT NULL AND btrim(payout_upi_id) <> '') AS with_upi
FROM public.farmers
"""

code, body = rpc('chair_probe_v1', {'q': Q})
out = {"http": code}
if code == 200:
    try:
        out["rows"] = json.loads(body)
    except Exception:
        out["raw"] = body[:400]
else:
    out["error"] = body[:300]
print(json.dumps(out, indent=2))
with open('/home/z/my-project/r183-work/clone/f02_census.json', 'w') as f:
    json.dump(out, f, indent=2)
