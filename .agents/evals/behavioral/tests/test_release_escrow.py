"""
test_release_escrow.py  (issue #32 D-1/D-2 tripwires — ai/approved)

Static (no-DB) sections pin the migration shape + route wiring + the two
write-path fixes so the suite is falsifiable even when Postgres is
unavailable (CI runs the DB sections when JAYEON_DATABASE_URL is set).

  S1  Migration exists, byte-identical, both trees.
  S2  Migration shape: orders.completed_at + any-writer trigger, partial
      UNIQUE(order_id, farmer_id) on payouts, HELD_FOR_REVIEW vocabulary,
      ESCROW_RELEASE partial unique, three service_role-only RPCs.
  S3  Scanner route wiring: cron secret + lock + scan/release RPC names +
      threshold env default.
  S4  Admin review route wiring: session guard + transition-guarded
      approve/reject statuses.
  S5  Webhook F-1: the escrow hold writes to escrow_ledger (NOT the
      phantom wallet_ledgers columns) and checks the insert error.
  S6  Refund unit regression pin: process-refunds passes job.amount
      through — the `* 100` double-conversion must never return.

DB sections (real_postgres) exercise the release machinery live:
  T1  48h window + per-farmer split + D-2 gate (new vs established,
      threshold boundary).
  T2  Double-fire idempotency (replay; no duplicate payouts or audit rows).
  T3  Active dispute blocks; resolved_rejected resumes; resolved_refunded
      excluded via payment_status; hold-row flip + housekeeping.

Route-level orchestration is pinned in Jest:
  apps/os-gateway/src/__tests__/payout/release-escrow-route.test.ts
  apps/os-gateway/src/__tests__/payout/admin-payout-review.test.ts
  apps/os-gateway/src/__tests__/payout/refund-unit-pin.test.ts
"""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path

import pytest

# --------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------- #

MIGRATION_NAME = "20260912000000_release_escrow_to_payout.sql"
MIGRATION_RELS = (
    Path("supabase/migrations") / MIGRATION_NAME,
    Path("apps/os-gateway/supabase/migrations") / MIGRATION_NAME,
)
SCAN_ROUTE_REL = Path("apps/os-gateway/src/app/api/cron/release-escrow/route.ts")
REVIEW_ROUTE_REL = Path("apps/os-gateway/src/app/api/admin/payouts/[id]/review/route.ts")
WEBHOOK_ROUTE_REL = Path("apps/os-gateway/src/app/api/orders/webhook/route.ts")
REFUND_ROUTE_REL = Path("apps/os-gateway/src/app/api/cron/process-refunds/route.ts")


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


# --------------------------------------------------------------------- #
# S1 — migration presence + byte-identity
# --------------------------------------------------------------------- #

def test_s1_migration_byte_identical_both_trees(repo_root: Path):
    texts = [_read(repo_root, rel) for rel in MIGRATION_RELS]
    assert texts[0], "migration is empty"
    assert texts[0] == texts[1], "migration differs between the two trees"


# --------------------------------------------------------------------- #
# S2 — migration shape
# --------------------------------------------------------------------- #

@pytest.fixture(scope="module")
def migration_sql(repo_root: Path) -> str:
    return _strip_sql_comments(_read(repo_root, MIGRATION_RELS[0]))


def test_s2_orders_completed_at_and_trigger(migration_sql: str):
    assert "ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ" in migration_sql
    assert "CREATE OR REPLACE FUNCTION public.set_orders_completed_at()" in migration_sql
    # Forward-only stamp: COALESCE chain, fired on INSERT or UPDATE OF status.
    assert "BEFORE INSERT OR UPDATE OF status ON public.orders" in migration_sql
    assert "COALESCE(NEW.completed_at, NOW())" in migration_sql
    # Legacy backfill guarded by completed_at IS NULL.
    assert re.search(
        r"SET completed_at = updated_at\s+WHERE\s+status = 'COMPLETED'\s+AND completed_at IS NULL",
        migration_sql,
        re.DOTALL,
    )


def test_s2_payouts_order_id_partial_unique(migration_sql: str):
    assert "ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders (id)" in migration_sql
    assert "CREATE UNIQUE INDEX IF NOT EXISTS uq_payouts_order_farmer" in migration_sql
    # Partial (NULL order_id exempt) + composite (multi-farmer orders).
    assert re.search(
        r"uq_payouts_order_farmer\s+ON public\.payouts \(order_id, farmer_id\)\s+"
        r"WHERE order_id IS NOT NULL",
        migration_sql,
    )


def test_s2_held_for_review_vocabulary(migration_sql: str):
    m = re.search(r"payouts_status_allowed\s+CHECK \(status IN \((.*?)\)\)", migration_sql, re.DOTALL)
    assert m, "payouts_status_allowed constraint not found"
    statuses = re.findall(r"'([A-Z_]+)'", m.group(1))
    assert "HELD_FOR_REVIEW" in statuses
    for required in ("PENDING", "PROCESSING", "PROCESSED", "FAILED", "HELD_FOR_COMPLIANCE"):
        assert required in statuses, f"{required} dropped from the vocabulary"


def test_s2_escrow_release_backstop(migration_sql: str):
    assert "uq_escrow_release_per_order" in migration_sql
    assert re.search(
        r"uq_escrow_release_per_order\s+ON public\.escrow_ledger \(order_id\)\s+"
        r"WHERE type = 'ESCROW_RELEASE'",
        migration_sql,
    )


def test_s2_three_rpcs_service_role_only(migration_sql: str):
    for fn in ("find_releaseable_orders", "release_escrow_for_order", "mark_holds_of_refunded_orders"):
        assert f"CREATE OR REPLACE FUNCTION public.{fn}" in migration_sql, f"{fn} missing"
    # Grant surface: revoke from PUBLIC + anon, grant to service_role only.
    for fn in ("find_releaseable_orders", "release_escrow_for_order", "mark_holds_of_refunded_orders"):
        assert re.search(
            rf"REVOKE EXECUTE ON FUNCTION public\.{fn}.*FROM PUBLIC, anon",
            migration_sql,
        ), f"{fn}: PUBLIC/anon not revoked"
        assert re.search(
            rf"GRANT EXECUTE ON FUNCTION public\.{fn}.*TO service_role",
            migration_sql,
        ), f"{fn}: service_role not granted"


def test_s2_d1_guards_in_release_rpc(migration_sql: str):
    # 48h window, PAID check, active-dispute hold, FOR UPDATE serialization.
    assert "INTERVAL '48 hours'" in migration_sql
    assert "payment_status <> 'PAID'" in migration_sql
    assert "'pending', 'under_investigation', 'escalated'" in migration_sql
    assert "FOR UPDATE" in migration_sql
    # D-2 gate: threshold boundary is conservative (>= reviews).
    assert "v_farmer.amount >= p_threshold OR NOT v_established" in migration_sql
    # Established = >= 3 distinct completed paid orders.
    assert "COUNT(DISTINCT o.id) >= 3" in migration_sql


# --------------------------------------------------------------------- #
# S3 — scanner route wiring
# --------------------------------------------------------------------- #

def test_s3_scanner_route_wiring(repo_root: Path):
    src = _strip_ts_comments(_read(repo_root, SCAN_ROUTE_REL))
    assert "requireCronSecret(req)" in src
    assert 'withCronLock("cron:release-escrow"' in src
    assert "find_releaseable_orders" in src
    assert "release_escrow_for_order" in src
    assert "mark_holds_of_refunded_orders" in src
    assert "PAYOUT_AUTO_APPROVE_THRESHOLD_PAISE" in src
    assert "10_000_000" in src, "default threshold (1e7 paise = INR 1,00,000) missing"


def test_s4_admin_review_route_wiring(repo_root: Path):
    src = _strip_ts_comments(_read(repo_root, REVIEW_ROUTE_REL))
    assert "verifyAdminSession" in src
    assert '.eq("status", "HELD_FOR_REVIEW")' in src, "transition guard missing"
    assert '"PENDING"' in src and '"FAILED"' in src
    assert "Rejected by admin review" in src


def test_s5_webhook_escrow_hold_target(repo_root: Path):
    src = _read(repo_root, WEBHOOK_ROUTE_REL)
    # F-1: the hold writes to escrow_ledger with REAL columns...
    assert 'from("escrow_ledger")' in src
    assert 'type: "ESCROW_HOLD"' in src
    assert "farmer_breakdown" in src
    # ...and the insert error is CHECKED (the phantom never did).
    assert "holdError" in src
    # The phantom target is gone: no wallet_ledgers writes remain.
    assert 'from("wallet_ledgers")' not in src
    assert "FARMER_TIP_CREDIT" not in src, "Q-1 violation: tip allocation resurrected"


def test_s6_refund_unit_regression_pin(repo_root: Path):
    src = _read(repo_root, REFUND_ROUTE_REL)
    # The paise double-conversion must never return.
    assert "job.amount * 100" not in src, "refund x100 double-conversion is back"
    assert re.search(r"amount: job\.amount,?\s*//\s*paise", src) or "amount: job.amount" in src


# --------------------------------------------------------------------- #
# DB sections — live Postgres only (JAYEON_DATABASE_URL / testcontainers)
# --------------------------------------------------------------------- #

@pytest.fixture()
def release_db(real_postgres: str):
    """Yield a connection with the release RPCs verified present."""
    import psycopg2

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    cur = conn.cursor()
    cur.execute(
        "SELECT to_regprocedure('public.release_escrow_for_order(uuid,bigint)') IS NOT NULL"
    )
    if not cur.fetchone()[0]:
        conn.close()
        pytest.skip(
            "release_escrow_for_order not present — release-escrow "
            "migration not applied to this database"
        )
    try:
        yield conn
    finally:
        # Nothing persistent is created outside explicit test scopes; tests
        # clean their own rows. Roll back anything a failed test left open.
        conn.rollback()
        conn.close()


def _mk_farmer(cur, tag: str, kyc: str = "UNVERIFIED") -> str:
    """r242: payout KYC is explicit. Positive-path tests pass kyc='VERIFIED'
    to isolate what they measure (D-2 establishment, thresholds, rails) from
    the KYC gate; the KYX-negative controls stay UNVERIFIED on purpose."""
    fid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO farmers (id, name, phone, payout_kyc_status) VALUES (%s, %s, %s, %s)",
        (fid, f"Rel Farmer {tag}", f"rel-{tag}-{fid[:8]}", kyc),
    )
    return fid


def _mk_product(cur, farmer_id: str, price: int) -> str:
    pid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO products (id, farmer_id, name, price_per_unit) "
        "VALUES (%s, %s, %s, %s)",
        (pid, farmer_id, f"Rel Product {pid[:8]}", price),
    )
    return pid


def _mk_order(cur, *, status: str, payment_status: str, completed_hours_ago: float | None):
    oid = str(uuid.uuid4())
    if completed_hours_ago is not None:
        cur.execute(
            "INSERT INTO orders (id, customer_name, customer_phone, customer_address, "
            "status, total_amount, payment_method, payment_status, completed_at) "
            "VALUES (%s, 'RB', '9000000000', 'addr', %s, 0, 'RAZORPAY', %s, "
            "NOW() - (%s || ' hours')::interval)",
            (oid, status, payment_status, str(completed_hours_ago)),
        )
    else:
        cur.execute(
            "INSERT INTO orders (id, customer_name, customer_phone, customer_address, "
            "status, total_amount, payment_method, payment_status) "
            "VALUES (%s, 'RB', '9000000000', 'addr', %s, 0, 'RAZORPAY', %s)",
            (oid, status, payment_status),
        )
    return oid


def _add_item(cur, order_id: str, product_id: str, qty: str, price: int):
    cur.execute(
        "INSERT INTO order_items (order_id, product_id, product_name, quantity, price_locked) "
        "VALUES (%s, %s, 'Rel Item', %s, %s)",
        (order_id, product_id, qty, price),
    )


def _release(conn, order_id: str, threshold: int = 10_000_000) -> dict:
    cur = conn.cursor()
    cur.execute("SELECT release_escrow_for_order(%s, %s)", (order_id, threshold))
    raw = cur.fetchone()[0]
    conn.commit()
    return raw if isinstance(raw, dict) else json.loads(raw)


def _cleanup(cur, order_ids: list[str], farmer_ids: list[str]):
    for oid in order_ids:
        cur.execute("DELETE FROM escrow_ledger WHERE order_id = %s", (oid,))
        cur.execute("DELETE FROM disputes WHERE order_id = %s", (oid,))
        cur.execute("DELETE FROM payouts WHERE order_id = %s", (oid,))
        cur.execute("DELETE FROM order_items WHERE order_id = %s", (oid,))
        cur.execute("DELETE FROM orders WHERE id = %s", (oid,))
    for fid in farmer_ids:
        cur.execute("DELETE FROM products WHERE farmer_id = %s", (fid,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (fid,))


def test_t1_d1_window_multi_farmer_split_and_d2_gate(release_db):
    """49h-old COMPLETED+PAID order: farmer with 0 history -> HELD_FOR_REVIEW;
    farmer with 3 completed paid orders -> PENDING; early window refused.
    r242: an ESTABLISHED but payout-KYC-UNVERIFIED farmer also holds — the
    KYC gate is independent of the D-2 establishment gate."""
    conn = release_db
    cur = conn.cursor()
    orders, farmers = [], []
    try:
        # Farmer NEW (no history) and farmer EST (3 young history orders),
        # both KYC-VERIFIED so D-2 is the only variable. KYC control below.
        new_f = _mk_farmer(cur, "new", kyc="VERIFIED")
        est_f = _mk_farmer(cur, "est", kyc="VERIFIED")
        unverified_f = _mk_farmer(cur, "kyc", kyc="UNVERIFIED")
        farmers += [new_f, est_f, unverified_f]
        p_new = _mk_product(cur, new_f, 3_350)
        p_est = _mk_product(cur, est_f, 5_000)
        p_unv = _mk_product(cur, unverified_f, 5_000)

        # 3 history orders for EST (COMPLETED+PAID, inside the 48h window so
        # they are NOT releaseable themselves).
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=2)
            _add_item(cur, h, p_est, "1", 5_000)
            orders.append(h)

        # Same establishment for the KYC control (3 history orders).
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=2)
            _add_item(cur, h, p_unv, "1", 5_000)
            orders.append(h)

        oid = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=49)
        _add_item(cur, oid, p_new, "2", 3_350)   # new farmer: 6700
        _add_item(cur, oid, p_est, "1", 5_000)   # established: 5000
        orders.append(oid)

        # KYC control order: established + unverified -> HELD_FOR_REVIEW.
        unv_oid = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=49)
        _add_item(cur, unv_oid, p_unv, "1", 5_000)
        orders.append(unv_oid)

        # Early-window control.
        early = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=47)
        _add_item(cur, early, p_new, "1", 3_350)
        orders.append(early)

        out = _release(conn, oid)
        assert out["released"] is True, out
        by_farmer = {f["farmer_id"]: f for f in out["farmers"]}
        assert by_farmer[new_f]["amount"] == 6700
        assert by_farmer[new_f]["status"] == "HELD_FOR_REVIEW"   # D-2: new farmer
        assert by_farmer[new_f]["kyc_verified"] is True
        assert by_farmer[est_f]["amount"] == 5000
        assert by_farmer[est_f]["status"] == "PENDING"           # D-2: established

        # WO-E F-01: establishment does NOT bypass the KYC gate.
        unv_out = _release(conn, unv_oid)
        assert unv_out["released"] is True, unv_out
        assert unv_out["farmers"][0]["status"] == "HELD_FOR_REVIEW", unv_out
        assert unv_out["farmers"][0]["kyc_verified"] is False, unv_out

        early_out = _release(conn, early)
        assert early_out["released"] is False
        assert early_out["reason"] == "dispute_window_open"
    finally:
        conn.rollback()
        cur = conn.cursor()
        _cleanup(cur, orders, farmers)
        conn.commit()


def test_t2_double_fire_idempotent(release_db):
    conn = release_db
    cur = conn.cursor()
    orders, farmers = [], []
    try:
        f = _mk_farmer(cur, "idem")
        farmers.append(f)
        p = _mk_product(cur, f, 4_200)
        oid = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=60)
        _add_item(cur, oid, p, "1", 4_200)
        orders.append(oid)

        first = _release(conn, oid)
        assert first["released"] is True

        second = _release(conn, oid)
        assert second["released"] is True
        assert second.get("replayed") is True, second

        cur.execute(
            "SELECT COUNT(*) FROM payouts WHERE order_id = %s", (oid,)
        )
        assert cur.fetchone()[0] == 1, "duplicate payout rows after double fire"
        cur.execute(
            "SELECT COUNT(*) FROM escrow_ledger WHERE order_id = %s AND type = 'ESCROW_RELEASE'",
            (oid,),
        )
        assert cur.fetchone()[0] == 1, "duplicate ESCROW_RELEASE audit rows"
        conn.commit()
    finally:
        conn.rollback()
        cur = conn.cursor()
        _cleanup(cur, orders, farmers)
        conn.commit()


def test_t3_dispute_hold_resume_and_housekeeping(release_db):
    conn = release_db
    cur = conn.cursor()
    orders, farmers = [], []
    try:
        f = _mk_farmer(cur, "disp")
        farmers.append(f)
        p = _mk_product(cur, f, 4_200)

        held = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=70)
        _add_item(cur, held, p, "1", 4_200)
        orders.append(held)

        # Active dispute blocks.
        cur.execute(
            "INSERT INTO disputes (order_id, farmer_id, buyer_id, complaint_text) "
            "VALUES (%s, %s, %s, 'damaged')",
            (held, f, str(uuid.uuid4())),
        )
        conn.commit()

        blocked = _release(conn, held)
        assert blocked["released"] is False
        assert blocked["reason"] == "active_dispute"

        # resolved_rejected resumes on the next call.
        cur.execute(
            "UPDATE disputes SET status = 'resolved_rejected' WHERE order_id = %s", (held,)
        )
        conn.commit()
        resumed = _release(conn, held)
        assert resumed["released"] is True, resumed

        # Hold-row flip audit chain.
        cur.execute(
            "INSERT INTO escrow_ledger (order_id, type, amount, status) "
            "VALUES (%s, 'ESCROW_HOLD', 4200, 'PENDING')",
            (held,),
        )
        conn.commit()
        cur.execute(
            "SELECT status FROM escrow_ledger WHERE order_id = %s AND type = 'ESCROW_HOLD'",
            (held,),
        )
        # The hold was inserted AFTER release; a later release replay flips it.
        assert cur.fetchone()[0] == "PENDING"
        _release(conn, held)  # replay path still flips the hold row
        cur.execute(
            "SELECT status FROM escrow_ledger WHERE order_id = %s AND type = 'ESCROW_HOLD'",
            (held,),
        )
        assert cur.fetchone()[0] == "RELEASED"
        conn.commit()

        # Housekeeping: refunded order's pending hold -> REFUNDED.
        refunded = _mk_order(cur, status="COMPLETED", payment_status="REFUNDED", completed_hours_ago=80)
        _add_item(cur, refunded, p, "1", 4_200)
        orders.append(refunded)
        cur.execute(
            "INSERT INTO escrow_ledger (order_id, type, amount, status) "
            "VALUES (%s, 'ESCROW_HOLD', 4200, 'PENDING')",
            (refunded,),
        )
        conn.commit()
        cur.execute("SELECT mark_holds_of_refunded_orders()")
        flipped = cur.fetchone()[0]
        assert flipped >= 1
        cur.execute(
            "SELECT status FROM escrow_ledger WHERE order_id = %s AND type = 'ESCROW_HOLD'",
            (refunded,),
        )
        assert cur.fetchone()[0] == "REFUNDED"

        # And the refunded order is never releaseable (re-pinned to WO-D r228 vocabulary).
        never = _release(conn, refunded)
        assert never["released"] is False
        assert never["reason"] == "payment_status_not_releasable"
        assert never.get("payment_status") == "REFUNDED"
        conn.commit()
    finally:
        conn.rollback()
        cur = conn.cursor()
        _cleanup(cur, orders, farmers)
        conn.commit()


def test_t4_threshold_boundary(release_db):
    """Established farmer, amount EXACTLY the threshold -> HELD (>= reviews);
    a rupee below the threshold -> PENDING. r242: an unverified farmer holds
    even below the threshold — KYC is not a function of amount."""
    conn = release_db
    cur = conn.cursor()
    orders, farmers = [], []
    try:
        f = _mk_farmer(cur, "thr", kyc="VERIFIED")
        unv = _mk_farmer(cur, "thrunv", kyc="UNVERIFIED")
        farmers += [f, unv]
        p = _mk_product(cur, f, 5_000)
        p_unv = _mk_product(cur, unv, 5_000)

        # Establishment: 3 young history orders for both.
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=2)
            _add_item(cur, h, p, "1", 5_000)
            orders.append(h)
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=2)
            _add_item(cur, h, p_unv, "1", 5_000)
            orders.append(h)

        at = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=72)
        _add_item(cur, at, p, "2000", 5_000)      # exactly 10,000,000 paise
        orders.append(at)
        below = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=72)
        _add_item(cur, below, p, "1999.8", 5_000)  # 9,999,000 paise
        orders.append(below)
        unv_below = _mk_order(cur, status="COMPLETED", payment_status="PAID", completed_hours_ago=72)
        _add_item(cur, unv_below, p_unv, "1999.8", 5_000)  # below threshold, unverified
        orders.append(unv_below)

        out_at = _release(conn, at)
        assert [f["status"] for f in out_at["farmers"]] == ["HELD_FOR_REVIEW"]
        out_below = _release(conn, below)
        assert [f["status"] for f in out_below["farmers"]] == ["PENDING"]
        out_unv = _release(conn, unv_below)
        assert [f["status"] for f in out_unv["farmers"]] == ["HELD_FOR_REVIEW"], out_unv
    finally:
        conn.rollback()
        cur = conn.cursor()
        _cleanup(cur, orders, farmers)
        conn.commit()


# --------------------------------------------------------------------- #
# WO-D r228 (issue #103) — COD settlement lane + PARTIALLY_REFUNDED
# --------------------------------------------------------------------- #

WO_D_STATE_MIGRATION = "20261103000000_wo_d_partially_refunded_state.sql"
WO_D_COD_MIGRATION = "20261103000001_wo_d_cod_release_lane.sql"


def _read_rel(rel: str) -> str:
    for base in (Path("supabase/migrations"), Path("apps/os-gateway/supabase/migrations")):
        p = Path(base) / rel
        if p.is_file():
            return p.read_text(encoding="utf-8")
    raise AssertionError(f"WO-D migration missing from BOTH trees: {rel}")


def test_s7_wo_d_state_migration_shape():
    """PARTIALLY_REFUNDED lands via the catalog-swap pattern, both trees."""
    sql = _read_rel(WO_D_STATE_MIGRATION)
    a = (Path("supabase/migrations") / WO_D_STATE_MIGRATION).read_bytes()
    b = (Path("apps/os-gateway/supabase/migrations") / WO_D_STATE_MIGRATION).read_bytes()
    assert a == b, "WO-D state migration: trees drifted (byte-diff)"
    assert "pg_constraint" in sql and "DROP CONSTRAINT %I" in sql, "must drop by catalog lookup"
    assert "'PARTIALLY_REFUNDED'" in sql
    assert sql.count("orders_payment_status_allowed") == 1


def test_s7_wo_d_cod_migration_shape():
    """Scan + release admit (PAID, COD_PAID); old single-rail gate is gone."""
    sql = _read_rel(WO_D_COD_MIGRATION)
    a = (Path("supabase/migrations") / WO_D_COD_MIGRATION).read_bytes()
    b = (Path("apps/os-gateway/supabase/migrations") / WO_D_COD_MIGRATION).read_bytes()
    assert a == b, "WO-D COD migration: trees drifted (byte-diff)"
    assert "payment_status IN ('PAID', 'COD_PAID')" in sql, "scan admission set"
    assert "payment_status NOT IN ('PAID', 'COD_PAID')" in sql, "release guard under lock"
    assert "'payment_status_not_releasable'" in sql
    # Active-SQL pin only: the header comment QUOTES the old gate as prose
    # (defect history). The runnable predicate is what must be gone.
    assert "AND o.payment_status = 'PAID'" not in sql, "the single-rail gate must be gone"
    assert "IF v_order.payment_status = 'PAID'" not in sql, "single-rail release guard must be gone"
    assert len(re.findall(r"REVOKE EXECUTE", sql)) == 2
    assert len(re.findall(r"GRANT EXECUTE[^\n]*service_role", sql)) == 2


def test_t4_cod_orders_release_p0_3(release_db):
    """WO-D P0-3: COD_PAID orders release like PAID ones; COD_PENDING does
    not; the established-farmer count is rail-blind (3 COD_PAID history
    orders qualify a farmer for auto-PENDING)."""
    conn = release_db
    cur = conn.cursor()
    orders, farmers = [], []
    try:
        cod_f = _mk_farmer(cur, "cod", kyc="VERIFIED")
        pend_f = _mk_farmer(cur, "codpend", kyc="VERIFIED")
        unv_f = _mk_farmer(cur, "codunv", kyc="UNVERIFIED")
        farmers += [cod_f, pend_f, unv_f]
        p_cod = _mk_product(cur, cod_f, 4_000)
        p_pend = _mk_product(cur, pend_f, 2_500)
        p_unv = _mk_product(cur, unv_f, 4_000)

        # 3 COD_PAID history orders for the COD farmer (rail-blind
        # established count).
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="COD_PAID", completed_hours_ago=2)
            _add_item(cur, h, p_cod, "1", 4_000)
            orders.append(h)

        # Same establishment for the KYC control.
        for _ in range(3):
            h = _mk_order(cur, status="COMPLETED", payment_status="COD_PAID", completed_hours_ago=2)
            _add_item(cur, h, p_unv, "1", 4_000)
            orders.append(h)

        cod_oid = _mk_order(cur, status="COMPLETED", payment_status="COD_PAID", completed_hours_ago=49)
        _add_item(cur, cod_oid, p_cod, "2", 4_000)  # 8000
        orders.append(cod_oid)

        # KYC control order: established, rail-qualified, but UNVERIFIED.
        unv_oid = _mk_order(cur, status="COMPLETED", payment_status="COD_PAID", completed_hours_ago=49)
        _add_item(cur, unv_oid, p_unv, "1", 4_000)
        orders.append(unv_oid)

        # Control 1: uncollected COD never releases.
        cod_pending = _mk_order(cur, status="COMPLETED", payment_status="COD_PENDING", completed_hours_ago=49)
        _add_item(cur, cod_pending, p_pend, "1", 2_500)
        orders.append(cod_pending)

        # Control 2: refund-shaped statuses refuse with the new reason.
        refunded = _mk_order(cur, status="COMPLETED", payment_status="REFUNDED", completed_hours_ago=49)
        _add_item(cur, refunded, p_pend, "1", 2_500)
        orders.append(refunded)

        out = _release(conn, cod_oid)
        assert out["released"] is True, out
        assert [f["amount"] for f in out["farmers"]] == [8000]
        # Rail-blind history: 3 COD_PAID orders qualify as established.
        assert out["farmers"][0]["status"] == "PENDING", out

        # WO-E F-01: the same COD qualification does NOT bypass KYC.
        unv_out = _release(conn, unv_oid)
        assert unv_out["released"] is True, unv_out
        assert unv_out["farmers"][0]["status"] == "HELD_FOR_REVIEW", unv_out
        assert unv_out["farmers"][0]["kyc_verified"] is False, unv_out

        pending_out = _release(conn, cod_pending)
        assert pending_out["released"] is False, pending_out
        assert pending_out["reason"] == "payment_status_not_releasable", pending_out

        refunded_out = _release(conn, refunded)
        assert refunded_out["released"] is False, refunded_out
        assert refunded_out["reason"] == "payment_status_not_releasable", refunded_out
        # The refusal carries the offending vocabulary (fail-loud diagnostics).
        assert refunded_out.get("payment_status") == "REFUNDED", refunded_out
    finally:
        conn.rollback()
        cur = conn.cursor()
        _cleanup(cur, orders, farmers)
        conn.commit()
