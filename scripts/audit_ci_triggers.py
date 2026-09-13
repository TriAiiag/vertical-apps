#!/usr/bin/env python3
"""CI trigger/consumption audit — the receipt generator for the
minute-reduction change (quota outage postmortem, 2026-09-13).

Context: the org exhausted its free GitHub Actions minutes mid-#44 audit
(all workflows repo-wide failing at runner allocation). Postmortem burn
decomposition (API run history, 2026-09-12→13):

  1. eval.yml double-fire — `push` on [main, feat/*, fix/*] PLUS
     `pull_request` on main: every branch push with an open PR ran the
     Python+Node eval suite twice.
  2. ci.yml (4 parallel jobs) fired on EVERY push/PR with no path filter —
     including docs-only changes (register/runbook/threshold edits).
  3. eval / merge-integrity / db-drift-monitor lacked `concurrency` —
     superseded runs billed to completion.
  4. cron-scheduler: the M-1 heartbeat fails LOUD against dormant
     production (M-2 vendor-blocked, no deploy yet) — ~1 min/run of pure
     alert noise, no owner kill switch.

This script asserts the shipped fixes and stays as a drift guard:

  A1  No double-fire: any workflow with a pull_request trigger must scope
      push.branches to main only.
  A2  Every pull_request-triggered workflow declares a concurrency block.
  A3  ci.yml ignores docs-only paths on BOTH push and pull_request.
  A4  cron-scheduler's invoke job carries the owner kill switch
      (vars.CRON_SCHEDULER_ENABLED != 'false').

Usage: python3 scripts/audit_ci_triggers.py   (exit 0 = all invariants hold)
"""

import sys
from pathlib import Path

try:
    import yaml
except ImportError:
    print("PyYAML required: pip install pyyaml", file=sys.stderr)
    sys.exit(2)

WF_DIR = Path(__file__).resolve().parent.parent / ".github" / "workflows"


def load_all():
    docs = {}
    for f in sorted(WF_DIR.glob("*.yml")):
        with open(f) as fh:
            docs[f.name] = yaml.safe_load(fh)
    return docs


def on_key(doc):
    """`on:` parses to boolean True key in PyYAML 1.1."""
    return doc.get("on") or doc.get(True) or {}


def main():
    docs = load_all()
    failures = []

    print(f"{'workflow':26} {'event':14} detail")
    print("-" * 78)

    for name, doc in sorted(docs.items()):
        on = on_key(doc)
        has_pr = "pull_request" in on
        push = on.get("push") or {}
        push_branches = push.get("branches") if isinstance(push, dict) else None
        for event, spec in sorted(on.items()):
            detail = ""
            if isinstance(spec, dict):
                if "branches" in spec:
                    detail += f"branches={spec['branches']} "
                if "paths" in spec:
                    detail += f"paths={len(spec['paths'])} entries "
                if "paths-ignore" in spec:
                    detail += f"paths-ignore={len(spec['paths-ignore'])} entries "
            print(f"{name:26} {event:14} {detail}")

        # A1 — double-fire guard
        if has_pr and push_branches and any(b != "main" for b in push_branches):
            failures.append(
                f"A1 {name}: push.branches={push_branches} with pull_request "
                f"trigger — every branch push with an open PR runs twice"
            )

        # A2 — concurrency guard
        if has_pr and "concurrency" not in doc:
            failures.append(f"A2 {name}: pull_request trigger without concurrency block")

    # A3 — ci.yml docs-only path-ignore
    ci = on_key(docs.get("ci.yml", {}))
    for event in ("push", "pull_request"):
        spec = ci.get(event) or {}
        ignores = spec.get("paths-ignore") if isinstance(spec, dict) else None
        if not ignores or "**/*.md" not in ignores or "docs/**" not in ignores:
            failures.append(
                f"A3 ci.yml: {event} missing paths-ignore for docs/** and **/*.md"
            )

    # A4 — cron-scheduler owner kill switch
    sched = docs.get("cron-scheduler.yml", {}).get("jobs", {}).get("invoke", {})
    if "CRON_SCHEDULER_ENABLED" not in str(sched.get("if", "")):
        failures.append(
            "A4 cron-scheduler.yml: invoke job lacks the "
            "vars.CRON_SCHEDULER_ENABLED kill switch"
        )

    print("-" * 78)
    if failures:
        print("FAILURES:")
        for f in failures:
            print(f"  ✗ {f}")
        sys.exit(1)
    print("A1-A4 invariants hold. No double-fire, concurrency complete, "
          "docs-only CI skip active, scheduler kill switch present.")


if __name__ == "__main__":
    main()
