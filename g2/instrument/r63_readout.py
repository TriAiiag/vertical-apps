#!/usr/bin/env python3
"""r63 full-run read-out — distributions, DP register, trust register,
per-app x screen matrix, language mix, R-1 check. Charter G2 read-out format."""
import json, sys
from collections import Counter, defaultdict

BASE = "/home/z/my-project"
G2 = f"{BASE}/g2-work"

man = {}
for l in open(f"{BASE}/g1-analysis/MANIFEST.jsonl"):
    m = json.loads(l)
    man[m["shot_id"]] = m

rows = [json.loads(l) for l in open(f"{G2}/run-coded-r63.jsonl")]
n = len(rows)
print(f"=== G2 FULL-RUN READ-OUT (proposer coding pass) — n={n}/593 ===\n")

def dist(field):
    c = Counter(r["codes"][field] for r in rows)
    return {k: v for k, v in c.most_common()}

print("## 1. Distributions")
print(f"- session_state: {dist('session_state')}")
print(f"- ui_language:   {dist('ui_language')}")
print(f"- branding_visibility: {dist('branding_visibility')}")
print(f"- account_ui_visible: {sum(1 for r in rows if r['codes']['account_ui_visible'])}/{n}")
print(f"- status_bar_visible: {sum(1 for r in rows if r['codes']['status_bar_visible'])}/{n}  (A-2 near-degenerate framing)")
print(f"- system_overlay_present: {sum(1 for r in rows if r['codes']['system_overlay_present'])}/{n}")
print(f"- confidence: {dist('confidence')}")

print("\n## 2. Dark-pattern register (adjudicated)")
final_dp = [r for r in rows if r["dark_pattern"]]
raw_dp = [r for r in rows if r["raw_dark_pattern"]]
print(f"- raw flags: {len(raw_dp)}/{n} = {len(raw_dp)/n:.1%}")
print(f"- after adjudication: {len(final_dp)}/{n} = {len(final_dp)/n:.1%}")
rules = Counter(e["rule"] for r in rows for e in r["adjudication_log"])
print(f"- adjudication rules applied: {dict(rules.most_common())}")
print("\nAdjudicated DP rows (the register):")
for r in sorted(final_dp, key=lambda x: x["shot_id"]):
    app = man.get(r["shot_id"], {}).get("app", "?")
    tags = "+".join(f["tag"] for f in r["dark_pattern"])
    print(f"  [{app[:18]:<18}] {r['shot_id'][:48]:<50} {tags}")
    for fl in r["dark_pattern"]:
        print(f"      evidence: {fl.get('evidence', '')[:110]}")

print("\n## 3. Trust-signal register")
tf = Counter(t for r in rows for t in r["codes"]["trust_flags"])
print(f"- per-flag counts: {dict(tf.most_common())}")
trust_rows = [r for r in rows if r["codes"]["trust_flags"]]
byapp = Counter(man.get(r["shot_id"], {}).get("app", "?") for r in trust_rows)
print(f"- rows with >=1 flag: {len(trust_rows)}/{n}; by app: {dict(byapp.most_common())}")

print("\n## 4. Per-app x session_state matrix (counts)")
mat = defaultdict(Counter)
for r in rows:
    app = man.get(r["shot_id"], {}).get("app", "?")
    mat[app][r["codes"]["session_state"]] += 1
hdr = ["logged_in", "logged_out", "onboarding"]
print(f"  {'app':<22}" + "".join(f"{h:>12}" for h in hdr) + f"{'total':>8}  {'DP':>4}")
final_ids = {r["shot_id"] for r in final_dp}
for app, c in sorted(mat.items(), key=lambda kv: -sum(kv[1].values())):
    tot = sum(c.values())
    dp = sum(1 for r in rows if r["shot_id"] in final_ids
             and man.get(r["shot_id"], {}).get("app") == app)
    print(f"  {app[:22]:<22}" + "".join(f"{c.get(h,0):>12}" for h in hdr) + f"{tot:>8}  {dp:>4}")

print("\n## 5. Language mix by app")
for app in sorted({man.get(r['shot_id'], {}).get('app', '?') for r in rows}):
    sub = [r for r in rows if man.get(r["shot_id"], {}).get("app") == app]
    lc = Counter(r["codes"]["ui_language"] for r in sub)
    top = ", ".join(f"{k} {v}" for k, v in lc.most_common(3))
    print(f"  {app[:22]:<24} n={len(sub):<4} {top}")

print("\n## 6. R-1 redundancy check (VLM app_guess vs deterministic manifest)")
ALIASES = {
    "Plantix": ["plantix"], "AgriBegri Kisan Krishi": ["agribegri", "kisan krishi", "agri begri"],
    "Bayer FarmRise": ["bayer", "farmrise", "farm rise"], "YaraFarmcare": ["yara", "farmcare", "farm care"],
    "BigHaat": ["bighaat", "big haat"], "AgroAI": ["agroai", "agro ai", "agro-ai"],
    "Plant Identifier": ["plant identifier", "plant identification", "plant id"],
    "FarmsApp": ["farmsapp", "farms app"], "Alibaba.com": ["alibaba"],
    "FarmerChat": ["farmerchat", "farmer chat"], "Soul Organic": ["soul organic"],
    "Katyayani Krishi Direct": ["katyayani"], "Khatabook": ["khatabook", "khaata"],
}
agree = unknown = disagree = 0
for r in rows:
    m = man.get(r["shot_id"], {})
    truth = m.get("app", "?")
    guess = (r["codes"]["app_guess"] or "").lower()
    if truth == "?" or truth == "unknown":
        unknown += 1; continue
    if any(a in guess for a in ALIASES.get(truth, [truth.lower()])):
        agree += 1
    else:
        disagree += 1
print(f"- alias-matched agreement: {agree} / disagree {disagree} / unknown {unknown}  (A-4: retired field, redundancy check only)")

print("\n## 7. Anti-pattern register")
ap = Counter(a for r in rows for a in r["codes"]["anti_pattern"])
print(f"- {dict(ap.most_common())}")

print(f"\n## 8. Run receipts")
print(f"- rows: {n}; unique shot_ids: {len({r['shot_id'] for r in rows})}")
print(f"- instrument: {rows[0]['instrument']} uniform={len({r['instrument'] for r in rows}) <= 1}")
print(f"- attempts>1 (retries): {sum(1 for r in rows if r.get('attempts',1) > 1)}")
print(f"- checkpoint: g2-work/run-coded-r63.jsonl (sealed branch commit 80e286a2e8)")
