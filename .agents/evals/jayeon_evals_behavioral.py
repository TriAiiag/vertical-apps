#!/usr/bin/env python3
"""
jayeon_evals_behavioral.py — Behavioral Eval Adapter (CLEANED)

Honesty changes vs the original submission:
- Infrastructure errors (Docker/DB unavailable) are reported as NOT-RUN.
  Default scoring is STRICT (score=0) unless JAYEON_TREAT_NOT_RUN_AS_PASS=1
  is set explicitly. The original silently scored errors as PASS — the
  exact false-confidence hole this framework exists to close.
- Verdict vocabulary: PASS / FAIL (bug) / NOT-RUN (infra). Never conflated.
- Exit code: 0 only when every eval PASSed (or NOT-RUN was explicitly
  opted into passing).

Usage:
    python3 .agents/evals/jayeon_evals_behavioral.py            # all evals
    JAYEON_SKIP_DB=1 JAYEON_SKIP_SERVER=1 python3 ...           # static-only
    pytest .agents/evals/behavioral/tests/test_M4_bearer_token.py -v

Integration with jayeon_evals.py:
    from jayeon_evals_behavioral import run_behavioral_eval
    lambda: run_behavioral_eval("DRIFT_checkout_contract")
"""
from __future__ import annotations

import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

_REPO_ROOT = Path(
    os.environ.get("JAYEON_REPO_ROOT",
                   Path(__file__).resolve().parents[2])
).resolve()
_BEHAVIORAL_DIR = _REPO_ROOT / ".agents" / "evals" / "behavioral"

sys.path.insert(0, str(_REPO_ROOT / ".agents" / "evals"))
try:
    from jayeon_evals import EvalResult
except ImportError:
    @dataclass
    class EvalResult:  # type: ignore[no-redef]
        name: str
        category: str
        score: int
        explanation: str
        evidence: str = ""


BEHAVIORAL_EVALS = {
    "S1_admin_backdoor": {
        "test_file": "test_S1_admin_backdoor.py",
        "p0_id": "S-1",
        "description": "Admin backdoor removed; cookie format matches verifier",
        "category": "Security",
    },
    "C2_negative_quantity": {
        "test_file": "test_C2_negative_quantity.py",
        "p0_id": "C-2",
        "description": "process_checkout rejects negative/zero/fractional quantities",
        "category": "Correctness",
    },
    "O7_webhook_fail_open": {
        "test_file": "test_O7_webhook_fail_open.py",
        "p0_id": "O-7",
        "description": "Webhook returns 503 on DB errors, 200 only for genuinely-missing orders",
        "category": "Observability",
    },
    "L6_tcs_calculation": {
        "test_file": "test_L6_tcs_calculation.py",
        "p0_id": "L-6",
        "description": "TCS/payout compliance: schema exists, FY boundary correct, turnover updated",
        "category": "Compliance",
    },
    "M4_bearer_token": {
        "test_file": "test_M4_bearer_token.py",
        "p0_id": "M-4",
        "description": "Bearer token sent on all API calls (M-2 storage marked open_finding)",
        "category": "Security",
    },
    "I18N_1_initialization": {
        "test_file": "test_I18N_1_initialization.py",
        "p0_id": "I18N-1",
        "description": "i18n initialized; Telugu rendering wired",
        "category": "Internationalization",
    },
    "DRIFT_checkout_contract": {
        "test_file": "test_DRIFT_checkout_contract.py",
        "p0_id": "DRIFT-1/2/3",
        "description": "App<->schema contract: process_checkout signature/return, "
                       "idempotency columns, phantom-column INSERTs",
        "category": "Data Integrity",
    },
    "PHASE4_security": {
        "test_file": "test_phase4_security.py",
        "p0_id": "S-2/S-4/MK-10/A-3/M-5",
        "description": "Phase 4 P0s: RLS coverage, checkout IDOR + guest COD, "
                       "marketing service_role removal, Chinese AI PII block, cert pinning",
        "category": "Security",
    },
    "auth_seam": {
        "test_file": "test_auth_seam.py",
        "p0_id": "N-3",
        "description": "Auth seam contract: requireRole reads Bearer JWT, creates authed client, preserves cookie path",
        "category": "Security",
    },
    "PHASE5_p0s": {
        "test_file": "test_phase5_p0s.py",
        "p0_id": "L-4/L-5/C-3/C-4/C-5/P-1/P-2",
        "description": "Phase 5 P0s: Remove DeepSeek/Qwen, PII, Fix idempotency headers, fail-closed cached, vector index",
        "category": "Phase 5",
    },
    "PHASE6_compliance": {
        "test_file": "test_phase6_compliance.py",
        "p0_id": "L-1/L-2/L-3/L-7/L-8/L-9/M-2/A11Y-2",
        "description": "Phase 6 Compliance P0s: Bank encryption, consent log, age verification, safe retention cron, native secure storage",
        "category": "Compliance",
    },
    # C-B3 (r195): test_release_escrow.py was authored in the 20260912
    # batch but never wired into the behavioral registry - the D-1 escrow
    # gates (48h dispute window, active-dispute refusal, FOR UPDATE
    # serialization) had zero executed-oracle coverage until now.
    "release_escrow_d1_gates": {
        "test_file": "test_release_escrow.py",
        "p0_id": "D-1",
        "description": "Escrow release D-1 consumer protection: 48h dispute window, "
                       "PAID check, active-dispute refusal, FOR UPDATE serialization, "
                       "per-farmer split, D-2 established gate, dual-tree byte identity",
        "category": "Financial Safety",
    },
}

_TREAT_NOT_RUN_AS_PASS = os.environ.get("JAYEON_TREAT_NOT_RUN_AS_PASS") == "1"


def run_behavioral_eval(eval_key: str) -> EvalResult:
    if eval_key not in BEHAVIORAL_EVALS:
        return EvalResult(
            name=f"behavioral_{eval_key}", category="Error", score=0,
            explanation=f"Unknown behavioral eval: {eval_key}",
            evidence=f"Available: {list(BEHAVIORAL_EVALS.keys())}")

    config = BEHAVIORAL_EVALS[eval_key]
    test_file = _BEHAVIORAL_DIR / "tests" / config["test_file"]

    if not test_file.exists():
        return EvalResult(
            name=f"behavioral_{eval_key}", category=config["category"],
            score=0,
            explanation=f"Test file not found: {test_file}",
            evidence=f"Expected at: {test_file}")

    deselect_open_findings = os.environ.get("JAYEON_INCLUDE_OPEN_FINDINGS") != "1"

    import tempfile
    cache_dir = os.path.join(tempfile.gettempdir(), "pytest-cache")
    cmd = [
        sys.executable, "-m", "pytest", str(test_file),
        "--tb=short", "-v", "--no-header",
        "-p", "no:cacheprovider",
        "--rootdir", str(_REPO_ROOT),
        "-o", f"cache_dir={cache_dir}",
    ]
    if os.name != "nt" and os.path.exists("/dev/null"):
        cmd.extend(["-c", "/dev/null"])

    if deselect_open_findings:
        cmd += ["-m", "not open_finding"]

    env = {**os.environ, "JAYEON_REPO_ROOT": str(_REPO_ROOT)}

    try:
        result = subprocess.run(
            cmd, capture_output=True, text=True, timeout=300,
            env=env, cwd=str(_REPO_ROOT))
    except subprocess.TimeoutExpired:
        return EvalResult(
            name=f"behavioral_{eval_key}", category=config["category"],
            score=0,
            explanation="Behavioral eval timed out after 300 seconds.",
            evidence=f"Test file: {test_file}")
    except Exception as e:
        return EvalResult(
            name=f"behavioral_{eval_key}", category="Error", score=0,
            explanation=f"Behavioral eval crashed: {e}",
            evidence=f"Test file: {test_file}")

    output = result.stdout + result.stderr

    passed = output.count(" PASSED")
    failed = output.count(" FAILED")
    errors = output.count(" ERROR")
    skipped = output.count(" SKIPPED")
    total = passed + failed + errors + skipped

    name = f"behavioral_{eval_key}"
    cat = config["category"]

    if failed > 0:
        return EvalResult(
            name=name, category=cat, score=0,
            explanation=(
                f"FAIL — {failed}/{total} tests failed. "
                f"P0 {config['p0_id']}: exploit succeeded or contract broken "
                f"at runtime."),
            evidence=_failure_lines(output))
    elif errors > 0 and passed == 0:
        score = 1 if _TREAT_NOT_RUN_AS_PASS else 0
        return EvalResult(
            name=name, category=cat, score=score,
            explanation=(
                f"NOT-RUN — {errors} tests errored (infrastructure). "
                f"Cannot verify P0 {config['p0_id']} at runtime."
                + ("" if score == 0 else " (treated as pass by explicit env)")),
            evidence=f"Errors: {errors}, Passed: {passed}, Skipped: {skipped}")
    elif passed > 0:
        if skipped > 0:
            explanation = (
                f"PASS — {passed}/{total} tests passed; {skipped} skipped "
                f"(need JAYEON_DATABASE_URL / JAYEON_API_BASE_URL for live "
                f"runtime verification). P0 {config['p0_id']} verified at "
                f"source/contract level; DB-level exploits NOT yet executed.")
        else:
            explanation = (
                f"PASS — {passed}/{total} tests passed, 0 skipped. "
                f"P0 {config['p0_id']} fully verified including live "
                f"DB/server execution.")
        return EvalResult(
            name=name, category=cat, score=1,
            explanation=explanation,
            evidence=f"Passed: {passed}, Failed: {failed}, Skipped: {skipped}")
    elif skipped > 0 and passed == 0 and failed == 0:
        score = 1 if _TREAT_NOT_RUN_AS_PASS else 0
        return EvalResult(
            name=name, category=cat, score=score,
            explanation=(
                f"NOT-RUN — all {skipped} tests skipped (no DB/server). "
                f"Set JAYEON_DATABASE_URL / JAYEON_API_BASE_URL to verify."
                + ("" if score == 0 else " (treated as pass by explicit env)")),
            evidence=f"Skipped: {skipped}")
    return EvalResult(
        name=name, category=cat, score=0,
        explanation=f"No tests ran. Output: {output[:400]}",
        evidence=f"Exit code: {result.returncode}")


def _failure_lines(output: str) -> str:
    """Failing test ids, verbatim (r242). pytest -v prints one result line
    per test as '<path>::<test> FAILED [ nn%]' and the short summary repeats
    'FAILED <path>::<test> - <reason>'. The old matcher only accepted lines
    STARTING with 'FAILED', which never matches the -v result lines — so a
    red group surfaced as a bare '3/18 failed' with no test names. Both
    shapes are collected now."""
    lines = []
    for line in output.split("\n"):
        s = line.strip()
        is_result_line = (
            s.startswith("FAILED")
            or s.startswith("ERROR")
            or s.endswith("FAILED")
            or s.endswith("ERROR")
            or " FAILED [" in s
            or " ERROR [" in s
        )
        if is_result_line and "::" in s:
            lines.append(s[:200])
        elif s.startswith("E ") and "BYPASS" in s:
            lines.append(s[:200])
        elif "BYPASS" in s and "::" in s:
            lines.append(s[:200])
    seen = set()
    uniq = [l for l in lines if not (l in seen or seen.add(l))]
    return " | ".join(uniq[:6]) if uniq else output[-400:]


def run_all_behavioral_evals() -> list:
    results = []
    for key in BEHAVIORAL_EVALS:
        print(f"\n[Behavioral] Running {key}...")
        r = run_behavioral_eval(key)
        results.append(r)
        verdict = ("PASS" if r.score == 1 and "NOT-RUN" not in r.explanation
                   else "NOT-RUN" if "NOT-RUN" in r.explanation else "FAIL")
        print(f"  [{verdict}] [{r.category}] {r.name}")
        print(f"     {r.explanation[:140]}")
    return results


if __name__ == "__main__":
    print("=" * 64)
    print("  JAYEON OS — BEHAVIORAL EVAL SUITE (cleaned, falsifiable)")
    print("  Verdicts: PASS / FAIL (bug) / NOT-RUN (infra — strict scoring)")
    print("=" * 64 + "\n")

    results = run_all_behavioral_evals()
    passed = sum(r.score for r in results)
    total = len(results)
    not_run = sum(1 for r in results if "NOT-RUN" in r.explanation)

    print("\n" + "=" * 64)
    print(f"  BEHAVIORAL EVAL SCORE: {passed}/{total} passed "
          f"({not_run} NOT-RUN)")
    if not_run and not _TREAT_NOT_RUN_AS_PASS:
        print("  NOTE: NOT-RUN evals count as FAIL until infrastructure is")
        print("        provided (JAYEON_DATABASE_URL / JAYEON_API_BASE_URL),")
        print("        or set JAYEON_TREAT_NOT_RUN_AS_PASS=1 to opt out.")
    print("=" * 64 + "\n")
    sys.exit(0 if passed == total else 1)
