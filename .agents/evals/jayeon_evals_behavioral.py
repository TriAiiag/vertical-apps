#!/usr/bin/env python3
"""Run behavioral cases and report their evidence separately from gate acceptance.

JAYEON_SKIP_SERVER=1 selects the no-HTTP profile. Its listed HTTP cases
remain skipped in the report. Every other selected case must pass.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path

from jayeon_evals import EvalResult
from pytest_behavioral_report import PROFILE_SKIP_REASON

_REPO_ROOT = Path(os.environ.get("JAYEON_REPO_ROOT", Path(__file__).resolve().parents[2])).resolve()
_BEHAVIORAL_DIR = _REPO_ROOT / ".agents" / "evals" / "behavioral"
_REPORTER = Path(__file__).with_name("pytest_behavioral_report.py")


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

@dataclass
class BehavioralEvalResult(EvalResult):
    profile: str = "strict"
    verdict: str = "NOT-RUN"
    gate_passed: bool = False
    report: dict | None = None


def _read_report(path, pytest_exit, profile):
    report = json.loads(path.read_text(encoding="utf-8"))
    if (
        not isinstance(report, dict)
        or type(report.get("pytest_exit")) is not int
        or report["pytest_exit"] != pytest_exit
        or report.get("profile") != profile
    ):
        raise ValueError("profile or exit code does not match the pytest process")

    for key in ("collected", "selected", "deselected", "collection_issues"):
        values = report.get(key)
        if not isinstance(values, list) or any(not isinstance(value, str) for value in values):
            raise ValueError(f"invalid {key}")

    collected, selected, deselected = (
        report[key] for key in ("collected", "selected", "deselected")
    )
    cases = report.get("cases")
    if (
        set(collected) != set(selected + deselected)
        or len(set(collected)) != len(collected)
        or len(collected) != len(selected) + len(deselected)
        or not isinstance(cases, dict)
        or set(cases) != set(selected)
    ):
        raise ValueError("collected, selected and reported cases do not match")

    for case in cases.values():
        if not isinstance(case, dict) or any(
            type(case.get(key)) is not bool for key in ("ran", "excluded")
        ):
            raise ValueError("invalid case record")
        outcome = case.get("outcome")
        reason = case.get("reason")
        if outcome == "passed":
            if not case["ran"] or reason is not None:
                raise ValueError("inconsistent passing case")
        elif outcome not in ("failed", "error", "skipped", "not_run") or (
            not isinstance(reason, str) or not reason
        ):
            raise ValueError("case has no valid outcome and reason")
        if case["excluded"] and (
            profile != "no-http" or outcome != "skipped" or case["ran"]
            or reason != PROFILE_SKIP_REASON
        ):
            raise ValueError("inconsistent profile exclusion")

    return report


def _describe(report):
    cases = report["cases"].values()
    outcomes = Counter(case["outcome"] for case in cases)
    ran = sum(case["ran"] for case in cases)
    excluded = sum(case["excluded"] for case in cases)
    passed = outcomes["passed"]
    selected = len(report["selected"])
    evidence = (
        f"Collected: {len(report['collected'])}, Selected: {selected}, Ran: {ran}, "
        f"Passed: {passed}, Failed: {outcomes['failed']}, Skipped: {outcomes['skipped']}, "
        f"Errors: {outcomes['error']}, Incomplete: {outcomes['not_run']}, "
        f"Profile exclusions: {excluded}, Deselected: {len(report['deselected'])}, "
        f"Collection issues: {len(report['collection_issues'])}, Pytest exit: {report['pytest_exit']}"
    )
    if report["collection_issues"]:
        return "FAIL", False, "pytest reported a collection issue", evidence
    if not selected:
        return "NOT-RUN", False, "no selected cases", evidence
    if report["pytest_exit"] or outcomes["failed"] or outcomes["error"]:
        return "FAIL", False, "pytest exited unsuccessfully or a case failed or errored", evidence
    if passed == selected:
        return "PASS", True, "all selected cases passed", evidence
    if passed and passed + excluded == selected:
        return "NOT-RUN", True, "remaining cases were excluded by the no-HTTP profile", evidence
    return "NOT-RUN", False, "required case evidence is incomplete or skipped", evidence


def run_behavioral_eval(eval_key: str) -> BehavioralEvalResult:
    profile = "no-http" if os.environ.get("JAYEON_SKIP_SERVER") == "1" else "strict"
    config = BEHAVIORAL_EVALS.get(eval_key)
    name = f"behavioral_{eval_key}"
    if config is None:
        return BehavioralEvalResult(name, "Error", 0, "Unknown behavioral eval", profile=profile)

    category = config["category"]
    test_file = _BEHAVIORAL_DIR / "tests" / config["test_file"]
    if not test_file.is_file():
        return BehavioralEvalResult(
            name, category, 0, f"Test file not found: {test_file}", profile=profile,
        )

    # Pytest settings inherited from a developer shell must not silently change
    # which cases are run, or let a third-party plugin override their outcomes.
    env = dict(os.environ)
    env.pop("PYTEST_ADDOPTS", None)
    env.pop("PYTEST_PLUGINS", None)
    env.update(
        JAYEON_REPO_ROOT=str(_REPO_ROOT), PYTEST_DISABLE_PLUGIN_AUTOLOAD="1",
        PYTHONIOENCODING="utf-8",
    )
    try:
        with tempfile.TemporaryDirectory() as temporary:
            report_path = Path(temporary) / "pytest-report.json"
            cmd = [
                sys.executable, str(_REPORTER), str(report_path), profile, str(test_file),
                "--tb=short", "-v", "--no-header", "-p", "no:cacheprovider",
                "--rootdir", str(_REPO_ROOT), "-o", "addopts=",
            ]
            if os.name != "nt":
                cmd.extend(["-c", os.devnull])
            if env.get("JAYEON_INCLUDE_OPEN_FINDINGS") != "1":
                cmd.extend(["-m", "not open_finding"])
            process = subprocess.run(
                cmd, capture_output=True, encoding="utf-8", errors="replace",
                timeout=300, env=env, cwd=_REPO_ROOT,
            )
            try:
                report = _read_report(report_path, process.returncode, profile)
            except (OSError, ValueError) as exc:
                return BehavioralEvalResult(
                    name, category, 0, f"Missing or invalid pytest report: {exc}",
                    f"Pytest exit: {process.returncode}. {process.stderr.strip()[-300:]}",
                    profile=profile,
                )
    except subprocess.TimeoutExpired:
        return BehavioralEvalResult(
            name, category, 0, "Pytest timed out after 300 seconds", profile=profile,
        )
    except OSError as exc:
        return BehavioralEvalResult(
            name, category, 0, f"Could not execute pytest: {exc}", profile=profile,
        )

    verdict, gate_passed, explanation, evidence = _describe(report)
    return BehavioralEvalResult(
        name, category, int(verdict == "PASS"), explanation, evidence,
        profile=profile, verdict=verdict, gate_passed=gate_passed, report=report,
    )


def print_behavioral_eval(result: BehavioralEvalResult):
    gate = "PASS" if result.gate_passed else "FAIL"
    print(f"[{result.verdict}] [{result.category}] {result.name} ({result.profile} gate: {gate})")
    print(f"  {result.explanation}. {result.evidence}")
    if result.report is not None:
        for issue in result.report["collection_issues"]:
            print(f"  COLLECTION: {issue}")
        for nodeid, case in result.report["cases"].items():
            if case["outcome"] != "passed":
                print(f"  {case['outcome'].upper()} {nodeid}: {case['reason']}")
        for nodeid in result.report["deselected"]:
            print(f"  DESELECTED {nodeid}")


def run_all_behavioral_evals() -> list[BehavioralEvalResult]:
    results = []
    for key in BEHAVIORAL_EVALS:
        result = run_behavioral_eval(key)
        print_behavioral_eval(result)
        results.append(result)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="write case-level JSON evidence")
    args = parser.parse_args()

    results = run_all_behavioral_evals()
    passed = sum(result.score for result in results)
    accepted = sum(result.gate_passed for result in results)
    not_run = sum(result.verdict == "NOT-RUN" for result in results)
    print(f"BEHAVIORAL EVAL SCORE: {passed}/{len(results)} passed ({not_run} NOT-RUN groups)")
    print(f"BEHAVIORAL PROFILE GATE: {accepted}/{len(results)} accepted ({results[0].profile})")
    if args.report:
        args.report.write_text(json.dumps([asdict(result) for result in results], indent=2),
                               encoding="utf-8")
    return 0 if accepted == len(results) else 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main())
