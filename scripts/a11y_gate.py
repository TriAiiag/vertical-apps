#!/usr/bin/env python3
"""Accessibility gate verdict evaluator (r223 lane hardening, #103).

History: every a11y "success" this repo ever printed was vacuous — the eslint
job ran jsx-a11y at "warn" severity behind `|| true`, and the axe job wrapped
its own assertions in try/catch that swallowed failures, so unreachable pages
and critical violations both PASSED unconditionally. This evaluator makes the
runtime verdict explicit and fail-closed:

  - missing/empty results dir    -> exit 1 (vacuity tripwire)
  - page HTTP status >= 400      -> exit 1 (page unreachable, scan incomplete)
  - critical/serious violations  -> exit 1 unless acknowledged in baseline
  - acknowledged violations      -> ::warning (tracked, must shrink, never grow)
  - moderate/minor violations    -> ::warning (ratchet candidates)

Baseline: apps/os-gateway/tests/a11y/a11y-baseline.json — entries keyed by
rule id + impact, each carrying a justification. Adding a baseline entry
requires chair review; removing one is always allowed.

Static mode (`--static`): evaluates the eslint jsx-a11y JSON output against
apps/os-gateway/tests/a11y/a11y-static-baseline.json — entries keyed by
file + rule id. Only jsx-a11y/* rules are judged (the general lint lane
owns the rest). Any NEW jsx-a11y finding blocks; baseline entries warn.
This is the sql-ratchet pattern: nothing new gets in, the baseline must
shrink, never grow.

Run from the repo root after the scans have written their results.
"""
import json
import sys
from pathlib import Path

RESULTS_DIR = Path("apps/os-gateway/tests/a11y/results")
BASELINE_FILE = Path("apps/os-gateway/tests/a11y/a11y-baseline.json")
STATIC_RESULTS = Path("apps/os-gateway/a11y-static-results.json")
STATIC_BASELINE = Path("apps/os-gateway/tests/a11y/a11y-static-baseline.json")
BLOCKING_IMPACTS = {"critical", "serious"}


def static_mode() -> None:
    if not STATIC_RESULTS.is_file():
        print(
            "::error::No eslint results file — the static scan certified "
            "nothing (vacuity tripwire). Failing closed."
        )
        sys.exit(1)

    try:
        results = json.loads(STATIC_RESULTS.read_text())
    except json.JSONDecodeError as exc:
        print(f"::error::Malformed eslint results ({exc}). Failing closed.")
        sys.exit(1)

    findings = []
    for f in results:
        for m in f.get("messages", []):
            if (m.get("ruleId") or "").startswith("jsx-a11y/"):
                findings.append((f.get("filePath", "?"), m))

    if not results:
        # eslint wrote an empty file list — the scan certified nothing.
        print("::error::eslint scanned zero files. Failing closed.")
        sys.exit(1)

    baseline = {}
    if STATIC_BASELINE.is_file():
        try:
            for e in json.loads(STATIC_BASELINE.read_text()):
                baseline[(e["file"], e["rule"])] = e.get("justification", "")
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            print(f"::error::Malformed static baseline ({exc}). Failing closed.")
            sys.exit(1)

    new_findings, acknowledged = [], []
    for path, m in findings:
        rel = path.split("os-gateway/")[-1]
        rule = m.get("ruleId")
        if (rel, rule) in baseline:
            acknowledged.append((rel, m))
        else:
            new_findings.append((rel, m))

    for rel, m in acknowledged:
        print(
            f"::warning::{rel}:{m.get('line')} [{m.get('ruleId')}] "
            "ACKNOWLEDGED in static baseline — must shrink, never grow."
        )

    if new_findings:
        print(
            f"::error::{len(new_findings)} NEW jsx-a11y findings — merge "
            "blocked. Fix them or add a justified baseline entry (chair "
            "review required)."
        )
        for rel, m in new_findings[:25]:
            print(f"::error::{rel}:{m.get('line')}:{m.get('column')} [{m.get('ruleId')}] {m.get('message', '')[:120]}")
        sys.exit(1)

    print(
        f"Static scan: {len(results)} files, {len(findings)} jsx-a11y "
        f"findings ({len(acknowledged)} acknowledged in baseline). "
        "No NEW findings. Gate green."
    )


def main() -> None:
    if "--static" in sys.argv:
        static_mode()
        return
    if not RESULTS_DIR.is_dir() or not any(RESULTS_DIR.glob("*.json")):
        print(
            "::error::No axe results found — the scan certified nothing "
            "(vacuity tripwire). Failing closed."
        )
        sys.exit(1)

    baseline: set = set()
    if BASELINE_FILE.is_file():
        try:
            entries = json.loads(BASELINE_FILE.read_text())
            baseline = {f"{e['id']}::{e['impact']}" for e in entries}
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            print(f"::error::Malformed a11y baseline ({exc}). Failing closed.")
            sys.exit(1)

    files = sorted(RESULTS_DIR.glob("*.json"))
    new_blocking = []
    acknowledged = []
    warn_counts: dict = {}
    pages = 0

    for f in files:
        d = json.loads(f.read_text())
        pages += 1

        status = d.get("status")
        if isinstance(status, int) and status >= 400:
            print(
                f"::error::{d.get('route')}: HTTP {status} — page unreachable, "
                "scan incomplete. Failing closed."
            )
            sys.exit(1)

        for v in d.get("violations", []):
            impact = v.get("impact") or "unknown"
            key = f"{v.get('id')}::{impact}"
            if impact in BLOCKING_IMPACTS and key not in baseline:
                new_blocking.append((d.get("route"), v))
            elif impact in BLOCKING_IMPACTS:
                acknowledged.append((d.get("route"), v))
            else:
                warn_counts[impact] = warn_counts.get(impact, 0) + 1
                print(
                    f"::warning::{d.get('route')}: [{v.get('id')}] "
                    f"impact={impact} — {v.get('help')} ({v.get('nodes')} nodes)"
                )

    for route, v in acknowledged:
        print(
            f"::warning::{route}: [{v.get('id')}] impact={v.get('impact')} "
            "ACKNOWLEDGED in baseline — must shrink, never grow."
        )

    if new_blocking:
        print(
            f"::error::{len(new_blocking)} NEW critical/serious accessibility "
            "violations — merge blocked. Fix them or add a justified baseline "
            "entry (chair review required)."
        )
        for route, v in new_blocking[:20]:
            sel = "; ".join((v.get("selectors") or [])[:2])
            print(
                f"::error::{route}: [{v.get('id')}] {v.get('help')} — {sel}"
            )
        sys.exit(1)

    print(
        f"Axe scanned {pages} pages. New blocking violations: 0. "
        f"Acknowledged (baseline): {len(acknowledged)}. "
        f"Non-blocking by impact: {warn_counts or 'none'}. Gate green."
    )


if __name__ == "__main__":
    main()
