#!/usr/bin/env python3
"""r65 — regenerate seal-lift data artifacts deterministically after reset #10:
run-input.json (from MANIFEST), regression-r63.json (re-derived from checkpoint),
readout-r63.md (from MANIFEST + checkpoint)."""
import json, subprocess, datetime
from collections import Counter

BASE = "/home/z/my-project"
G2 = f"{BASE}/g2-work"

# ---- 1. run-input.json ----
man = [json.loads(l) for l in open(f"{BASE}/g1-analysis/MANIFEST.jsonl")]
cal = {json.loads(l)["shot_id"] for l in open(f"{BASE}/g1-analysis/calibration-sample.jsonl")}
run = [m["shot_id"] for m in man
       if not m.get("is_dedup_drop")
       and not m.get("is_camera_photo")
       and m["shot_id"] not in cal]
assert len(run) == 593, len(run)
json.dump({"shots": run, "note": "G2 full run manifest slice; 721 = 66 dedup + 2 camera + 60 cal + 593"},
          open(f"{G2}/run-input.json", "w"))
print(f"run-input.json: {len(run)} shots")

# ---- 2. regression receipt (re-derived from checkpoint) ----
ENRICHED_18 = [
    "Screenshot_2026-09-16-08-12-44-89_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-09-33-21-97_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-09-52-07-30_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-09-52-16-83_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-08-15-58-75_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-09-49-26-05_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-09-33-12-13_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-12-51-25-62_6fada8cbd6ddd4c70f468e12d502d9c5.jpg",
    "Screenshot_2026-09-16-10-06-57-41_c3bd873ac40912b22301e65fdd86240b.jpg",
    "Screenshot_2026-09-16-12-52-27-57_ab1359306de43320f9557c797b1c4be5.jpg",
    "Screenshot_2026-09-16-08-19-45-19_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-10-43-42-96_32e7beda8da1fa8389be5dce364794fd.jpg",
    "Screenshot_2026-09-16-07-54-19-30_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-09-33-24-55_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-10-06-10-49_c3bd873ac40912b22301e65fdd86240b.jpg",
    "Screenshot_2026-09-16-10-39-40-40_32e7beda8da1fa8389be5dce364794fd.jpg",
    "Screenshot_2026-09-16-09-30-06-56_55e506f102462ce21b7506b424cc605d.jpg",
    "Screenshot_2026-09-16-13-06-27-50_32e7beda8da1fa8389be5dce364794fd.jpg",
]
ANCHOR_IDS = {
    "Screenshot_2026-09-16-07-54-19-30_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-08-15-58-75_578e3f889bea2c31a4a6315c34a0bbe7.jpg",
    "Screenshot_2026-09-16-10-43-42-96_32e7beda8da1fa8389be5dce364794fd.jpg",
}
rows = {}
for line in open(f"{G2}/run-coded-r63.jsonl"):
    r = json.loads(line)
    rows[r["shot_id"]] = r
assert len(rows) == 593
enr = [rows[s] for s in ENRICHED_18]
raw_flagged = [r for r in enr if r["raw_dark_pattern"]]
final_flagged = [r for r in enr if r["dark_pattern"]]
anchors_clean = sum(1 for s in ANCHOR_IDS if s in rows and not rows[s]["dark_pattern"])
reg = {
    "step": "r63-instrument-regression",
    "derived": "deterministically re-derived from the 593-row checkpoint after reset #10",
    "original_ledger_record": "issue #66 comment 5839110973 (reset #8 relaunch record)",
    "sample": "enriched DP sub-sample, 18 rows (ids fixed on the ledger, comment 5740198732)",
    "benchmarks": {"r62b_raw_flags": "7/18", "r62b_post_adjudication": "4/18",
                   "skeptic_d6_blind": "3/18 YES", "acceptance_band_raw": "5-9"},
    "results": {
        "coded": len(enr),
        "raw_flags": f"{len(raw_flagged)}/18",
        "post_adjudication": f"{len(final_flagged)}/18",
        "anchor_rows_clean": f"{anchors_clean}/3",
        "raw_tag_mix": dict(Counter(fl["tag"] for r in enr for fl in r["raw_dark_pattern"])),
        "verdict": "PASS" if 5 <= len(raw_flagged) <= 9 else "OUT-OF-BAND",
    },
    "ts": datetime.datetime.now(datetime.UTC).isoformat(),
}
json.dump(reg, open(f"{G2}/regression-r63.json", "w"), indent=2)
print(f"regression-r63.json: raw {len(raw_flagged)}/18, final {len(final_flagged)}/18, "
      f"anchors {anchors_clean}/3 — {reg['results']['verdict']}")

# ---- 3. read-out ----
r = subprocess.run(["python3", f"{BASE}/scripts/r63_readout.py"],
                   capture_output=True, text=True)
assert r.returncode == 0, r.stderr[-400:]
open(f"{G2}/readout-r63.md", "w").write(r.stdout)
print(f"readout-r63.md: {len(r.stdout.splitlines())} lines regenerated")
