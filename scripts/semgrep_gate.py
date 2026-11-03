#!/usr/bin/env python3
"""Semgrep gate verdict evaluator (r221 gate-integrity hardening, #103).

History: this lane previously scanned ZERO files on every run since adoption —
the workflow passed a phantom `shared-logic/` target, semgrep raised a fatal
SemgrepError, and `|| true` swallowed it while the job stayed green
(`paths.scanned: []` verified from run artifacts). This evaluator makes the
verdict explicit and fail-closed:

  - operational errors (level=error)        -> exit 1 (scan incomplete)
  - zero scanned paths                      -> exit 1 (vacuity tripwire)
  - ERROR-severity findings                 -> exit 1 (merge blocked)
  - parse warnings (level=warn)             -> ::warning annotations (blind spots)
  - WARNING/INFO findings                   -> ::warning annotations (visible, non-blocking)

Run from the repo root next to a semgrep-results.json produced by the workflow.
"""
import json
import sys

RESULTS_FILE = "semgrep-results.json"


def main() -> None:
    with open(RESULTS_FILE) as f:
        d = json.load(f)

    results = d.get("results", [])
    errors = d.get("errors", [])
    scanned = len(d.get("paths", {}).get("scanned", []))

    fatal = [e for e in errors if e.get("level") == "error"]
    if fatal:
        print("::error::Semgrep operational errors - scan incomplete. Failing closed.")
        for e in fatal[:10]:
            print("::error::" + str(e.get("message", ""))[:200])
        sys.exit(1)

    if scanned == 0:
        print(
            "::error::Semgrep scanned 0 paths - targets missing or all excluded. "
            "Failing closed (vacuity tripwire: a scan that scanned nothing "
            "certifies nothing)."
        )
        sys.exit(1)

    for e in [e for e in errors if e.get("level") == "warn"][:10]:
        print("::warning::Partial parse (scanner blind spot): " + str(e.get("message", ""))[:160])

    by_sev: dict = {}
    for r in results:
        sev = r.get("extra", {}).get("severity", "?")
        by_sev[sev] = by_sev.get(sev, 0) + 1
    print(f"Semgrep scanned {scanned} paths. Findings by severity: {by_sev or 'none'}")

    blocking = [r for r in results if r.get("extra", {}).get("severity") == "ERROR"]
    for r in results:
        if r.get("extra", {}).get("severity") != "ERROR":
            check = (r.get("check_id") or "").split(".")[-1]
            print(f"::warning::{r['path']}:{r['start']['line']} - [{check}]")

    if blocking:
        print(f"::error::{len(blocking)} ERROR-severity security findings - merge blocked.")
        for r in blocking[:20]:
            msg = str(r.get("extra", {}).get("message", ""))[:140]
            print(f"::error::{r['path']}:{r['start']['line']} - [{r.get('check_id')}] {msg}")
        sys.exit(1)

    print("No ERROR-severity findings. Gate green.")


if __name__ == "__main__":
    main()
