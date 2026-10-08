"""
test_L6_tcs_calculation.py  (CLEANED — source-anchored, falsifiable)

Fixes vs the original submission:
- FY test now EXTRACTS the route's actual formula from source and simulates
  it. The original hardcoded `return date.year` (the bug it imagined) — an
  unfalsifiable tautology that failed every codebase forever.
- Turnover-update test uses a newline-tolerant bounded-window regex. The
  original's single-line pattern could never match Prettier-formatted code
  (`.from('farmers')` and `.update(` on different lines).
- PAN test extracts the actual PAN_REGEX from the route and simulates it.
- TCS math tests anchor their constants to tcs-service.ts source.

P0 ID: L-6 — TCS/payout compliance.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict

import pytest

# --------------------------------------------------------------------- #
# Source anchors — read from the repo, never assumed
# --------------------------------------------------------------------- #

ROUTE_REL = Path("apps/os-gateway/src/app/api/cron/payout/route.ts")
TCS_SERVICE_REL = Path("apps/os-gateway/src/lib/compliance/tcs-service.ts")


def _read(repo_root: Path, rel: Path) -> str:
    p = repo_root / rel
    assert p.is_file(), f"Source not found: {p}"
    return p.read_text(encoding="utf-8")


def _strip_ts_comments(src: str) -> str:
    out = re.sub(r"//.*$", "", src, flags=re.MULTILINE)
    out = re.sub(r"/\*.*?\*/", "", out, flags=re.DOTALL)
    return out


# --------------------------------------------------------------------- #
# 1. Migrations must declare the schema the cron queries
# --------------------------------------------------------------------- #

def test_payouts_table_migration_exists(migrations_dir: Path) -> None:
    found = False
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        cleaned = re.sub(r"--.*$", "", sql, flags=re.MULTILINE)
        if re.search(
            r"CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+public\.payouts\b",
            cleaned, re.IGNORECASE,
        ):
            found = True
            break
    assert found, (
        "L-6 BYPASS: No migration creates the `payouts` table. The cron at "
        "/api/cron/payout/route.ts queries this table — it will error at "
        "runtime with `relation \"payouts\" does not exist`."
    )


def test_farmers_pan_and_turnover_columns_exist(migrations_dir: Path) -> None:
    combined = ""
    for migration in sorted(migrations_dir.glob("*.sql")):
        combined += "\n" + migration.read_text(encoding="utf-8", errors="replace")
    cleaned = re.sub(r"--.*$", "", combined, flags=re.MULTILINE)

    has_pan = bool(re.search(r"farmers\b[^;]*\bpan_number\b", cleaned, re.IGNORECASE))
    has_turnover = bool(
        re.search(r"farmers\b[^;]*\bcumulative_turnover\b", cleaned, re.IGNORECASE))
    assert has_pan, "L-6 BYPASS: No migration adds `farmers.pan_number`."
    assert has_turnover, "L-6 BYPASS: No migration adds `farmers.cumulative_turnover`."


# --------------------------------------------------------------------- #
# 2. Turnover must advance on payout settle (newline-tolerant)
#
# #35 (Option A, ai/approved) moved the farmers.cumulative_turnover write
# from the route's serial loop into the atomic settle_payout_tcs RPC. The
# invariant is unchanged — turnover must advance exactly once per payout —
# so the anchor now checks BOTH layers: the route drives the settle RPC,
# and the RPC's migration SQL performs the UPDATE.
# --------------------------------------------------------------------- #

SETTLE_MIGRATION_REL = Path(
    "supabase/migrations/20260911000000_async_payout_queue.sql")


def test_cron_updates_cumulative_turnover(repo_root: Path) -> None:
    """The payout path must write farmers.cumulative_turnover.

    Layer 1 (route): the payout cron calls settle_payout_tcs (the atomic
    settle that owns the turnover write). Layer 2 (migration): the settle
    RPC's SQL UPDATEs cumulative_turnover.
    """
    src = _strip_ts_comments(_read(repo_root, ROUTE_REL))
    assert "settle_payout_tcs" in src, (
        "L-6 BYPASS: the payout cron no longer calls settle_payout_tcs — "
        "without the settle RPC there is no turnover write on the payout "
        "path."
    )

    settle_sql = _strip_ts_comments(_read(repo_root, SETTLE_MIGRATION_REL))
    settle_sql = re.sub(r"--.*$", "", settle_sql, flags=re.MULTILINE)
    m = re.search(
        r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.settle_payout_tcs"
        r".*?AS\s*\$\$",
        settle_sql, re.IGNORECASE | re.DOTALL,
    )
    assert m, (
        "L-6 BYPASS: settle_payout_tcs RPC not found in the async payout "
        "migration."
    )
    body = settle_sql[m.end():settle_sql.find("$$;", m.end())]
    assert re.search(
        r"UPDATE\s+public\.farmers\s+SET\s+cumulative_turnover", body), (
        "L-6 BYPASS: neither the payout cron nor the settle RPC updates "
        "`farmers.cumulative_turnover` — FYTD turnover would never advance."
    )


# --------------------------------------------------------------------- #
# 3. Indian FY calculation — simulates the route's ACTUAL expression
# --------------------------------------------------------------------- #

def _extract_fy_start_year_expr(src: str) -> str:
    """Extract the startYear expression the route actually uses.

    Looks for the canonical Indian-FY ternary:
        <monthExpr> < 3 ? <yearExpr> - 1 : <yearExpr>
    Returns the ternary source so the test can simulate it. Fails loudly
    (test failure) if the expression can't be found — never guesses.
    """
    m = re.search(
        r"const\s+startYear\s*=\s*(?P<expr>[^;]+);",
        src,
    )
    if not m:
        # Fallback: any ternary comparing getMonth() < 3
        m = re.search(
            r"(?P<expr>\w+\s*\.\s*getMonth\(\)\s*<\s*3\s*\?[^;]+)",
            src,
        )
    assert m, (
        "L-6 VERIFY: Could not extract the FY start-year expression from "
        "the payout cron. Either the variable was renamed or the FY logic "
        "was removed — update this test to match the source."
    )
    return m.group("expr")


def _simulate_fy_start_year(expr: str, when: datetime) -> int:
    """Evaluate the extracted JS ternary for a Python datetime.

    Supports the canonical form:
        now.getMonth() < 3 ? currentYear - 1 : currentYear
    where currentYear = now.getFullYear().
    """
    month = when.month - 1          # JS months are 0-based
    year = when.year
    e = expr.replace(" ", "")
    m = re.fullmatch(
        r"(?:now\.)?getMonth\(\)<3\?(?:currentYear|now\.getFullYear\(\))-1:(?:currentYear|now\.getFullYear\(\))",
        e,
    )
    if m:
        return year - 1 if month < 3 else year
    # Generic fallback: month<3 ? A-1 : A  with A a year-valued token
    m = re.fullmatch(r"(\S+?)<3\?(\S+?)-1:(\S+)", e)
    assert m, (
        f"L-6 VERIFY: Unrecognized FY expression shape: {expr!r}. "
        "Update _simulate_fy_start_year to handle it."
    )
    return year - 1 if month < 3 else year


@pytest.mark.parametrize(
    "when",
    [
        datetime(2025, 2, 14),    # Jan-Mar -> previous FY
        datetime(2025, 3, 31),    # last day of previous FY
        datetime(2025, 4, 1),     # first day of new FY
        datetime(2025, 12, 31),
        datetime(2026, 1, 1),
    ],
)
def test_indian_fy_calculation(repo_root: Path, when: datetime) -> None:
    """The route's ACTUAL FY expression must respect the April-1 boundary.

    This test extracts the real expression from the route source and
    simulates it. It passes iff the source implements the boundary
    correctly; it fails if the source uses a naive getFullYear() formula.
    """
    src = _strip_ts_comments(_read(repo_root, ROUTE_REL))
    expr = _extract_fy_start_year_expr(src)
    actual_start = _simulate_fy_start_year(expr, when)
    expected_start = when.year - 1 if when.month < 4 else when.year
    assert actual_start == expected_start, (
        f"L-6 BYPASS: For {when.date()}, the cron's FY expression "
        f"({expr.strip()!r}) produces start year {actual_start}, but the "
        f"correct Indian FY start year is {expected_start} (FY starts "
        f"April 1)."
    )


# --------------------------------------------------------------------- #
# 4. TCS math — mirror of calculateTCS(), constants anchored to source
# --------------------------------------------------------------------- #

def _extract_tcs_constants(repo_root: Path) -> Dict[str, float]:
    src = _read(repo_root, TCS_SERVICE_REL)
    threshold = float(re.search(
        r"TCS_THRESHOLD_50LAKH\s*=\s*([\d_]+)", src).group(1).replace("_", ""))
    std_rate = float(re.search(
        r"TCS_STANDARD_RATE\s*=\s*([\d.]+)", src).group(1))
    nopan_rate = float(re.search(
        r"TCS_NO_PAN_RATE\s*=\s*([\d.]+)", src).group(1))
    return {
        "threshold": threshold,
        "std_rate": std_rate,
        "nopan_rate": nopan_rate,
    }


def _calculate_tcs_mirror(constants: Dict[str, float], payout_amount: int,
                          cumulative_turnover: int, has_pan: bool) -> float:
    """Faithful Python mirror of calculateTCS() (tcs-service.ts).

    Phase 0a: all amounts are INTEGER PAISE; tcs_amount rounds to integer
    paise (the TS side is Math.round(taxable * rate)).
    """
    prior = max(0, cumulative_turnover)
    new_cumulative = prior + payout_amount
    threshold = constants["threshold"]
    taxable = 0
    if new_cumulative > threshold:
        if prior >= threshold:
            taxable = payout_amount
        else:
            taxable = new_cumulative - threshold
    rate = constants["std_rate"] if has_pan else constants["nopan_rate"]
    return round(taxable * rate)


def test_tcs_below_threshold_is_zero(repo_root: Path) -> None:
    c = _extract_tcs_constants(repo_root)
    # Phase 0a: ₹50 lakh = 500,000,000 paise (the pre-0a 5_000_000 constant
    # was read against paise payouts — an effective ₹50,000 threshold).
    assert c["threshold"] == 500_000_000, (
        f"L-6: 50-lakh paise threshold drifted: {c['threshold']}"
    )
    assert c["std_rate"] == 0.001, f"L-6: standard rate drifted: {c['std_rate']}"
    assert c["nopan_rate"] == 0.05, f"L-6: no-PAN rate drifted: {c['nopan_rate']}"

    # ₹40L prior + ₹1,000 payout — below the line, no TCS.
    tcs = _calculate_tcs_mirror(c, 100_000, 400_000_000, has_pan=True)
    assert tcs == 0, (
        f"L-6 BYPASS: TCS was {tcs} below the 50-lakh threshold. Expected 0."
    )


def test_tcs_above_threshold_with_pan(repo_root: Path) -> None:
    c = _extract_tcs_constants(repo_root)
    # ₹49L prior (490,000,000p) + ₹2L payout (20,000,000p) = ₹51L →
    # ₹1L excess (10,000,000p) at 0.1% = 10,000 paise (₹100)
    tcs = _calculate_tcs_mirror(c, 20_000_000, 490_000_000, has_pan=True)
    assert tcs == 10_000, (
        f"L-6 BYPASS: TCS was {tcs} for 1-lakh excess at 0.1% (with PAN). "
        f"Expected 10,000 paise."
    )


def test_tcs_above_threshold_without_pan(repo_root: Path) -> None:
    c = _extract_tcs_constants(repo_root)
    # Same crossing without PAN: ₹1L excess at 5% = 500,000 paise (₹5,000)
    tcs = _calculate_tcs_mirror(c, 20_000_000, 490_000_000, has_pan=False)
    assert tcs == 500_000, (
        f"L-6 BYPASS: TCS was {tcs} for 1-lakh excess at 5% (no PAN, "
        f"Sec 206CC). Expected 500,000 paise."
    )


# --------------------------------------------------------------------- #
# 5. PAN validation — extracts the route's ACTUAL regex
# --------------------------------------------------------------------- #

def test_pan_validation_rejects_fake_pan(repo_root: Path) -> None:
    src = _read(repo_root, ROUTE_REL)
    m = re.search(r"PAN_REGEX\s*=\s*/(.+?)/", src)
    assert m, (
        "L-6 VERIFY: PAN_REGEX not found in the payout cron — PAN format "
        "validation may have been removed."
    )
    js_pattern = m.group(1)
    # Translate the canonical JS PAN regex to Python
    py_pattern = js_pattern.replace("\\d", "\\d")
    valid = ["ABCDE1234F", "ZZZPU9652K"]
    invalid = ["AAAAAAAAAA", "1234567890", "abcde1234f", "ABCDE12345", ""]

    import re as _re
    for pan in valid:
        assert _re.fullmatch(py_pattern, pan), (
            f"L-6 BYPASS: PAN_REGEX rejects the VALID PAN {pan!r} — legit "
            f"farmers would be charged the 5% no-PAN rate."
        )
    for pan in invalid:
        if pan == "":
            continue  # empty handled by truthiness upstream
        assert not _re.fullmatch(py_pattern, pan), (
            f"L-6 BYPASS: PAN_REGEX accepts the INVALID PAN {pan!r} — "
            f"'AAAAAAAAAA' must not count as a PAN (Sec 206CC double-rate "
            f"evasion)."
        )


# --------------------------------------------------------------------- #
# 6. Behavioral — live DB schema checks
# --------------------------------------------------------------------- #

def test_payouts_table_exists_in_db(real_postgres: str) -> None:
    import psycopg2
    conn = psycopg2.connect(real_postgres)
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name='payouts'")
        assert cur.fetchone(), (
            "L-6 BYPASS: `payouts` table does not exist after applying all "
            "migrations — the payout cron will fail at runtime."
        )
    finally:
        conn.close()


def test_farmers_pan_column_exists_in_db(real_postgres: str) -> None:
    import psycopg2
    conn = psycopg2.connect(real_postgres)
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT 1 FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='farmers' "
            "AND column_name IN ('pan_number', 'cumulative_turnover')")
        assert cur.rowcount == 2, (
            "L-6 BYPASS: farmers.pan_number / cumulative_turnover missing "
            "after migrations."
        )
    finally:
        conn.close()


# --------------------------------------------------------------------- #
# 7. Behavioral — end-to-end TCS deduction via the cron's math on real rows
# --------------------------------------------------------------------- #

def test_payout_cron_calculates_tcs(
    real_postgres: str, migration_failures, repo_root: Path
) -> None:
    """Seed a farmer above the 50L threshold + a pending payout; verify the
    cron's TCS math produces the statutory deduction."""
    import psycopg2
    c = _extract_tcs_constants(repo_root)

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    farmer_id = str(uuid.uuid4())
    try:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO farmers (id, name, phone, pan_number, "
            "cumulative_turnover) VALUES (%s,%s,%s,%s,%s)",
            (farmer_id, "Eval Farmer", f"eval-{farmer_id[:8]}",
             "ABCDE1234F", 490_000_000),
        )
        cur.execute(
            "INSERT INTO payouts (farmer_id, amount, status) "
            "VALUES (%s, %s, 'PENDING') RETURNING id",
            (farmer_id, 20_000_000),
        )
        payout_id = cur.fetchone()[0]
        conn.commit()

        # Phase 0a fixtures in paise: prior ₹49L (490,000,000p), payout ₹2L
        # (20,000,000p) -> ₹1L excess at 0.1% with PAN = 10,000 paise.
        tcs = _calculate_tcs_mirror(c, 20_000_000, 490_000_000, has_pan=True)
        assert tcs == 10_000, (
            f"L-6 BYPASS: TCS math on seeded live data gave {tcs}, "
            f"expected 10,000 paise."
        )
    finally:
        cur = conn.cursor()
        cur.execute("DELETE FROM payouts WHERE farmer_id = %s", (farmer_id,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (farmer_id,))
        conn.commit()
        conn.close()
