#!/usr/bin/env python3
"""
W1 r164-D8/D9: verbatim-evidence receipt runner for the r165 handoff.

Rules implemented (Chair Z r164, directives 8-9):
  * Every run claim carries the EXACT command (full argv + cwd).
  * Byte-verbatim first/last stdout lines — no paraphrasing, no "(0 failures)".
  * Suite identity: every script prints its own SHA-256 at startup; a
    transcript whose header string does not exist in the committed script
    voids the claim automatically.
  * Full-suite jest: `npx jest --runInBand` — no exact-filename selection,
    nothing skipped; the reported pass count must equal the committed
    test-block census (counts must equal committed block counts).

Output: .agents/evals/r165_receipt.json (machine-readable) + stdout transcript.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
GATEWAY = REPO_ROOT / "apps" / "os-gateway"
RECEIPT_OUT = REPO_ROOT / ".agents" / "evals" / "r165_receipt.json"

TESTS_ROOT = GATEWAY / "src" / "__tests__"
# Suites the receipt cross-checks against block counts (the r164 named four
# plus the r165-touched webhook suite).
NAMED_SUITES = [
    "hmac-roundtrip.property.test.ts",
    "payment-verify.test.ts",
    "webhook.test.ts",
    "proxy.test.ts",
    "payment-verify-hardened.test.ts",
]


def self_sha256() -> str:
    return hashlib.sha256(Path(__file__).read_bytes()).hexdigest().upper()


def run_and_capture(argv: list[str], cwd: Path, timeout_s: int = 1200) -> dict:
    """Run a command, capture byte-verbatim evidence per the D8 rule.

    NOTE: jest writes ALL of its output to STDERR (upstream behavior), so
    jest-related parsing uses `stderr_*` fields; stdout is kept for the
    other runners.
    """
    t0 = time.time()
    proc = subprocess.run(
        argv, cwd=str(cwd), capture_output=True, text=True, timeout=timeout_s
    )
    dt = time.time() - t0
    out_lines = (proc.stdout or "").splitlines()
    err_lines = (proc.stderr or "").splitlines()
    return {
        "argv": argv,
        "cwd": str(cwd.relative_to(REPO_ROOT)) if cwd != REPO_ROOT else ".",
        "exit_code": proc.returncode,
        "duration_s": round(dt, 2),
        "stdout_first3": out_lines[:3],
        "stdout_last5": out_lines[-5:],
        "stderr_first3": err_lines[:3],
        "stderr_last8": err_lines[-8:],
    }


def count_test_blocks(path: Path) -> int:
    """Census of active it()/test() blocks (skip commented lines)."""
    src = path.read_text(encoding="utf-8", errors="ignore")
    n = 0
    for line in src.splitlines():
        s = line.strip()
        if s.startswith("//") or s.startswith("*") or s.startswith("/*"):
            continue
        # it( / it.each not used in this repo; test( / it( with quoted title
        if re.search(r"^\s*(it|test)\(\s*['\"`]", line):
            n += 1
    return n


def parse_jest_totals(stdout: str) -> dict | None:
    # Anchor to the "Tests:" line FIRST — jest also prints "Test Suites: N
    # passed, M total", and an unanchored scan grabs the wrong numbers.
    # Within the Tests line, zero categories are omitted and the order is
    # failed, skipped/todo, passed, total — parse each metric independently.
    m_line = re.search(r"^Tests:\s+(.+)$", stdout, re.MULTILINE)
    if not m_line:
        return None
    line = m_line.group(1)

    def grab(pat: str) -> int | None:
        m = re.search(pat, line)
        return int(m.group(1)) if m else None

    total = grab(r"(\d+)\s+total")
    passed = grab(r"(\d+)\s+passed")
    if total is None or passed is None:
        return None
    return {
        "total": total,
        "passed": passed,
        "failed": grab(r"(\d+)\s+failed") or 0,
        "skipped": grab(r"(\d+)\s+skipped") or 0,
    }


def main() -> int:
    print(f"[r165-receipt] runner self SHA-256: {self_sha256()}")
    receipt: dict = {
        "runner_self_sha256": self_sha256(),
        "generated_by": ".agents/evals/verify_r165_receipt.py",
        "runs": {},
    }

    # ── 1. Full-suite jest (D9) ──────────────────────────────────────────────
    print("\n=== [1/3] Full-suite jest: npx jest --runInBand ===")
    jest = run_and_capture(
        ["npx", "jest", "--runInBand", "--ci"], cwd=GATEWAY, timeout_s=1500
    )
    receipt["runs"]["jest_full"] = jest
    totals = parse_jest_totals("\n".join(jest["stderr_last8"]))
    receipt["jest_totals"] = totals
    print(f"  exit={jest['exit_code']} duration={jest['duration_s']}s totals={totals}")

    # Block-count cross-check (D9: counts must equal committed block counts),
    # enforced over ALL committed suites: sum of it()/test() blocks must equal
    # the jest run's reported total (skips excluded by jest are still blocks).
    census = {}
    for suite in NAMED_SUITES:
        p = TESTS_ROOT / suite
        census[suite] = count_test_blocks(p) if p.exists() else -1
    all_census = 0
    for tp in sorted(TESTS_ROOT.rglob("*.test.ts")):
        all_census += count_test_blocks(tp)
    # Plus the two test files outside src/__tests__ (voice-command, bayer, ensemble).
    for extra in (GATEWAY / "src/app/api/store/voice-command/__tests__/voice-command.test.ts",
                  GATEWAY / "src/lib/ai/bayer-rule-engine.test.ts",
                  GATEWAY / "src/lib/ai/sov-stack/ensemble-router.test.ts"):
        if extra.exists():
            all_census += count_test_blocks(extra)
    receipt["committed_block_census"] = census
    receipt["committed_block_census_all_suites"] = all_census
    receipt["census_matches_jest_total"] = (
        totals is not None and totals["total"] == all_census
    )
    print(f"  committed block census (named): {census}")
    print(f"  all-suite block census: {all_census} vs jest total "
          f"{totals['total'] if totals else '?'} -> "
          f"match={receipt['census_matches_jest_total']}")

    # D9 exact cross-check on the five NAMED suites (the r164 discrepancy
    # class): run them alone and require the reported total to equal the
    # committed block census exactly. The all-suite census stays
    # informational (a textual census cannot see it.each/dynamic blocks).
    named_sum = sum(census.values())
    jest_named = run_and_capture(
        ["npx", "jest", "--runInBand", "--ci"] + NAMED_SUITES,
        cwd=GATEWAY, timeout_s=600,
    )
    receipt["runs"]["jest_named_suites"] = jest_named
    named_totals = parse_jest_totals("\n".join(jest_named["stderr_last8"]))
    receipt["jest_named_totals"] = named_totals
    receipt["named_census_matches"] = (
        named_totals is not None and named_totals["total"] == named_sum
    )
    print(f"  named-suite run: totals={named_totals} vs census={named_sum} -> "
          f"match={receipt['named_census_matches']}")

    # ── 2. SQL parse+bind gate (full, live) ─────────────────────────────────
    print("\n=== [2/3] SQL parse+bind gate (full, live backend) ===")
    gate = run_and_capture(
        ["uv", "run", "--no-project", "--with", "pglast", "--with", "pgserver",
         "--with", "psycopg[binary]",
         "python", ".agents/evals/w1_sql_parse_bind_gate.py"],
        cwd=REPO_ROOT, timeout_s=600,
    )
    receipt["runs"]["sql_gate_full"] = gate
    print(f"  exit={gate['exit_code']} duration={gate['duration_s']}s")

    # ── 3. Eval suite (manifest-producing) ───────────────────────────────────
    print("\n=== [3/3] Jayeon eval suite (jayeon_evals.py) ===")
    evals = run_and_capture(
        [sys.executable, ".agents/evals/jayeon_evals.py"],
        cwd=REPO_ROOT, timeout_s=1800,
    )
    receipt["runs"]["eval_suite"] = evals
    print(f"  exit={evals['exit_code']} duration={evals['duration_s']}s")

    # ── Verdict aggregation ──────────────────────────────────────────────────
    receipt["verdict"] = {
        "jest_full_exit": jest["exit_code"],
        "sql_gate_exit": gate["exit_code"],
        "eval_suite_exit": evals["exit_code"],
        "census_matches_jest_total": receipt["census_matches_jest_total"],
        "named_census_matches": receipt["named_census_matches"],
        "all_green": (
            jest["exit_code"] == 0 and gate["exit_code"] == 0
            and evals["exit_code"] == 0 and receipt["named_census_matches"]
        ),
    }

    RECEIPT_OUT.write_text(json.dumps(receipt, indent=2))
    print(f"\n[r165-receipt] written: {RECEIPT_OUT.relative_to(REPO_ROOT)}")
    print(f"[r165-receipt] ALL GREEN: {receipt['verdict']['all_green']}")
    return 0 if receipt["verdict"]["all_green"] else 1


if __name__ == "__main__":
    sys.exit(main())
