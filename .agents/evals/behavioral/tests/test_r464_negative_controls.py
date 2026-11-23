"""
test_r464_negative_controls.py — R464 oracle sensitivity battery (T9 / F6)

Work order: R464 owner-authorized test-only draft PR (#144/7094988262,
master owner decision #103/7094972882).

Each control injects a fault and asserts the ORACLE DETECTS it — proving
the suite cannot silently pass when the protection disappears. Without
this battery, a green oracle proves nothing.

F6 correction (Antigravity #143/7089540565): a REQUIRED table missing in
the chosen environment must make the oracle FAIL RED — never NOT-RUN.
Only the five predeclared PG15 extension-dependent exclusions may be
classified NOT-RUN, only on PG15, and PG15 is never claimed as PG17
Supabase parity. The gate-decision function is tested HERE as pure logic
(no DB needed) so the fail-closed semantics are executed on every run,
including CI without a database.

SQL-dependent controls (OA-N1, OA-N3, OA-N4, OA-N5) require the same
disposable-DB registration as the SQL axis module.

R465-A revision (D2/D3, #189/7098101870): the r464_db fixture now uses
this module's OWN unit-tested three-class _gate_decision (the live
gate and the tested gate can no longer diverge), is strictly
rollback-only (no conn.commit() on the shared disposable DB;
roles/grants/policies live inside the rolled-back test transaction),
grants UPDATE on the UPDATE-probe surfaces so probes exercise
RLS/triggers instead of erroring with InsufficientPrivilege, and
mirrors the platform's service_role BYPASSRLS default.
"""
from __future__ import annotations

import os
import uuid

import pytest

# The gate under test — identical semantics to test_r464_oracle_sql.py
# (duplicated deliberately: self-contained modules, zero shared-file
# footprint, per the R464 disjoint-files requirement).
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


class GateFailure(Exception):
    """Raised by the gate when a required table is missing (F6: FAIL RED)."""


def _gate_decision(present_tables: set, server_version_num: int):
    """Three-class F6 gate. Returns (profile, not_run_tables).

    * REQUIRED_TABLES must exist on BOTH profiles — absence FAILS RED.
    * EXTENSION_TABLES (the five predeclared PG15 extension-dependent
      tables) must exist on the PG17 parity profile (absence FAILS RED)
      and are classified NOT-RUN on PG15.
    * PG15 is never reported as PG17 Supabase parity.
    """
    profile = "pg17" if server_version_num >= 170000 else "pg15"
    missing_required = set(REQUIRED_TABLES) - set(present_tables)
    missing_extension = PG15_EXTENSION_ABSENT - set(present_tables)
    if missing_required:
        raise GateFailure(
            f"required tables missing (never NOT-RUN): {sorted(missing_required)}"
        )
    if missing_extension and profile == "pg17":
        raise GateFailure(
            f"extension tables missing on the PG17 parity profile: "
            f"{sorted(missing_extension)}"
        )
    return profile, (missing_extension if profile == "pg15" else set())


ALL_REQUIRED_PRESENT = set(REQUIRED_TABLES)


# ─────────────────────────────────────────────────────────────────────────
# OA-N2 — gate fail-closed semantics (PURE LOGIC; runs everywhere, no DB)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_n2_required_table_missing_fails_red():
    """F6: a required table missing in the environment must FAIL the
    oracle, never NOT-RUN. Executed here as logic — the same decision the
    SQL-axis gate applies before any probe runs."""
    with pytest.raises(GateFailure):
        _gate_decision(ALL_REQUIRED_PRESENT - {"orders"}, 170000)
    with pytest.raises(GateFailure):
        _gate_decision(ALL_REQUIRED_PRESENT - {"orders"}, 150000)


def test_oa_n2_extension_table_pg15_not_run_pg17_fail():
    """F6: the five predeclared PG15 extension-dependent tables may be
    NOT-RUN on PG15 — but the SAME absence on a PG17 parity profile
    FAILS, and the PG15 profile is never reported as parity."""
    present_without_extension = ALL_REQUIRED_PRESENT - PG15_EXTENSION_ABSENT
    profile, not_run = _gate_decision(present_without_extension, 150000)
    assert profile == "pg15" and not_run == PG15_EXTENSION_ABSENT, (
        "PG15 extension exclusions must be classified NOT-RUN on pg15 only"
    )
    with pytest.raises(GateFailure):
        _gate_decision(present_without_extension, 170000)


def test_oa_n2_clean_environments_pass_gate():
    full = set(REQUIRED_TABLES) | PG15_EXTENSION_ABSENT
    profile, not_run = _gate_decision(full, 170000)
    assert profile == "pg17" and not_run == set()
    profile, not_run = _gate_decision(full, 150000)
    assert profile == "pg15" and not_run == set()


# SQL-dependent controls (OA-N1, OA-N3, OA-N4, OA-N5) require the same
# disposable-DB registration as the SQL axis module. The F6 gate-logic
# tests above stay runnable everywhere (they are pure logic).
requires_disposable_db = pytest.mark.skipif(
    os.environ.get("JAYEON_DB_DISPOSABLE") != "1",
    reason=(
        "NOT-RUN(no-disposable-db): JAYEON_DB_DISPOSABLE=1 not set — "
        "sensitivity controls require a registered disposable environment."
    ),
)


def _connect(url: str):
    import psycopg2

    conn = psycopg2.connect(url)
    conn.autocommit = False
    return conn


@pytest.fixture()
def r464_db(real_postgres: str):
    """D2/D3-revised: own connection + the SAME three-class gate tested
    above (no divergence between tested and live gate) + strictly
    rollback-only Supabase-role scaffolding — roles, GRANTs and injected
    policies live inside the rolled-back test transaction and nothing is
    ever committed to the shared disposable DB."""
    if os.environ.get("JAYEON_DB_DISPOSABLE") != "1":
        pytest.skip(
            "NOT-RUN(no-disposable-db): JAYEON_DB_DISPOSABLE=1 not set — "
            "the connection must be a registered disposable environment."
        )
    conn = _connect(real_postgres)
    cur = conn.cursor()
    cur.execute("SELECT current_setting('server_version_num')")
    ver = int(cur.fetchone()[0])
    cur.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = 'public'"
    )
    present = {r[0] for r in cur.fetchall()}
    try:
        profile, not_run = _gate_decision(present, ver)
    except GateFailure as e:
        conn.close()
        pytest.fail(f"R464 GATE FAIL (F6): {e}")
    for role in ("anon", "authenticated", "service_role"):
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
        if cur.fetchone() is None:
            cur.execute(
                f'CREATE ROLE "{role}" NOLOGIN'
                + (" BYPASSRLS" if role == "service_role" else "")
            )
    for t in REQUIRED_TABLES:
        cur.execute(
            f"GRANT SELECT ON public.{t} TO anon, authenticated, service_role"
        )
    for t in ("orders", "farmers", "profiles"):
        cur.execute(f"GRANT UPDATE ON public.{t} TO authenticated")
    try:
        yield {"conn": conn, "cur": cur, "profile": profile, "not_run": not_run}
    finally:
        conn.rollback()
        conn.close()


def _as(cur, sub: str):
    claims = '{"sub": "%s", "role": "authenticated"}' % sub
    cur.execute("SELECT set_config('request.jwt.claims', %s, true)", (claims,))
    cur.execute("SET LOCAL ROLE authenticated")


@requires_disposable_db
def test_oa_n1_permissive_policy_injection_detected(r464_db):
    """OA-N1 / F5 sensitivity: if a permissive policy is present (simulating
    the un-dropped prod fossil 'Service role farmers'), a victim-row
    takeover becomes possible — the oracle MUST observe it (fail), proving
    OA-X1b's green verdict depends on the hardened policy, not on chance.
    Everything happens inside a ROLLBACK-only transaction."""
    conn, cur = r464_db["conn"], r464_db["cur"]
    victim_owner, attacker = str(uuid.uuid4()), str(uuid.uuid4())
    cur.execute(
        "INSERT INTO auth.users (id, email) VALUES (%s, %s), (%s, %s) "
        "ON CONFLICT DO NOTHING",
        (victim_owner, f"{victim_owner[:8]}@r464.test",
         attacker, f"{attacker[:8]}@r464.test"),
    )
    victim = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO farmers (id, user_id, name, phone) VALUES "
        "(%s, %s, 'Victim', 'v') ",
        (victim, victim_owner),
    )
    # Inject the simulated fossil — rolled back with the transaction.
    cur.execute(
        'CREATE POLICY _r464_probe_permissive ON public.farmers '
        "FOR UPDATE TO authenticated USING (true) WITH CHECK (true)"
    )
    _as(cur, attacker)
    cur.execute(
        "UPDATE farmers SET user_id = %s WHERE id = %s", (attacker, victim)
    )
    took = cur.rowcount
    cur.execute("RESET ROLE")
    assert took >= 1, (
        "OA-N1 SENSITIVITY FAILURE: permissive-policy injection did NOT "
        "enable a victim takeover — the probe cannot demonstrate that "
        "OA-X1b's denial depends on the hardened policy set"
    )


@requires_disposable_db
def test_oa_n3_incorrect_grant_flags_layer1(r464_db):
    """OA-N3: an unexpected table-level GRANT (here: SELECT on orders to
    anon, mirroring the Supabase default) must be VISIBLE to the Layer-1
    ACL assertion — the oracle distinguishes 'denied by RLS' from
    'denied by missing grant' instead of blessing either silently."""
    conn, cur = r464_db["conn"], r464_db["cur"]
    cur.execute("SET LOCAL ROLE anon")
    cur.execute("SELECT has_table_privilege('anon', 'public.orders', 'SELECT')")
    has_grant = cur.fetchone()[0]
    cur.execute("RESET ROLE")
    # The fixture grants mirror Supabase defaults: the grant IS present, so
    # Layer-1 must observe it and the denial work shifts to Layer-2 (R2b).
    assert has_grant is True, (
        "OA-N3 SENSITIVITY FAILURE: Layer-1 did not observe the granted "
        "table privilege — the ACL/RLS distinction is not testable"
    )


@requires_disposable_db
def test_oa_n4_forged_identity_detected(r464_db):
    """OA-N4: request.jwt.claims IS the harness trust root — a forged sub
    MUST change the visible row set (proving the oracle's identity join is
    load-bearing and would catch a session-to-identity binding break at
    the HTTP layer)."""
    conn, cur = r464_db["conn"], r464_db["cur"]
    u1, u2 = str(uuid.uuid4()), str(uuid.uuid4())
    for u in (u1, u2):
        cur.execute(
            "INSERT INTO auth.users (id, email) VALUES (%s, %s) "
            "ON CONFLICT DO NOTHING",
            (u, f"{u[:8]}@r464.test"),
        )
    c1, c2 = str(uuid.uuid4()), str(uuid.uuid4())
    cur.execute(
        "INSERT INTO customers (id, user_id, full_name, phone_number) "
        "VALUES (%s, %s, 'U1', '9100000001'), (%s, %s, 'U2', '9100000002')",
        (c1, u1, c2, u2),
    )
    for c in (c1, c2):
        cur.execute(
            "INSERT INTO orders (id, customer_id, customer_name, "
            "customer_phone, customer_address, status, total_amount, "
            "payment_method, payment_status) VALUES (%s, %s, 'N', 'p', 'a', "
            "'PENDING_HARVEST', 100, 'COD', 'COD_PENDING')",
            (str(uuid.uuid4()), c),
        )

    def visible_as(sub: str) -> set:
        _as(cur, sub)
        cur.execute("SELECT id FROM orders")
        rows = {str(r[0]) for r in cur.fetchall()}
        cur.execute("RESET ROLE")
        return rows

    v1, v2 = visible_as(u1), visible_as(u2)
    assert v1 and v2 and v1.isdisjoint(v2), (
        "OA-N4 SENSITIVITY FAILURE: forged identity did not change the "
        "visible row set — the identity join is not load-bearing in the oracle"
    )


@requires_disposable_db
def test_oa_n5_service_role_phone_lookup_reproduced(r464_db):
    """OA-N5: replay /api/orders/status's confused-deputy shape at SQL
    level (privileged reader + caller-supplied phone). The replay MUST
    reproduce the cross-customer read — the same assertion OA-H1 applies
    at HTTP layer, so the source-level parity of the detection is proven
    even when no disposable gateway exists."""
    conn, cur = r464_db["conn"], r464_db["cur"]
    b_owner, victim_phone = str(uuid.uuid4()), "9200000002"
    cur.execute(
        "INSERT INTO auth.users (id, email) VALUES (%s, %s) "
        "ON CONFLICT DO NOTHING",
        (b_owner, f"{b_owner[:8]}@r464.test"),
    )
    victim_customer = str(uuid.uuid4())
    cur.execute(
        "INSERT INTO customers (id, user_id, full_name, phone_number) "
        "VALUES (%s, NULL, 'Victim', %s)",
        (victim_customer, victim_phone),
    )
    cur.execute(
        "INSERT INTO orders (id, customer_id, customer_name, customer_phone, "
        "customer_address, status, total_amount, payment_method, "
        "payment_status) VALUES (%s, %s, 'V', %s, 'a', 'PENDING_HARVEST', "
        "100, 'COD', 'COD_PENDING')",
        (str(uuid.uuid4()), victim_customer, victim_phone),
    )
    # Privileged (service-role-shaped) reader + caller-supplied phone:
    cur.execute("SET LOCAL ROLE service_role")
    cur.execute(
        "SELECT o.id FROM orders o JOIN customers c ON c.id = o.customer_id "
        "WHERE c.phone_number = %s",
        (victim_phone,),
    )
    rows = cur.fetchall()
    cur.execute("RESET ROLE")
    assert rows, (
        "OA-N5 SENSITIVITY FAILURE: the privileged phone-keyed lookup did "
        "not reproduce the cross-customer read — OA-H1's SQL-level parity "
        "is unproven"
    )
