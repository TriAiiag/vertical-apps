#!/usr/bin/env python3
"""
W1 r168-E2 — BEHAVIORAL battery for the products-route cursor validation.
============================================================================

D8-a AMENDMENT COMPLIANT (r167 §5): every leg EXECUTES the committed regex
literals against fixtures whose expectations derive from RFC 4122/RFC 9562
(UUID ABNF) and ISO 8601 — never from the implementation's own bytes.

WHY THIS EXISTS (the r166/r167 P0): the previous probe
    "d2_uuidv7_ready": "[0-9a-f]{4}-[0-9a-f]{3}" in route
quoted the implementation's own (defective) bytes — a TEXT-PRESENCE
tautology that stayed green while the route rejected every standard UUID
cursor (group 3 `{3}` instead of `{4}`; 8-4-3-4-12 only; browse Load More
100% broken with a 400 loop that replaced the rendered grid). The suite
was invariant over the mutation class that CONTAINS that bug and EXCLUDES
its cure — pushing the fix alone would have read 97/98. This battery is
the standing oracle: it fails on the {3} mutation and passes the {4} fix
(discriminating both ways; chair-verified at r167 via
scripts/seatC_d2_behavioral_probe.py, the reference implementation).

WHAT IT DOES:
  1. Reads route.ts from the WORKING TREE (the same source of truth as
     every other eval; at commit time this equals the committed bytes).
  2. Extracts the UUID_REGEX and CURSOR_TS_FRACTION literals VERBATIM
     (no paraphrase; byte-exact via regex on the source text).
  3. Translates JS regex semantics to Python:
       /flags 'i'  ->  re.I
       anchored .test()  ->  re.fullmatch()   (Python's $ would also match
         before a trailing newline, JS $ does not — fullmatch removes that
         laxity)
       .exec() capture  ->  re.search() + group(1)
  4. Executes the fixture battery from fixtures/uuid_cursor_fixtures.json
     (out-of-band expectations, shared with the J3 jest lane).

WIRING:
  * jayeon_evals.py  — eval_w1_r165_hardening behavioral legs
    d2_uuid_regex_behavioral / d2_cursor_us_fidelity import this module.
  * .github/workflows/w1-gate.yml J2 — runs this file standalone;
    non-zero exit blocks the merge.

IF A FUTURE REFACTOR MOVES VALIDATION TO A LIBRARY (e.g. zod .uuid() at
the boundary — r167 §10 recommendation), this battery FAILS LOUD (literal
not found): update it consciously to execute the library's decision
function; never delete it silently.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
ROUTE_PATH = _REPO_ROOT / "apps" / "os-gateway" / "src" / "app" / "api" / "public" / "products" / "route.ts"
FIXTURES_PATH = Path(__file__).resolve().parent / "fixtures" / "uuid_cursor_fixtures.json"


def self_sha256() -> str:
    """D8 convention: the battery prints/pins its own SHA-256."""
    return hashlib.sha256(Path(__file__).read_bytes()).hexdigest().upper()


def _load_fixtures() -> dict:
    with open(FIXTURES_PATH, "r", encoding="utf-8") as fh:
        return json.load(fh)


def extract_regex_literal(source: str, const_name: str) -> tuple[str, str]:
    """Extract a `const NAME = /body/flags;` literal VERBATIM from source bytes.

    Returns (body, flags). Raises ValueError when the literal is absent —
    the battery must fail LOUD on refactor, never silently pass.
    """
    m = re.search(
        r"const\s+" + re.escape(const_name) + r"\s*=\s*/(.+?)/([a-z]*)\s*;",
        source,
    )
    if not m:
        raise ValueError(
            f"regex literal `const {const_name} = /.../;` not found in route.ts — "
            "validation was refactored? Update the battery consciously (see "
            "module docstring); do not delete it."
        )
    return m.group(1), m.group(2)


def _js_to_python(body: str, flags: str) -> re.Pattern:
    py_flags = 0
    if "i" in flags:
        py_flags |= re.I
    if set(flags) - {"i"}:
        raise ValueError(f"untranslatable JS regex flags {flags!r} (only /i handled)")
    return re.compile(body, py_flags)


def run_uuid_battery(route_source: str | None = None) -> tuple[bool, str]:
    """EXECUTE the committed UUID_REGEX against the RFC-4122 fixture battery.

    Returns (passed, evidence). Behavioral per D8-a: expectations come from
    the UUID ABNF (fixtures file), never from route.ts bytes.
    """
    route = route_source if route_source is not None else ROUTE_PATH.read_text(
        encoding="utf-8", errors="ignore")
    body, flags = extract_regex_literal(route, "UUID_REGEX")
    pattern = _js_to_python(body, flags)
    fixtures = _load_fixtures()["uuid_fixtures"]

    failures: list[str] = []
    for fx in fixtures:
        accepted = pattern.fullmatch(fx["input"]) is not None
        expected_accept = fx["expect"] == "accept"
        if accepted != expected_accept:
            failures.append(
                f"{fx['name']}: expected {'ACCEPT' if expected_accept else 'REJECT'}, "
                f"got {'ACCEPT' if accepted else 'REJECT'} (input={fx['input']!r})"
            )
    evidence = (
        f"behavioral: {len(fixtures) - len(failures)}/{len(fixtures)} RFC-4122 fixtures; "
        f"pattern=/{body}/{flags}"
    )
    if failures:
        return False, evidence + "; FAILED: " + "; ".join(failures)
    return True, evidence


def run_us_fidelity_battery(route_source: str | None = None) -> tuple[bool, str]:
    """EXECUTE the committed CURSOR_TS_FRACTION (r168-E5) against the µs
    round-trip fixtures — the F-167-1 leg.

    The route must extract sub-second digits from the RAW cursor param
    (V8 Date has already floored them to ms by the time toISOString() is
    called). This battery proves the extraction pattern captures the right
    digits for every form PostgREST/ISO can emit; the jest suite
    (src/__tests__/w1/products-cursor-route.test.ts) proves the full
    splice end-to-end on the real handler.
    """
    route = route_source if route_source is not None else ROUTE_PATH.read_text(
        encoding="utf-8", errors="ignore")
    body, flags = extract_regex_literal(route, "CURSOR_TS_FRACTION")
    pattern = _js_to_python(body, flags)
    fixtures = _load_fixtures()["us_fraction_fixtures"]

    failures: list[str] = []
    for fx in fixtures:
        m = pattern.search(fx["input"])
        got = m.group(1) if m else None
        if got != fx["expect_group1"]:
            failures.append(
                f"{fx['name']}: expected group1={fx['expect_group1']!r}, "
                f"got {got!r} (input={fx['input']!r})"
            )
    evidence = (
        f"behavioral: {len(fixtures) - len(failures)}/{len(fixtures)} µs round-trip "
        f"fixtures; pattern=/{body}/{flags or 'none'}"
    )
    if failures:
        return False, evidence + "; FAILED: " + "; ".join(failures)
    return True, evidence


def main() -> int:
    print(f"[w1-uuid-cursor-battery] self SHA-256: {self_sha256()}")
    print(f"[w1-uuid-cursor-battery] target (working tree): {ROUTE_PATH.relative_to(_REPO_ROOT)}")
    print(f"[w1-uuid-cursor-battery] fixtures: {FIXTURES_PATH.relative_to(_REPO_ROOT)}")

    ok_all = True
    try:
        uuid_ok, uuid_ev = run_uuid_battery()
        print(f"\n-- d2_uuid_regex_behavioral --")
        print(f"   {'PASS' if uuid_ok else 'FAIL'}: {uuid_ev}")
        ok_all = ok_all and uuid_ok
    except Exception as ex:
        print(f"\n-- d2_uuid_regex_behavioral --\n   FAIL: {ex}")
        ok_all = False

    try:
        us_ok, us_ev = run_us_fidelity_battery()
        print(f"\n-- d2_cursor_us_fidelity --")
        print(f"   {'PASS' if us_ok else 'FAIL'}: {us_ev}")
        ok_all = ok_all and us_ok
    except Exception as ex:
        print(f"\n-- d2_cursor_us_fidelity --\n   FAIL: {ex}")
        ok_all = False

    print(f"\n[w1-uuid-cursor-battery] VERDICT: {'ALL GREEN' if ok_all else 'FAILED — merge blocked'}")
    return 0 if ok_all else 1


if __name__ == "__main__":
    sys.exit(main())
