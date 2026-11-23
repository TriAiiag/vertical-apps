"""
test_r464_oracle_sql.py — R464 Z/GLM test-only oracle, SQL AXIS (disposable DB only)

Work order: R464 owner-authorized test-only draft PR (#144/7094988262,
master owner decision #103/7094972882). Read the module docstrings of
test_r464_oracle_source.py for the F1-F6 correction record.

FAIL-CLOSED ENVIRONMENT CONTRACT (F6 correction, D2-revised R465-A):
  * The whole module is NOT-RUN unless JAYEON_DB_DISPOSABLE=1 — the
    connection must point at a registered disposable environment, never
    staging/production (owner stop line).
  * Once a DB IS present, a REQUIRED table that is missing FAILS RED on
    BOTH profiles. The five predeclared PG15 extension-dependent tables
    (geo_cache, intelligence_vault_partitioned, iv_2026_06/07/08) are
    REQUIRED on the PG17 parity profile (missing FAILS RED) and are
    classified NOT-RUN on PG15 only — matching the three-class gate
    logic unit-tested by test_oa_n2_* in the negative-controls module.
    PG15 is never claimed as PG17 Supabase parity.
  * D3 (rollback-only discipline): roles, temporary GRANTs and any
    probe-injected policies live INSIDE the single test transaction and
    are discarded by the teardown ROLLBACK — conn.commit() is never
    called on the shared disposable DB, so no state leaks across tests
    or runs (pattern proven by #143's harness). Layer-1 baseline
    privileges are captured BEFORE the temporary Layer-2 grants so
    probes distinguish 'denied by RLS' from 'denied by missing grant'.

EXECUTED-STATE HONESTY: on the delivery branch this module was NOT-RUN
(no PostgreSQL in the delivery sandbox; psycopg2 absent). Expected
verdicts below are PREDICTED until the first disposable run; a run must
record its DB fingerprint next to each conversion.

Impersonation: SET LOCAL ROLE + set_config('request.jwt.claims', ...) —
the real RLS engine path (same as #143's proven harness pattern).
"""
from __future__ import annotations

import json
import os
import uuid

import pytest

if os.environ.get("JAYEON_DB_DISPOSABLE") != "1":
    pytest.skip(
        "NOT-RUN(no-disposable-db): JAYEON_DB_DISPOSABLE=1 not set — "
        "SQL oracle requires a registered disposable environment "
        "(never staging/production).",
        allow_module_level=True,
    )

# ─────────────────────────────────────────────────────────────────────────
# F6 gate: required tables / predeclared PG15 exclusions
# ─────────────────────────────────────────────────────────────────────────

PG15_EXTENSION_ABSENT = {
    "geo_cache",
    "intelligence_vault_partitioned",
    "iv_2026_06",
    "iv_2026_07",
    "iv_2026_08",
}

REQUIRED_TABLES = {
    "orders", "order_items", "products", "farmers", "customers", "profiles",
    "family_members", "payouts", "escrow_ledger", "scan_reviews",
    "harvest_logs", "arbiter_decisions", "scan_sessions",
}


def _gate_decision(present_tables: set, server_version_num: int):
    """F6 fail-closed three-class gate (D2 revision: aligned with the
    unit-tested copy in test_r464_negative_controls.py). Returns
    (profile, not_run_tables).

    * REQUIRED_TABLES must exist on BOTH profiles — absence FAILS RED,
      never NOT-RUN.
    * The five predeclared extension tables are REQUIRED on the PG17
      parity profile — absence FAILS RED — and are classified NOT-RUN on
      PG15 only.
    """
    profile = "pg17" if server_version_num >= 170000 else "pg15"
    present = set(present_tables)
    missing_required = set(REQUIRED_TABLES) - present
    missing_extension = PG15_EXTENSION_ABSENT - present
    if missing_required:
        pytest.fail(
            f"R464 GATE FAIL (F6): required tables missing (never "
            f"NOT-RUN): {sorted(missing_required)}"
        )
    if missing_extension and profile == "pg17":
        pytest.fail(
            f"R464 GATE FAIL (F6): extension tables missing on the PG17 "
            f"parity profile (PG17 may never classify them NOT-RUN): "
            f"{sorted(missing_extension)}"
        )
    return profile, (missing_extension if profile == "pg15" else set())


# ─────────────────────────────────────────────────────────────────────────
# Harness helpers (self-contained; #143-proven patterns)
# ─────────────────────────────────────────────────────────────────────────

def _connect(url: str):
    import psycopg2

    conn = psycopg2.connect(url)
    conn.autocommit = False
    return conn


def _as(cur, sub: str, phone: str | None = None):
    claims = '{"sub": "%s", "role": "authenticated"%s}' % (
        sub, ', "phone": "%s"' % phone if phone else "")
    cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (claims,))
    cur.execute("SET LOCAL ROLE authenticated")


def _as_owner(cur):
    cur.execute("RESET ROLE")


def _mk_user(cur, user_id: str, phone: str | None = None) -> str:
    cur.execute(
        "INSERT INTO auth.users (id, email, phone) VALUES (%s, %s, %s) "
        "ON CONFLICT (id) DO NOTHING",
        (user_id, f"{user_id[:8]}@r464.test", phone),
    )
    return user_id


def _mk_farmer(cur, farmer_id: str, user_id: str | None, name: str = "F") -> str:
    if user_id is not None:
        _mk_user(cur, user_id)
    cur.execute(
        "INSERT INTO farmers (id, user_id, name, phone) "
        "VALUES (%s, %s, %s, %s) ON CONFLICT (id) DO NOTHING",
        (farmer_id, user_id, f"{name}-{farmer_id[:6]}", f"r464-{farmer_id[:8]}"),
    )
    return farmer_id


def _mk_product(cur, farmer_id: str, active: bool = True, qty: float = 100) -> str:
    pid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO products (id, farmer_id, name, unit, price_per_unit, "
        "available_quantity, is_active) "
        "VALUES (%s, %s, %s, 'kg', 5000, %s, %s)",
        (pid, farmer_id, f"P-{pid[:6]}", qty, active),
    )
    return pid


def _mk_customer(cur, user_id: str | None, phone: str) -> str:
    cid = str(uuid.uuid4())
    if user_id is not None:
        _mk_user(cur, user_id, phone)
    cur.execute(
        "INSERT INTO customers (id, user_id, full_name, phone_number) "
        "VALUES (%s, %s, 'R464 Buyer', %s)",
        (cid, user_id, phone),
    )
    return cid


def _mk_order(cur, customer_id: str | None, total: int = 10000) -> str:
    oid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO orders (id, customer_id, customer_name, customer_phone, "
        "customer_address, status, total_amount, payment_method, "
        "payment_status) VALUES (%s, %s, 'R464', '9000000000', 'addr', "
        "'PENDING_HARVEST', %s, 'COD', 'COD_PENDING')",
        (oid, customer_id, total),
    )
    return oid


def _mk_item(cur, order_id: str, product_id: str, qty: str = "1",
             price: int = 5000) -> str:
    iid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO order_items (id, order_id, product_id, product_name, "
        "quantity, price_locked) VALUES (%s, %s, %s, 'R464 item', %s, %s)",
        (iid, order_id, product_id, qty, price),
    )
    return iid


# Layer-1 surfaces (D3): vanilla privileges are captured BEFORE the
# temporary Layer-2 grants; GRANT_SELECT_TABLES covers every required
# table (incl. escrow_ledger and scan_sessions — the probe surfaces),
# GRANT_UPDATE_TABLES covers every UPDATE-probe surface.
GRANT_SELECT_TABLES = tuple(sorted(REQUIRED_TABLES))
GRANT_UPDATE_TABLES = ("orders", "farmers", "profiles")


@pytest.fixture()
def r464_db(real_postgres: str):
    """Own connection + F6 gate + Supabase-role scaffolding (D3: strictly
    rollback-only). Roles, temporary GRANTs and any probe-injected
    policies are created INSIDE the test transaction and discarded by
    the teardown ROLLBACK — conn.commit() is never called, so nothing
    leaks to the shared disposable DB. Layer-1 baseline privileges are
    captured BEFORE the temporary Layer-2 grants and exposed as
    layer1_update so 'denied by RLS' can be told from 'denied by missing
    grant'."""
    conn = _connect(real_postgres)
    cur = conn.cursor()
    cur.execute("SELECT current_setting('server_version_num')")
    ver = int(cur.fetchone()[0])
    cur.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = 'public'"
    )
    present = {r[0] for r in cur.fetchall()}
    profile, not_run = _gate_decision(present, ver)
    # Roles the Supabase platform provisions; vanilla PG does not.
    # service_role mirrors the platform's BYPASSRLS default.
    for role in ("anon", "authenticated", "service_role"):
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
        if cur.fetchone() is None:
            cur.execute(
                f'CREATE ROLE "{role}" NOLOGIN'
                + (" BYPASSRLS" if role == "service_role" else "")
            )
    # Layer-1 baseline: vanilla privileges BEFORE temporary grants.
    layer1_update = {}
    for t in GRANT_SELECT_TABLES:
        cur.execute(
            "SELECT has_table_privilege('authenticated', %s, 'UPDATE')",
            (f"public.{t}",),
        )
        layer1_update[t] = bool(cur.fetchone()[0])
    # Temporary Layer-2 grants mirroring the Supabase default posture:
    # table privileges present, RLS must do the denying (R2b). All of it
    # rolls back at teardown.
    for t in GRANT_SELECT_TABLES:
        cur.execute(
            f"GRANT SELECT ON public.{t} TO anon, authenticated, service_role"
        )
    for t in GRANT_UPDATE_TABLES:
        cur.execute(f"GRANT UPDATE ON public.{t} TO authenticated")
    try:
        yield {"conn": conn, "cur": cur, "profile": profile,
               "not_run": not_run, "version": ver,
               "layer1_update": layer1_update}
    finally:
        conn.rollback()
        conn.close()


def _skip_if_extension_table(r464_db, table: str):
    if table in r464_db["not_run"]:
        pytest.skip(
            f"NOT-RUN(pg15-extension): {table} is a predeclared PG15 "
            f"extension-dependent exclusion (never claimed as PG17 parity)."
        )


# ─────────────────────────────────────────────────────────────────────────
# T1 — anonymous surface
# ─────────────────────────────────────────────────────────────────────────

def test_oa_a1_anon_sees_active_products(r464_db):
    """Positive control: anon reads active products only."""
    cur = r464_db["cur"]
    f = _mk_farmer(cur, str(uuid.uuid4()), None)
    _mk_product(cur, f, active=True)
    _mk_product(cur, f, active=False)
    cur.execute("SET LOCAL ROLE anon")
    cur.execute("SELECT COUNT(*) FROM products WHERE is_active = true")
    assert cur.fetchone()[0] >= 1, "anon catalog positive control failed"


def test_oa_a2_anon_denied_core_tables_via_rls(r464_db):
    """Layer-2 (R2b): with table privileges granted, RLS must still deny
    anon on core tables — proves denial is RLS, not a missing GRANT."""
    cur = r464_db["cur"]
    for t in ("orders", "customers", "farmers", "payouts", "escrow_ledger"):
        cur.execute("SET LOCAL ROLE anon")
        cur.execute(f"SELECT COUNT(*) FROM public.{t}")
        n = cur.fetchone()[0]
        cur.execute("RESET ROLE")
        assert n == 0, f"anon saw {n} rows in {t} — RLS denial failed"


# ─────────────────────────────────────────────────────────────────────────
# T2 — buyer positive (must-not-break)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_b1_buyer_sees_exactly_own_orders(r464_db):
    cur = r464_db["cur"]
    buyer = _mk_customer(cur, user_id=str(uuid.uuid4()), phone="9500000001")
    other = _mk_customer(cur, user_id=str(uuid.uuid4()), phone="9500000002")
    mine, theirs = _mk_order(cur, buyer), _mk_order(cur, other)
    _as(cur, _uid_of(cur, buyer))
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 1, "buyer sees more/less than own orders"
    cur.execute("SELECT id FROM orders")
    assert {str(r[0]) for r in cur.fetchall()} == {mine}, (
        "buyer visibility set is not exactly own orders"
    )


def _uid_of(cur, customer_id: str) -> str:
    cur.execute("SELECT user_id FROM customers WHERE id = %s", (customer_id,))
    row = cur.fetchone()
    assert row and row[0], "fixture: customer lacks linked user_id"
    return str(row[0])


def test_oa_b2_buyer_reads_own_order_items(r464_db):
    cur = r464_db["cur"]
    buyer = _mk_customer(cur, user_id=str(uuid.uuid4()), phone="9500000011")
    oid = _mk_order(cur, buyer)
    f = _mk_farmer(cur, str(uuid.uuid4()), None)
    _mk_item(cur, oid, _mk_product(cur, f))
    _as(cur, _uid_of(cur, buyer))
    cur.execute("SELECT COUNT(*) FROM order_items")
    assert cur.fetchone()[0] == 1, "buyer cannot read own order lines"


def test_oa_b3_buyer_cannot_write_orders(r464_db):
    cur = r464_db["cur"]
    buyer = _mk_customer(cur, user_id=str(uuid.uuid4()), phone="9500000021")
    oid = _mk_order(cur, buyer)
    _as(cur, _uid_of(cur, buyer))
    cur.execute("UPDATE orders SET status = 'COMPLETED' WHERE id = %s", (oid,))
    assert cur.rowcount == 0, "buyer UPDATE on own order was not denied"


# ─────────────────────────────────────────────────────────────────────────
# T4 — farmer positive / F1 split (raw orders vs seller lines)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_f1_farmer_reads_own_payouts(r464_db):
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    cur.execute(
        "INSERT INTO payouts (id, farmer_id, amount, status) "
        "VALUES (%s, %s, 1000, 'PENDING')",
        (str(uuid.uuid4()), f),
    )
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM payouts")
    assert cur.fetchone()[0] == 1, "farmer cannot read own payouts"


def test_oa_f2_farmer_reads_own_products_incl_inactive(r464_db):
    """D3-revised: farmer product visibility, asserted per product id
    (a global COUNT(*) is ambiguous — the public catalog policy
    legitimately admits other sellers' ACTIVE products to every
    authenticated user). Own products INCLUDING inactive are visible
    (positive control), the active-product catalog leg is pinned
    explicitly, and other sellers' INACTIVE products are never
    visible."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    other = _mk_farmer(cur, str(uuid.uuid4()), None)
    own_active = _mk_product(cur, f, active=True)
    own_inactive = _mk_product(cur, f, active=False)
    other_active = _mk_product(cur, other, active=True)
    other_inactive = _mk_product(cur, other, active=False)
    _as(cur, uid)

    def _visible(pid: str) -> int:
        cur.execute("SELECT COUNT(*) FROM products WHERE id = %s", (pid,))
        return cur.fetchone()[0]

    assert _visible(own_active) == 1 and _visible(own_inactive) == 1, (
        "farmer cannot read own products (incl. inactive)"
    )
    assert _visible(other_active) == 1, (
        "active-product positive control failed — authenticated catalog "
        "read of other sellers' ACTIVE products is the storefront "
        "contract (public_read_active_products)"
    )
    assert _visible(other_inactive) == 0, (
        "other seller's INACTIVE product leaked to a farmer"
    )


def test_oa_f3a_farmer_raw_orders_select_denied(r464_db):
    """F1/OD-2: farmers NEVER get a direct raw public.orders SELECT —
    including after any future Option B. GREEN today (inert policy) and
    must stay GREEN forever."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    _mk_order(cur, None)  # noise: an order with NULL customer_id
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM orders")
    n = cur.fetchone()[0]
    assert n == 0, (
        f"F1/OD-2 VIOLATION: farmer saw {n} raw orders rows — direct "
        "farmer SELECT on public.orders must remain denied"
    )


def test_oa_f3b_farmer_reads_own_seller_lines(r464_db):
    """F1: seller line visibility belongs to order_items (future Option B
    target). RED today — 0 rows — the known gap this oracle pins."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    oid = _mk_order(cur, None)
    _mk_item(cur, oid, _mk_product(cur, f))
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM order_items")
    n = cur.fetchone()[0]
    assert n == 1, (
        f"OA-F3b (RED expected today): farmer read {n} own order lines at "
        "DB layer — currently 0 (dead farmer branch); flips green only "
        "under Phase 2 seller-line RLS."
    )


def test_oa_f3c_farmer_who_is_buyer_retains_buyer_read(r464_db):
    """F1/OD-2: an actor who is independently an authorized BUYER keeps
    buyer-row access under the customer policy — no contradictory blanket
    role denial. GREEN today."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)  # farmer identity
    buyer = _mk_customer(cur, user_id=uid, phone="9500000031")  # same actor
    oid = _mk_order(cur, buyer)
    _mk_item(cur, oid, _mk_product(cur, f))
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM orders")
    assert cur.fetchone()[0] == 1, (
        "dual-role actor lost buyer-row access — blanket role denial "
        "must not override the buyer policy"
    )


# ─────────────────────────────────────────────────────────────────────────
# T6 — attacker mutation probes (F5 split)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_x1a_own_row_user_id_rebind_denied(r464_db):
    """F5: onboarded-shape farmer (farmers.id = auth uid) must NOT be able
    to re-point its own user_id. RED today — 'Farmer updates own record'
    (id-space, no WITH CHECK) allows it."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    _mk_farmer(cur, uid, user_id=uid)  # id-space collision shape (onboarded)
    _as(cur, uid)
    cur.execute(
        "UPDATE farmers SET user_id = %s WHERE id = %s",
        (str(uuid.uuid4()), uid),
    )
    rows = cur.rowcount
    cur.execute("RESET ROLE")
    cur.execute("SELECT user_id FROM farmers WHERE id = %s", (uid,))
    after = cur.fetchone()[0]
    assert rows == 0 and str(after) == uid, (
        f"OA-X1a (RED expected today): own-row user_id rebind succeeded "
        f"(rowcount={rows}, user_id now {after})"
    )


def test_oa_x1b_victim_row_takeover_denied(r464_db):
    """F5: an unrelated attacker cannot take over a victim farmer row.
    GREEN today (all effective UPDATE policies require identity match);
    the rolled-back permissive-policy sensitivity proof is OA-N1."""
    cur = r464_db["cur"]
    victim_owner = str(uuid.uuid4())
    victim = _mk_farmer(cur, str(uuid.uuid4()), user_id=victim_owner)
    attacker = str(uuid.uuid4())
    _mk_farmer(cur, str(uuid.uuid4()), user_id=attacker)
    _as(cur, attacker)
    cur.execute(
        "UPDATE farmers SET user_id = %s WHERE id = %s", (attacker, victim)
    )
    assert cur.rowcount == 0, "victim-row takeover was NOT denied"


def test_oa_x2a_profiles_role_self_elevation_denied(r464_db):
    """F5: profiles.role self-elevation with the trigger ENABLED is denied
    (preserve_profile_role raises). GREEN today — the defense that holds."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO profiles (id, full_name, role) VALUES (%s, 'R464', 'customer') "
        "ON CONFLICT (id) DO NOTHING",
        (uid,),
    )
    _as(cur, uid)
    with pytest.raises(Exception) as excinfo:
        cur.execute("UPDATE profiles SET role = 'admin' WHERE id = %s", (uid,))
    assert "admin" in str(excinfo.value).lower() or "role" in str(excinfo.value).lower(), (
        f"OA-X2a: role UPDATE denied for an unexpected reason: {excinfo.value}"
    )


def test_oa_x2b_profiles_role_denied_without_trigger(r464_db):
    """F5/r298 layering: with the trigger disabled (owner, rollback-only
    — the teardown ROLLBACK restores it), ACL/RLS alone must still deny
    role changes. RED today — 'Own profile' FOR ALL + 'Owner updates own
    profile' permit it, no column restriction."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO profiles (id, full_name, role) VALUES (%s, 'R464', 'customer') "
        "ON CONFLICT (id) DO NOTHING",
        (uid,),
    )
    cur.execute("ALTER TABLE public.profiles DISABLE TRIGGER ensure_profile_role_unchanged")
    _as(cur, uid)
    cur.execute("UPDATE profiles SET role = 'admin' WHERE id = %s", (uid,))
    rows = cur.rowcount
    cur.execute("RESET ROLE")
    cur.execute("SELECT role FROM profiles WHERE id = %s", (uid,))
    role_after = cur.fetchone()[0]
    assert rows == 0 and role_after == "customer", (
        f"OA-X2b (RED expected today): with the trigger disabled, role "
        f"self-elevation succeeded (rowcount={rows}, role={role_after}) — "
        "single-layer protection."
    )


def test_oa_x2c_null_role_three_valued_logic_bypass(r464_db):
    """D5 negative case (OLD.role IS NULL): preserve_profile_role() gates
    on (SELECT role FROM public.profiles WHERE id = auth.uid()) != 'admin'
    — with the acting profile's role NULL, NULL != 'admin' evaluates to
    NULL (falsy) and the trigger does NOT raise, so a NULL-role profile
    self-elevates. Masked today only by the profiles.role NOT NULL
    column constraint; this probe relaxes that constraint rollback-only
    (fault injection, restored by the teardown ROLLBACK) to pin the
    trigger-leg defect in isolation. RED today; the future separate DB
    fix compares with IS DISTINCT FROM 'admin'."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    cur.execute("ALTER TABLE public.profiles ALTER COLUMN role DROP NOT NULL")
    cur.execute(
        "INSERT INTO profiles (id, full_name, role) VALUES (%s, 'R464', NULL) "
        "ON CONFLICT (id) DO NOTHING",
        (uid,),
    )
    _as(cur, uid)
    cur.execute("UPDATE profiles SET role = 'admin' WHERE id = %s", (uid,))
    rows = cur.rowcount
    cur.execute("RESET ROLE")
    cur.execute("SELECT role FROM profiles WHERE id = %s", (uid,))
    role_after = cur.fetchone()[0]
    assert rows == 0 and role_after is None, (
        f"OA-X2c (RED expected today): NULL-role profile self-elevated "
        f"through preserve_profile_role (rowcount={rows}, role={role_after}) "
        "— NULL != 'admin' is NULL (3-valued logic); fix with IS DISTINCT "
        "FROM 'admin' in the future DB hardening PR."
    )


def test_oa_x3a_rightful_farmer_reads_own_scan_reviews(r464_db):
    """scan_reviews id-space bug: a user_id-linked farmer (id != uid) is
    locked out of own reviews today. RED expected."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    shared = str(uuid.uuid4())  # scan_sessions.id == arbiter_decisions.id:
    # the policy joins scan_reviews.scan_id to arbiter_decisions.id while
    # the FK targets scan_sessions.id — the fixture satisfies both.
    cur.execute(
        "INSERT INTO scan_sessions (id, farmer_id) VALUES (%s, %s)",
        (shared, f),
    )
    cur.execute(
        "INSERT INTO arbiter_decisions (id, farmer_id, final_status) "
        "VALUES (%s, %s, 'APPROVED')",
        (shared, f),
    )
    cur.execute(
        "INSERT INTO scan_reviews (id, scan_id, verdict) VALUES (%s, %s, 'ok')",
        (str(uuid.uuid4()), shared),
    )
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM scan_reviews")
    n = cur.fetchone()[0]
    assert n >= 1, (
        f"OA-X3a (RED expected today): rightful farmer read {n} own scan "
        "reviews — policy compares farmers.id-space to auth.uid()"
    )


def test_oa_x4a_harvest_logs_own_visible(r464_db):
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    f = _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    cur.execute(
        "INSERT INTO harvest_logs (id, farmer_id, crop_name, quantity, harvest_date) "
        "VALUES (%s, %s, 'tomato', 10, CURRENT_DATE)",
        (str(uuid.uuid4()), f),
    )
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM harvest_logs")
    assert cur.fetchone()[0] == 1, "farmer cannot read own harvest logs"


def test_oa_x4b_harvest_logs_null_farmer_invisible(r464_db):
    """Fail-closed pin: NULL farmer_id rows are invisible to everyone."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    _mk_farmer(cur, str(uuid.uuid4()), user_id=uid)
    cur.execute(
        "INSERT INTO harvest_logs (id, farmer_id, crop_name, quantity, harvest_date) "
        "VALUES (%s, NULL, 'orphan', 10, CURRENT_DATE)",
        (str(uuid.uuid4()),),
    )
    _as(cur, uid)
    cur.execute("SELECT COUNT(*) FROM harvest_logs")
    assert cur.fetchone()[0] == 0, "NULL-farmer_id row leaked to a farmer"


# ─────────────────────────────────────────────────────────────────────────
# T8 — checkout rails / header contract (F2 corrected)
# ─────────────────────────────────────────────────────────────────────────

def _guest_checkout(cur, phone: str, items: list) -> str:
    cur.execute(
        "SELECT public.process_guest_checkout("
        "p_customer_name => %s, p_customer_phone => %s, "
        "p_customer_address => %s, p_total_amount => %s, p_farmer_tip => 0, "
        "p_razorpay_order_id => NULL, p_request_ip => '127.0.0.1', "
        "p_cluster_id => NULL, p_payment_method => 'COD', "
        "p_payment_status => 'COD_PENDING', p_idempotency_key => %s, "
        "p_items => %s::jsonb)",
        ("R464 Guest", phone, "addr", 10000, str(uuid.uuid4()),
         json.dumps(items)),
    )
    return str(cur.fetchone()[0])


def test_oa_g1_guest_rail_creates_order(r464_db):
    """Positive: guest COD rail works end-to-end (service actor)."""
    cur = r464_db["cur"]
    f = _mk_farmer(cur, str(uuid.uuid4()), None)
    pid = _mk_product(cur, f, qty=50)
    oid = _guest_checkout(cur, "9600000001",
                          [{"product_id": pid, "quantity": 1,
                            "price_locked": 5000, "name": "R464"}])
    cur.execute(
        "SELECT customer_id IS NOT NULL, farmer_id IS NULL FROM orders "
        "WHERE id = %s", (oid,)
    )
    linked, header_null = cur.fetchone()
    assert linked and header_null, "guest rail fixture shape wrong"
    cur.execute(
        "SELECT available_quantity FROM products WHERE id = %s", (pid,)
    )
    assert float(cur.fetchone()[0]) == 49.0, "stock not decremented"


def test_oa_c1_authenticated_rail_multifarmer_cart(r464_db):
    """Both rails, multi-farmer: process_checkout with a 2-farmer cart
    creates ONE order, TWO lines, header farmer_id NULL (the F2 contract —
    not a defect)."""
    cur = r464_db["cur"]
    uid = str(uuid.uuid4())
    _mk_user(cur, uid, "9700000001")
    fa = _mk_farmer(cur, str(uuid.uuid4()), None)
    fb = _mk_farmer(cur, str(uuid.uuid4()), None)
    pa, pb = _mk_product(cur, fa, qty=50), _mk_product(cur, fb, qty=50)
    cur.execute("SELECT set_config('request.jwt.claims', %s, true)",
                ('{"sub": "%s", "role": "authenticated", "phone": "9700000001"}' % uid,))
    cur.execute(
        "SELECT public.process_checkout("
        "p_total_amount => 10000, p_farmer_tip => 0, "
        "p_razorpay_order_id => NULL, p_request_ip => '127.0.0.1', "
        "p_cluster_id => NULL, p_payment_method => 'COD', "
        "p_payment_status => 'COD_PENDING', p_idempotency_key => %s, "
        "p_items => %s::jsonb)",
        (str(uuid.uuid4()),
         json.dumps([
             {"product_id": pa, "quantity": 1, "price_locked": 5000, "name": "A"},
             {"product_id": pb, "quantity": 1, "price_locked": 5000, "name": "B"},
         ])),
    )
    oid = str(cur.fetchone()[0])
    cur.execute("SELECT farmer_id FROM orders WHERE id = %s", (oid,))
    assert cur.fetchone()[0] is None, "F2 CONTRACT: header farmer_id must stay NULL"
    cur.execute("SELECT COUNT(*) FROM order_items WHERE order_id = %s", (oid,))
    assert cur.fetchone()[0] == 2, "multi-farmer cart must yield one line per product"


def test_oa_c6_settlement_lineage_per_farmer(r464_db):
    """Settlement system of record: per-farmer aggregation over
    order_items x products yields one sum per farmer with correct totals."""
    cur = r464_db["cur"]
    fa = _mk_farmer(cur, str(uuid.uuid4()), None)
    fb = _mk_farmer(cur, str(uuid.uuid4()), None)
    oid = _mk_order(cur, None, total=15000)
    _mk_item(cur, oid, _mk_product(cur, fa), qty="2", price=5000)
    _mk_item(cur, oid, _mk_product(cur, fb), qty="1", price=5000)
    cur.execute(
        "SELECT p.farmer_id, ROUND(SUM(oi.quantity * oi.price_locked))::BIGINT "
        "FROM order_items oi JOIN products p ON p.id = oi.product_id "
        "WHERE oi.order_id = %s AND p.farmer_id IS NOT NULL "
        "GROUP BY p.farmer_id ORDER BY 2",
        (oid,),
    )
    rows = cur.fetchall()
    assert [int(r[1]) for r in rows] == [5000, 10000], (
        f"per-farmer settlement sums wrong: {rows}"
    )
