"""
test_async_payout_queue.py  (issue #35 — Option A tripwires, ai/approved)

The four tripwires named in issue #35's "Tripwires this ships" section:

  1. Exactly-once  — settle after crash-resume writes each TCS audit row
                     exactly once; turnover advances exactly once.
  2. Concurrency   — two simultaneous claims return DISJOINT items
                     (FOR UPDATE SKIP LOCKED proof).
  3. Retry ceiling — retry_count >= 3 or status FAILED → never claimable;
                     no 4th attempt without manual re-drive.
  4. Stale reclaim — PROCESSING item older than the 5-minute lease is
                     claimable again; a fresh one is not.

Static (no-DB) sections pin the migration shape + route wiring so the
suite is falsifiable even when Postgres is unavailable (CI skips DB).

Route-level orchestration (drain loop, replayed_count, FAILED-at-3 PATCH
bodies, lock TTL) is pinned in Jest:
apps/os-gateway/src/__tests__/payout/async-payout-route.test.ts
"""
from __future__ import annotations

import hashlib
import json
import re
import uuid
from pathlib import Path

import pytest

# --------------------------------------------------------------------- #
# Fixtures / helpers
# --------------------------------------------------------------------- #

ROUTE_REL = Path("apps/os-gateway/src/app/api/cron/payout/route.ts")
MIGRATION_NAME = "20260911000000_async_payout_queue.sql"
MIGRATION_RELS = (
    Path("supabase/migrations") / MIGRATION_NAME,
    Path("apps/os-gateway/supabase/migrations") / MIGRATION_NAME,
)


def _read(repo_root: Path, rel: Path) -> str:
    p = repo_root / rel
    assert p.is_file(), f"Source not found: {p}"
    return p.read_text(encoding="utf-8")


def _strip_sql_comments(sql: str) -> str:
    return re.sub(r"--.*$", "", sql, flags=re.MULTILINE)


def _strip_ts_comments(src: str) -> str:
    out = re.sub(r"//.*$", "", src, flags=re.MULTILINE)
    out = re.sub(r"/\*.*?\*/", "", out, flags=re.DOTALL)
    return out


@pytest.fixture()
def payout_db(real_postgres: str):
    """Yield (conn, farmer_id) with claim/settle RPCs verified present."""
    import psycopg2

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    cur = conn.cursor()
    cur.execute(
        "SELECT to_regprocedure('public.claim_payout_for_processing()') IS NOT NULL"
    )
    if not cur.fetchone()[0]:
        conn.close()
        pytest.skip(
            "claim_payout_for_processing not present — async payout "
            "migration not applied to this database"
        )
    farmer_id = str(uuid.uuid4())
    try:
        # r242: the claim boundary now requires payout KYC VERIFIED — the
        # queue-mechanics tests measure lease/exactly-once/retry semantics,
        # so their farmer is VERIFIED; the KYC-boundary tests below use
        # their own UNVERIFIED farmer.
        cur.execute(
            "INSERT INTO farmers (id, name, phone, pan_number, "
            "cumulative_turnover, payout_kyc_status) "
            "VALUES (%s, %s, %s, %s, %s, 'VERIFIED')",
            (farmer_id, "Eval Farmer", f"eval-{farmer_id[:8]}",
             "ABCDE1234F", 4_900_000),
        )
        conn.commit()
        yield conn, farmer_id
    finally:
        cur = conn.cursor()
        cur.execute(
            "DELETE FROM tcs_remittance_log WHERE farmer_id = %s", (farmer_id,))
        cur.execute("DELETE FROM payouts WHERE farmer_id = %s", (farmer_id,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (farmer_id,))
        conn.commit()
        conn.close()


def _seed_payout(conn, farmer_id: str, amount: int = 200_000) -> str:
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO payouts (farmer_id, amount, status) "
        "VALUES (%s, %s, 'PENDING') RETURNING id",
        (farmer_id, amount),
    )
    pid = str(cur.fetchone()[0])
    conn.commit()
    return pid


def _claim(conn) -> dict | None:
    """Call the claim RPC; returns the job row as a dict or None.

    row_to_json() wraps the composite return type — psycopg2 auto-parses
    the json result into a dict (a bare composite would come back as a
    parenthesized string).
    """
    cur = conn.cursor()
    cur.execute("SELECT row_to_json(claim_payout_for_processing())")
    row = cur.fetchone()
    conn.commit()
    if row is None or row[0] is None:
        return None
    return row[0] if isinstance(row[0], dict) else json.loads(row[0])


def _settle(
    conn,
    payout_id: str,
    tcs: int,
    gross: int,
    cumulative: int,
    net: int,
) -> dict:
    import json

    cur = conn.cursor()
    # r242: NAMED binding — 20261015000000 reordered gross/tcs vs the
    # 20261014 signature this helper was written against; positional
    # binds silently crossed (tcs<->gross, net<->cumulative) once that
    # migration landed and these tests stopped running in CI.
    cur.execute(
        "SELECT settle_payout_tcs("
        "p_payout_id := %s, p_gross_amount := %s, p_tcs_amount := %s, "
        "p_net_amount := %s, p_cumulative_turnover := %s, "
        "p_financial_year := %s, p_financial_quarter := %s, "
        "p_rate_applied := %s, p_pan_provided := %s)",
        (payout_id, gross, tcs, net, cumulative,
         "FY2026-27", "Q1", 0.001, True),
    )
    result = cur.fetchone()[0]
    conn.commit()
    if isinstance(result, str):
        result = json.loads(result)
    return result


# --------------------------------------------------------------------- #
# Static — migration + route shape (no DB required; falsifiable anywhere)
# --------------------------------------------------------------------- #

def test_migration_exists_in_both_trees(repo_root: Path) -> None:
    for rel in MIGRATION_RELS:
        p = repo_root / rel
        assert p.is_file(), f"#35 BYPASS: migration missing from tree: {rel}"


def test_claim_rpc_has_skip_locked_semantics(repo_root: Path) -> None:
    sql = _strip_sql_comments(_read(repo_root, MIGRATION_RELS[0]))
    m = re.search(
        r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.claim_payout_for_processing"
        r".*?\$\$",  # function head through the dollar-quote opener
        sql, re.IGNORECASE | re.DOTALL,
    )
    assert m, "#35 BYPASS: claim_payout_for_processing RPC not defined"
    body = sql[m.end():sql.find("$$;", m.end())]
    assert re.search(r"FOR\s+UPDATE\s+SKIP\s+LOCKED", body), (
        "#35 BYPASS: claim RPC lacks FOR UPDATE SKIP LOCKED — concurrent "
        "crons could claim the same payout (GP-2 regression)."
    )
    assert re.search(r"INTERVAL\s+'5\s+minutes'", body), (
        "#35 BYPASS: claim RPC lacks the 5-minute stale-reclaim window "
        "(tripwire 4 undeclared)."
    )
    assert re.search(r"retry_count\s*<\s*3", body), (
        "#35 BYPASS: claim RPC lacks the retry_count < 3 ceiling "
        "(tripwire 3 undeclared)."
    )
    assert re.search(r"status\s*=\s*'PROCESSING'", body), (
        "#35 BYPASS: claim RPC does not set/claim PROCESSING lease state."
    )


def test_settle_rpc_is_atomic_exactly_once(repo_root: Path) -> None:
    sql = _strip_sql_comments(_read(repo_root, MIGRATION_RELS[0]))
    m = re.search(
        r"CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.settle_payout_tcs"
        r".*?AS\s*\$\$",
        sql, re.IGNORECASE | re.DOTALL,
    )
    assert m, "#35 BYPASS: settle_payout_tcs RPC not defined"
    body = sql[m.end():sql.find("$$;", m.end())]
    # The three writes of the old GP-3 crash window now live in ONE function
    # (one transaction): insert-if-absent + turnover + PROCESSED.
    assert re.search(
        r"ON\s+CONFLICT\s+\(payout_id\)\s+WHERE\s+payout_id\s+IS\s+NOT\s+NULL"
        r"\s+DO\s+NOTHING", body, re.IGNORECASE), (
        "#35 BYPASS: settle RPC TCS insert is not ON CONFLICT DO NOTHING — "
        "the audit row is not insert-if-absent (GP-3 window reopened)."
    )
    assert re.search(
        r"UPDATE\s+public\.farmers\s+SET\s+cumulative_turnover", body), (
        "#35 BYPASS: settle RPC does not advance farmers.cumulative_turnover "
        "(L-6 turnover invariant moved here with #35)."
    )
    assert re.search(r"status\s*=\s*'PROCESSED'", body), (
        "#35 BYPASS: settle RPC does not mark payouts PROCESSED."
    )
    assert re.search(
        r"IF\s+v_payout\.status\s*=\s*'PROCESSED'\s+THEN\s+RETURN", body), (
        "#35 BYPASS: settle RPC lacks the PROCESSED replay gate — "
        "not idempotent (tripwire 1)."
    )


def test_partial_unique_index_present(repo_root: Path) -> None:
    sql = _strip_sql_comments(_read(repo_root, MIGRATION_RELS[0]))
    assert re.search(
        r"CREATE\s+UNIQUE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+uq_tcs_log_payout_id"
        r"\s+ON\s+public\.tcs_remittance_log\s*\(\s*payout_id\s*\)\s*"
        r"WHERE\s+payout_id\s+IS\s+NOT\s+NULL", sql, re.IGNORECASE), (
        "#35 BYPASS: partial UNIQUE index on tcs_remittance_log(payout_id) "
        "missing — the DB-layer double-deduction backstop (GP-3) is gone."
    )


def test_status_check_includes_processing(repo_root: Path) -> None:
    sql = _strip_sql_comments(_read(repo_root, MIGRATION_RELS[0]))
    m = re.search(
        r"CHECK\s*\(\s*status\s+IN\s*\((?P<vals>[^)]*)\)\s*\)", sql,
        re.IGNORECASE,
    )
    assert m, "#35 BYPASS: payouts status CHECK constraint not re-asserted"
    assert "'PROCESSING'" in m.group("vals"), (
        "#35 BYPASS: payouts.status CHECK does not admit PROCESSING — the "
        "claim lease state is unwritable."
    )


def test_route_uses_claim_settle_and_no_batch_fetch(repo_root: Path) -> None:
    src = _strip_ts_comments(_read(repo_root, ROUTE_REL))
    assert "claim_payout_for_processing" in src, (
        "#35 BYPASS: payout route does not call the claim RPC (GP-2)."
    )
    assert "settle_payout_tcs" in src, (
        "#35 BYPASS: payout route does not call the atomic settle RPC (GP-3)."
    )
    # The old GP-1 serial pattern: one batch SELECT of PENDING rows.
    assert not re.search(
        r"\.from\(\s*['\"]payouts['\"]\s*\)\s*[\s\S]{0,120}?\.eq\(\s*['\"]"
        r"status['\"]\s*,\s*['\"]PENDING['\"]", src), (
        "#35 BYPASS: payout route still batch-fetches PENDING payouts — "
        "the GP-1 serial loop is back."
    )
    # C-3 lesson: lock TTL must exceed the 300s reclaim window. The route
    # passes a named constant — resolve it from the same source.
    m = re.search(r"withCronLock\(\s*['\"]cron:payout['\"]\s*,\s*(\w+)", src)
    assert m, (
        "#35 BYPASS: payout route does not take the cron lock with a TTL "
        "argument (C-3 lesson unaddressed)."
    )
    ttl_token = m.group(1)
    if ttl_token.isdigit():
        ttl = int(ttl_token)
    else:
        cm = re.search(
            rf"const\s+{re.escape(ttl_token)}\s*=\s*(\d+)", src)
        assert cm, (
            f"#35 BYPASS: TTL constant {ttl_token} has no numeric "
            "definition in the payout route."
        )
        ttl = int(cm.group(1))
    assert ttl > 300, (
        f"#35 BYPASS: cron lock TTL {ttl}s <= 300s stale-reclaim window "
        "(C-3 double-execution race on slow runs)."
    )


# --------------------------------------------------------------------- #
# DB tripwires — require JAYEON_DATABASE_URL (skip honestly otherwise)
# --------------------------------------------------------------------- #

def test_t1_exactly_once_after_crash_resume(payout_db) -> None:
    """Kill after item 2 of 3 → re-invocation settles only the tail; zero
    re-writes of the settled head (tcs log count + turnover invariants)."""
    conn, farmer_id = payout_db
    p1 = _seed_payout(conn, farmer_id)
    p2 = _seed_payout(conn, farmer_id)
    p3 = _seed_payout(conn, farmer_id)

    # Drain items 1–2 (turnover 4.9M → 5.3M; TCS crosses the 50L threshold)
    _settle(conn, p1, 100, 200_000, 5_100_000, 199_900)
    _settle(conn, p2, 200, 200_000, 5_300_000, 199_800)
    # …item 3 left behind — the simulated crash.

    # Re-invocation: the tail is still claimable and settles exactly once.
    job = _claim(conn)
    assert job and str(job["id"]) == p3, (
        "T1 FAIL: crashed tail not claimable on the next pass (GP-4)."
    )
    _settle(conn, p3, 200, 200_000, 5_500_000, 199_800)

    cur = conn.cursor()
    cur.execute(
        "SELECT payout_id, COUNT(*) FROM tcs_remittance_log "
        "WHERE farmer_id = %s GROUP BY payout_id", (farmer_id,))
    counts = {str(row[0]): row[1] for row in cur.fetchall()}
    assert counts == {p1: 1, p2: 1, p3: 1}, (
        f"T1 FAIL: exactly-once violated — audit row counts {counts} "
        "(GP-3 double-deduction window)."
    )
    cur.execute(
        "SELECT cumulative_turnover FROM farmers WHERE id = %s", (farmer_id,))
    turnover = cur.fetchone()[0]
    assert turnover == 5_500_000, (
        f"T1 FAIL: turnover {turnover} != 5,500,000 — double-accumulation."
    )

    # Settled items are replay no-ops: no new audit row, no turnover drift.
    replay = _settle(conn, p1, 100, 200_000, 5_100_000, 199_900)
    assert replay["replayed"] is True, "T1 FAIL: replay not detected."
    cur.execute(
        "SELECT COUNT(*) FROM tcs_remittance_log WHERE farmer_id = %s",
        (farmer_id,))
    assert cur.fetchone()[0] == 3, "T1 FAIL: replay wrote a 4th audit row."
    cur.execute(
        "SELECT cumulative_turnover FROM farmers WHERE id = %s", (farmer_id,))
    assert cur.fetchone()[0] == 5_500_000, (
        "T1 FAIL: replay drifted the turnover."
    )


def test_t2_concurrent_claims_are_disjoint(payout_db) -> None:
    """Two simultaneous claims → disjoint items (SKIP LOCKED proof)."""
    import psycopg2

    # Reconnect for a genuinely concurrent second tx. r242: rebuild the DSN
    # from JAYEON_DATABASE_URL — get_dsn_parameters() deliberately omits the
    # password, so the old reconstruction could only work on trust-auth
    # servers (this suite has never actually run green through a passworded
    # CI container).
    import os
    from urllib.parse import unquote, urlparse
    base = payout_db[0]
    url = os.environ.get("JAYEON_DATABASE_URL", "")
    u = urlparse(url)
    if u.hostname:
        dsn = f"host={u.hostname} port={u.port or 5432} dbname={u.path.lstrip(chr(47))} user={u.username}"
        if u.password:
            dsn += f" password={unquote(u.password)}"
    else:
        base = payout_db[0]
        dsn = " ".join(
            f"{k}={v}" for k, v in base.get_dsn_parameters().items()
            if k in ("host", "port", "dbname", "user", "password") and v
        )
    farmer_id = payout_db[1]
    pa = _seed_payout(base, farmer_id)
    pb = _seed_payout(base, farmer_id)

    conn_a = base  # holds tx A
    cur_a = conn_a.cursor()
    cur_a.execute(
        "SELECT row_to_json(claim_payout_for_processing())")  # row locked in tx A
    job_a = cur_a.fetchone()[0]

    conn_b = psycopg2.connect(dsn)
    conn_b.autocommit = False
    try:
        cur_b = conn_b.cursor()
        cur_b.execute(
            "SELECT row_to_json(claim_payout_for_processing())")
        row_b = cur_b.fetchone()
        job_b = row_b[0] if row_b else None
    finally:
        conn_b.rollback()
        conn_b.close()
    conn_a.rollback()  # release tx A locks; seeded rows return to PENDING

    ids_a = {str(job_a["id"])} if job_a else set()
    ids_b = {str(job_b["id"])} if job_b else set()
    assert ids_a and ids_b, (
        f"T2 FAIL: a concurrent claim starved entirely (A={ids_a}, B={ids_b})."
    )
    assert ids_a.isdisjoint(ids_b), (
        f"T2 FAIL: concurrent claims overlap — {ids_a & ids_b} claimed twice "
        "(SKIP LOCKED missing or ineffective)."
    )
    assert ids_a | ids_b == {pa, pb}, (
        f"T2 FAIL: claims did not cover the seeded pair ({ids_a | ids_b})."
    )


def test_t3_retry_ceiling_blocks_fourth_attempt(payout_db) -> None:
    """retry_count >= 3 or FAILED → not claimable; no 4th attempt."""
    conn, farmer_id = payout_db
    p_ceiling = _seed_payout(conn, farmer_id)
    p_failed = _seed_payout(conn, farmer_id)

    cur = conn.cursor()
    cur.execute(
        "UPDATE payouts SET retry_count = 3 WHERE id = %s", (p_ceiling,))
    cur.execute(
        "UPDATE payouts SET status = 'FAILED' WHERE id = %s", (p_failed,))
    conn.commit()

    job = _claim(conn)
    assert job is None or str(job["id"]) not in (p_ceiling, p_failed), (
        "T3 FAIL: exhausted (retry_count=3) or FAILED payout was claimed — "
        "the retry ceiling does not hold (tripwire 3)."
    )

    # retry_count = 2 is still claimable (3rd attempt allowed).
    cur.execute(
        "UPDATE payouts SET retry_count = 2, status = 'PENDING' "
        "WHERE id = %s", (p_ceiling,))
    conn.commit()
    job = _claim(conn)
    assert job and str(job["id"]) == p_ceiling, (
        "T3 FAIL: retry_count=2 item not claimable for its 3rd attempt."
    )


def test_t4_stale_processing_reclaimed_after_lease(payout_db) -> None:
    """Orphaned PROCESSING item: not claimable while fresh, claimable
    after the 5-minute lease expires."""
    conn, farmer_id = payout_db
    p = _seed_payout(conn, farmer_id)

    job = _claim(conn)  # PENDING → PROCESSING, lease stamped
    assert job and str(job["id"]) == p

    # Fresh lease: a second claim must not take it back.
    other = _seed_payout(conn, farmer_id)
    job2 = _claim(conn)
    assert job2 and str(job2["id"]) == other and str(job2["id"]) != p, (
        "T4 FAIL: fresh PROCESSING lease was re-claimed (lease not honored)."
    )

    # Backdate the orphan past the 5-minute window → reclaimable.
    cur = conn.cursor()
    cur.execute(
        "UPDATE payouts SET updated_at = NOW() - INTERVAL '6 minutes' "
        "WHERE id = %s", (p,))
    conn.commit()
    job3 = _claim(conn)
    assert job3 and str(job3["id"]) == p, (
        "T4 FAIL: stale (>5 min) PROCESSING orphan was NOT reclaimed — "
        "crashed items strand forever (tripwire 4 / GP-4)."
    )


# --------------------------------------------------------------------- #
# WO-E r242 — KYC enforcement at the queue boundary
# (review required-correction: old PENDING payouts of unverified farmers
#  must not be claimable; settle rechecks KYC under the lock)
# --------------------------------------------------------------------- #

KYC_MIGRATION_NAME = "20261104000002_wo_e_queue_kyc_boundary.sql"
KYC_MIGRATION_RELS = (
    Path("supabase/migrations") / KYC_MIGRATION_NAME,
    Path("apps/os-gateway/supabase/migrations") / KYC_MIGRATION_NAME,
)


def test_kyc_boundary_migration_in_both_trees(repo_root: Path) -> None:
    """The queue-KYC migration is mirrored byte-identical in both trees."""
    digests = []
    for rel in KYC_MIGRATION_RELS:
        p = repo_root / rel
        assert p.is_file(), f"Missing queue-KYC migration: {p}"
        digests.append(hashlib.sha256(p.read_bytes()).hexdigest())
    assert digests[0] == digests[1], (
        "Queue-KYC migration differs between supabase/ and apps/os-gateway/ trees."
    )


def test_kyc_boundary_shape(repo_root: Path) -> None:
    """The claim SQL joins farmers and requires VERIFIED; the settle body
    rechecks KYC under the lock and refuses with a STRUCTURED kyc_hold
    (not an exception — the cron must not burn retry_count on a hold)."""
    sql = _read(repo_root, KYC_MIGRATION_RELS[0])
    body = _strip_sql_comments(sql)
    assert "f.payout_kyc_status = 'VERIFIED'" in body, (
        "WO-E BYPASS: claim_payout_for_processing does not require the "
        "farmer to be payout-KYC VERIFIED — old queue rows stay claimable."
    )
    assert "kyc_hold" in body, (
        "WO-E BYPASS: settle_payout_tcs has no structured KYC refusal."
    )
    assert "quarantine_unverified_pending_payouts" in body, (
        "WO-E BYPASS: existing unverified queue rows are never quarantined."
    )
    assert "pg_get_function_identity_arguments" in body, (
        "WO-E BYPASS: privileges use static signatures instead of the "
        "catalog-driven enumeration the DB protocol mandates."
    )


def test_t5_unverified_farmer_not_claimable(payout_db) -> None:
    """WO-E r242: an UNVERIFIED farmer's PENDING payout is invisible to the
    claim RPC (the pre-r242 queue bypass), and the quarantine RPC sweeps it
    to HELD_FOR_REVIEW where the admin review queue can see it."""
    conn, _farmer_id = payout_db
    cur = conn.cursor()

    unv_farmer = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO farmers (id, name, phone, payout_kyc_status) "
        "VALUES (%s, %s, %s, 'UNVERIFIED')",
        (unv_farmer, "Unverified Farmer", f"unv-{unv_farmer[:8]}"),
    )
    p_unv = _seed_payout(conn, unv_farmer)
    try:
        # The bypass under test: an old PENDING row of an unverified farmer.
        job = _claim(conn)
        assert job is None or str(job["id"]) != p_unv, (
            "WO-E BYPASS: unverified farmer's PENDING payout was claimed — "
            "the pre-r242 queue bypass is still live."
        )

        # Quarantine: the reusable sweep moves it to the review door.
        cur.execute("SELECT quarantine_unverified_pending_payouts()")
        swept = cur.fetchone()[0]
        assert swept >= 1, "quarantine RPC swept nothing."
        cur.execute(
            "SELECT status, error_message FROM payouts WHERE id = %s", (p_unv,))
        status, err = cur.fetchone()
        assert status == "HELD_FOR_REVIEW", (
            f"WO-E BYPASS: quarantined payout is {status}, not HELD_FOR_REVIEW."
        )
        assert err and "KYC" in err, "quarantine row carries no reason."
        conn.commit()
    finally:
        conn.rollback()
        cur = conn.cursor()
        cur.execute("DELETE FROM payouts WHERE farmer_id = %s", (unv_farmer,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (unv_farmer,))
        conn.commit()


def test_t6_settle_refuses_unverified_under_lock(payout_db) -> None:
    """WO-E r242: settle_payout_tcs rechecks KYC under the payout-row lock.
    A payout claimed while verified, then revoked before settle, moves to
    HELD_FOR_REVIEW with a STRUCTURED kyc_hold — no retry burn, no PROCESSED."""
    import json as _json

    conn, farmer_id = payout_db
    p = _seed_payout(conn, farmer_id)

    # Claim succeeds (farmer VERIFIED at claim time)...
    job = _claim(conn)
    assert job and str(job["id"]) == p

    # ...then KYC is revoked between claim and settle (the race under test).
    cur = conn.cursor()
    cur.execute(
        "UPDATE farmers SET payout_kyc_status = 'SUSPENDED' WHERE id = %s",
        (farmer_id,),
    )
    conn.commit()

    cur.execute(
        "SELECT settle_payout_tcs("
        "p_payout_id := %s, p_gross_amount := %s, p_tcs_amount := %s, "
        "p_net_amount := %s, p_cumulative_turnover := %s, "
        "p_financial_year := %s, p_financial_quarter := %s, "
        "p_rate_applied := %s, p_pan_provided := %s)",
        (p, 200_000, 200, 199_800, 5_100_000,
         "FY2026-27", "Q1", 0.001, True),
    )
    result = cur.fetchone()[0]
    conn.commit()
    if isinstance(result, str):
        result = _json.loads(result)

    assert result.get("kyc_hold") is True, (
        f"WO-E BYPASS: settle did not refuse with kyc_hold (got {result})."
    )
    assert result.get("settled") is False

    cur.execute("SELECT status FROM payouts WHERE id = %s", (p,))
    assert cur.fetchone()[0] == "HELD_FOR_REVIEW", (
        "WO-E BYPASS: KYC-refused payout not moved to HELD_FOR_REVIEW."
    )
    cur.execute(
        "SELECT COUNT(*) FROM tcs_remittance_log WHERE payout_id = %s", (p,))
    assert cur.fetchone()[0] == 0, "KYC-refused settle still wrote a TCS audit row."
    cur.execute(
        "SELECT cumulative_turnover FROM farmers WHERE id = %s", (farmer_id,))
    assert cur.fetchone()[0] == 4_900_000, "KYC-refused settle still moved turnover."

    # The replay path stays honest: re-settling after re-verification works.
    cur.execute(
        "UPDATE farmers SET payout_kyc_status = 'VERIFIED' WHERE id = %s",
        (farmer_id,),
    )
    cur.execute(
        "UPDATE payouts SET status = 'PENDING' WHERE id = %s", (p,))
    conn.commit()
    ok = _settle(conn, p, 200, 200_000, 5_100_000, 199_800)
    assert ok.get("replayed") is False and "kyc_hold" not in ok, (
        f"re-verified settle did not go through (got {ok})."
    )
