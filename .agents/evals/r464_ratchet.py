#!/usr/bin/env python3
"""
r464_ratchet.py — R465-A D6: red-first MONOTONIC ratchet gate for the R464
Z test-only oracle (draft PR #189).

Owner authorization: #189/7098101870 (D6) and #144/7098122767 — a
separately named CI gate, NOT a registration of the raw known-red pytest
files into the blocking BEHAVIORAL_EVALS registry. The raw pytest files
stay un-xfailed and runnable by humans; this runner is the acceptance
gate that knows the expected verdict of every source-axis test.

Gate semantics (monotonic ratchet):
  * every EXPECTED_GREEN_ON_MAIN test must PASS — a failure is a
    regression (FAIL).
  * every EXPECTED_RED_ON_MAIN test must FAIL with ITS EXPECTED
    assertion: an AssertionError whose message carries the oracle's RED
    marker ("(RED)" / "RED:"). A red test failing via infrastructure,
    parse errors, unexpected exceptions or fixture absence is FAIL, not
    KNOWN-RED. A red test that PASSES is an UNEXPECTED GREEN: in strict
    mode (CI default) the gate FAILS and demands the same-commit one-way
    manifest move RED->GREEN (the manifest may only shrink its RED set,
    never silently re-expand).
  * the manifest self-consistency test and the pure-logic F6 gate
    controls (test_oa_n2_*) are required PASS.
  * SQL/HTTP axes and SQL-dependent negative controls are NOT executed
    without their fail-closed environment gates and are reported as
    NOT-RUN in the ledger — never counted as coverage and never silently
    skipped.
  * a known-red acceptance gate is NOT "security fully passing": the
    KNOWN-RED count is displayed next to the gate verdict.

Usage:
    python3 .agents/evals/r464_ratchet.py            # strict gate (CI)
    R464_RATCHET_REPORT_ONLY=1 python3 ...           # combined-tree
    analysis: unexpected greens become loud
    PENDING-PROMOTION entries instead of gate
    failures (the promotion is still required before
    the promoting change merges into this branch).
"""
from __future__ import annotations

import ast
import importlib.util
import os
import re
import subprocess
import sys

_REPO_ROOT = os.path.abspath(
    os.environ.get(
        "JAYEON_REPO_ROOT",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."),
    )
)
_TESTS_DIR = os.path.join(_REPO_ROOT, ".agents", "evals", "behavioral", "tests")

SOURCE_MODULE = "test_r464_oracle_source.py"
NEGCTL_MODULE = "test_r464_negative_controls.py"
SQL_MODULE = "test_r464_oracle_sql.py"
HTTP_MODULE = "test_r464_oracle_http.py"

# SQL-dependent negative controls (require JAYEON_DB_DISPOSABLE=1).
SQL_NEGCTL_TESTS = (
    "test_oa_n1_permissive_policy_injection_detected",
    "test_oa_n3_incorrect_grant_flags_layer1",
    "test_oa_n4_forged_identity_detected",
    "test_oa_n5_service_role_phone_lookup_reproduced",
)
# Pure-logic F6 gate controls — required PASS everywhere.
PURE_LOGIC_CONTROLS = (
    "test_oa_n2_required_table_missing_fails_red",
    "test_oa_n2_extension_table_pg15_not_run_pg17_fail",
    "test_oa_n2_clean_environments_pass_gate",
)

RED_MARKER = re.compile(r"\(RED\)|RED:")
REPORT_ONLY = os.environ.get("R464_RATCHET_REPORT_ONLY") == "1"


def _load(module_name: str, filename: str):
    path = os.path.join(_TESTS_DIR, filename)
    spec = importlib.util.spec_from_file_location(module_name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _count_tests(filename: str) -> int:
    """AST-count top-level test functions (never imports/executes the
    module — the SQL module's pytest gate must not be bypassed)."""
    path = os.path.join(_TESTS_DIR, filename)
    tree = ast.parse(open(path, encoding="utf-8").read())
    return sum(
        1
        for n in tree.body
        if isinstance(n, ast.FunctionDef) and n.name.startswith("test_")
    )


def _tree_id() -> str:
    try:
        sha = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=_REPO_ROOT, capture_output=True, text=True, timeout=10,
        ).stdout.strip()
        dirty = bool(
            subprocess.run(
                ["git", "status", "--porcelain"],
                cwd=_REPO_ROOT, capture_output=True, text=True, timeout=10,
            ).stdout.strip()
        )
        return f"{sha[:12]}{' (dirty tree)' if dirty else ''}"
    except Exception:
        return "(git unavailable)"


def _first_line(msg: str) -> str:
    line = (msg or "").strip().splitlines()[0] if msg else ""
    return line[:110]


def main() -> int:
    source = _load("r464_source_under_test", SOURCE_MODULE)
    negctl = _load("r464_negctl_under_test", NEGCTL_MODULE)

    expected_red = set(source.EXPECTED_RED_ON_MAIN)
    expected_green = set(source.EXPECTED_GREEN_ON_MAIN)
    real_tests = {
        n for n in dir(source)
        if n.startswith("test_s") and callable(getattr(source, n))
    }

    verdicts = []  # (verdict, name, detail)
    promotions = []

    print("R464 RED-FIRST MONOTONIC RATCHET (R465-A D6 — #189/7098101870)")
    print(f"tree: {_tree_id()}")
    print(f"repo-root: {_REPO_ROOT}")
    print(f"mode: {'REPORT-ONLY (promotion demands listed, not failed)' if REPORT_ONLY else 'STRICT (CI default)'}")
    print()
    print(f"SOURCE AXIS — {SOURCE_MODULE}")

    for name in sorted(real_tests):
        fn = getattr(source, name)
        try:
            fn()
        except AssertionError as e:
            msg = str(e)
            if name in expected_red:
                if RED_MARKER.search(msg):
                    verdicts.append(("KNOWN-RED", name, _first_line(msg)))
                else:
                    verdicts.append((
                        "FAIL",
                        name,
                        f"red test failed WITHOUT the expected RED-marker "
                        f"assertion (infra/parse/census?): {_first_line(msg)}",
                    ))
            else:
                verdicts.append(("FAIL", name, f"green-pin regression: {_first_line(msg)}"))
        except Exception as e:  # noqa: BLE001 — classified, never hidden
            verdicts.append((
                "FAIL",
                name,
                f"unexpected {e.__class__.__name__} (infra, not an oracle "
                f"assertion): {_first_line(str(e))}",
            ))
        else:
            if name in expected_red:
                if REPORT_ONLY:
                    promotions.append(name)
                    verdicts.append((
                        "PENDING-PROMOTION",
                        name,
                        "expected RED on main but PASSES on this tree — "
                        "one-way RED->GREEN manifest move required in the "
                        "same commit as the change that fixed it",
                    ))
                else:
                    verdicts.append((
                        "FAIL",
                        name,
                        "UNEXPECTED GREEN: expected RED on main but PASSES "
                        "— same-commit one-way RED->GREEN manifest move "
                        "required (never silently accepted)",
                    ))
            else:
                verdicts.append(("PASS", name, ""))

    # Manifest self-consistency — required PASS.
    print()
    print("MANIFEST SELF-CONSISTENCY (required PASS)")
    try:
        source.test_manifest_matches_declared_tests()
        verdicts.append(("PASS", "test_manifest_matches_declared_tests", ""))
    except AssertionError as e:
        verdicts.append((
            "FAIL", "test_manifest_matches_declared_tests", _first_line(str(e)),
        ))
    except Exception as e:  # noqa: BLE001
        verdicts.append((
            "FAIL",
            "test_manifest_matches_declared_tests",
            f"unexpected {e.__class__.__name__}: {_first_line(str(e))}",
        ))

    # Pure-logic F6 gate controls — required PASS.
    print()
    print("F6 GATE LOGIC CONTROLS (pure logic, required PASS)")
    for name in PURE_LOGIC_CONTROLS:
        fn = getattr(negctl, name, None)
        if fn is None:
            verdicts.append(("FAIL", name, "control missing from module"))
            continue
        try:
            fn()
            verdicts.append(("PASS", name, ""))
        except AssertionError as e:
            verdicts.append(("FAIL", name, _first_line(str(e))))
        except Exception as e:  # noqa: BLE001
            verdicts.append((
                "FAIL", name,
                f"unexpected {e.__class__.__name__}: {_first_line(str(e))}",
            ))

    # Verdict table.
    print()
    print("VERDICTS")
    for verdict, name, detail in verdicts:
        tag = {
            "PASS": "PASS       ",
            "KNOWN-RED": "KNOWN-RED  ",
            "FAIL": "FAIL       ",
            "PENDING-PROMOTION": "PROMOTE?   ",
        }[verdict]
        line = f"  {tag} {name}"
        if detail:
            line += f"\n             -> {detail}"
        print(line)

    # NOT-RUN ledger (never counted as coverage).
    sql_n = _count_tests(SQL_MODULE)
    http_n = _count_tests(HTTP_MODULE)
    not_run = [
        (
            f"{SQL_MODULE}: {sql_n} tests",
            "JAYEON_DB_DISPOSABLE != 1 — no registered disposable DB "
            "(never staging/production); PG17 replay additionally gated "
            "on #169 containment",
        ),
        (
            f"{NEGCTL_MODULE}: {len(SQL_NEGCTL_TESTS)} SQL-dependent controls",
            "JAYEON_DB_DISPOSABLE != 1 — sensitivity controls need the "
            "disposable DB",
        ),
        (
            f"{HTTP_MODULE}: {http_n} tests",
            "no disposable seeded gateway (JAYEON_API_BASE_URL + fixture "
            "credential/token manifest, incl. JAYEON_TEST_GUEST_ORDER_ID) "
            "registered",
        ),
    ]
    print()
    print("NOT-RUN LEDGER (never counted as coverage)")
    for label, reason in not_run:
        print(f"  NOT-RUN   {label}")
        print(f"             -> {reason}")

    # Summary + gate.
    n_pass = sum(1 for v, _, _ in verdicts if v == "PASS")
    n_red = sum(1 for v, _, _ in verdicts if v == "KNOWN-RED")
    n_fail = sum(1 for v, _, _ in verdicts if v == "FAIL")
    n_promote = len(promotions)
    n_not_run = sql_n + http_n + len(SQL_NEGCTL_TESTS)
    undeclared = sorted(real_tests - expected_red - expected_green)

    print()
    print(
        f"SUMMARY: PASS={n_pass} KNOWN-RED={n_red} FAIL={n_fail} "
        f"PENDING-PROMOTION={n_promote} NOT-RUN={n_not_run}"
    )
    if undeclared:
        print(f"UNDECLARED TESTS (manifest drift): {undeclared}")
    if promotions:
        print(
            "PROMOTION DEMANDS (one-way RED->GREEN, same commit as the "
            f"fixing change): {sorted(promotions)}"
        )
    print(
        "NOTE: a known-red acceptance gate is NOT security fully passing — "
        f"{n_red} source-axis findings remain open on this tree."
    )

    gate_ok = n_fail == 0 and not undeclared and (REPORT_ONLY or n_promote == 0)
    print()
    print(f"RATCHET GATE: {'PASS' if gate_ok else 'FAIL'}")
    return 0 if gate_ok else 1


if __name__ == "__main__":
    sys.exit(main())
