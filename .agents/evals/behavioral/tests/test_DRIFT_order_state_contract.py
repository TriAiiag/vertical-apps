"""
test_DRIFT_order_state_contract.py  (NEW — Round 7)

These tests verify the order state-machine CONTRACT across the final state
of the migration chain, the gateway routes, and the shared-logic OrderStatus
enum. All eight defects were found by the independent verification auditor
in Round 7 (see REVIEW-NOTES-ROUND7-CANCEL-REFUND-STATE-CONTRACT.md):

  DRIFT-1 (D1): orders.status CHECK lacks 'IN_VERIFICATION', which the
           shared-logic OrderStatus enum, customer timeline and OrdersTab
           cancellable set all reference. DB is the stale side.
  DRIFT-2 (D2): cancel_order_and_restore_stock guard vocabulary drift.
           Shadowed definition (20260810000000):23 compares 'DELIVERED' and
           'REFUNDED' — neither is an orders.status value ('REFUNDED' is a
           payment_status value) — and omits 'COMPLETED' and
           'OUT_FOR_DELIVERY'. Effective definition (20260818100004):100
           compares phantom 'PENDING'.
  DRIFT-3 (D3): the RPC is SECURITY DEFINER, granted EXECUTE to
           authenticated, with no ownership check — any authenticated user
           can cancel any other customer's order via PostgREST directly.
  DRIFT-4 (D4): orders.payment_status CHECK lacks 'REFUND_INITIATED'; the
           admin refund route's optimistic-lock UPDATE violates the
           constraint on every call (refund flow dead end-to-end, surfacing
           as a misleading 409).
  DRIFT-5 (D5): the cancel route's IDOR check selects a phantom orders
           user_id column (orders is owned via customer_id ->
           customers.user_id). PostgREST errors, so every cancel attempt
           returned 404 — the route was dead. jayeon_evals.py's
           eval_sprint_d_cancel_order_idor_fixed green-lit this dead check
           (false-green eval).
  DRIFT-6 (D6): weekly route filters .in('status', [..., 'confirmed']) —
           lowercase phantom that never matches a row.
  DRIFT-7 (D7): admin refund route compares payment_status against an
           order.status value ('COMPLETED') in two places — dead branches.
  DRIFT-8 (D8): UI cancellable set (PENDING_HARVEST, IN_VERIFICATION) and
           the RPC whitelist must be the same set, pinned by this test.

Falsifiability (Phase-10 rule):
  - On unpatched main (migrations through 20260825, routes as of eb0e4a2):
    D1, D2, D3, D4, D5, D6, D7 tests FAIL.
  - With 20260826000000_cancel_refund_state_contract.sql + the three fixed
    routes applied: all PASS.
  - DB-backed behavioral probes skip honestly without JAYEON_DATABASE_URL /
    testcontainers; on a Supabase-shaped database they exercise the RPC
    end-to-end (including the PostgREST IDOR simulation via
    request.jwt.claims).
"""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path

import pytest

CANCEL_RPC = "cancel_order_and_restore_stock"
CANCEL_ROUTE = Path("apps/os-gateway/src/app/api/orders/[id]/cancel/route.ts")
WEEKLY_ROUTE = Path("apps/os-gateway/src/app/api/orders/weekly/route.ts")
REFUND_ROUTE = Path("apps/os-gateway/src/app/api/admin/orders/[id]/refund/route.ts")
ORDERS_TAB = Path("apps/JayeoneOS-Customer/src/components/OrdersTab.tsx")
ORDER_STATUS_ENUM = Path("apps/shared-logic/src/order-status.ts")

APP_ENUM_EXPECTED = {
    "PENDING_HARVEST", "IN_VERIFICATION", "HARVESTED",
    "OUT_FOR_DELIVERY", "COMPLETED", "CANCELLED",
}
UI_CANCELLABLE = {"PENDING_HARVEST", "IN_VERIFICATION"}


def _read(repo_root: Path, rel: Path) -> str | None:
    p = repo_root / rel
    if not p.is_file():
        return None
    return p.read_text(encoding="utf-8", errors="replace")


def _strip_comments(src: str) -> str:
    """Strip TS/SQL comments. The routes scanned here contain no URLs
    ('://'), so a naive line-comment strip cannot eat protocol strings —
    guarded below so the assumption fails loudly rather than silently."""
    if "://" in src:  # pragma: no cover — defensive
        raise AssertionError("comment stripper unsafe: URL-like string present")
    src = re.sub(r"/\*.*?\*/", " ", src, flags=re.DOTALL)
    src = re.sub(r"--[^\n]*", " ", src)
    src = re.sub(r"//[^\n]*", " ", src)
    return src


# --------------------------------------------------------------------- #
# Helpers: final-state SQL contract extraction (chain-reduced, last wins)
# --------------------------------------------------------------------- #

def _final_function_body(migrations_dir: Path, fn_name: str) -> tuple[str, str]:
    """Return (body, source_filename) from the LAST migration that
    CREATEs the function (final state of the chain)."""
    last_body = ""
    last_file = ""
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(
            r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"
            + re.escape(fn_name)
            + r"\s*\(.*?\).*?AS\s*(\$[A-Za-z_0-9]*\$)(.*?)\1",
            sql, re.DOTALL | re.IGNORECASE,
        ):
            last_body = m.group(2)
            last_file = migration.name
    return last_body, last_file


def _final_check_vocabulary(
    migrations_dir: Path, column: str, table: str = "orders"
) -> set[str]:
    """Vocabulary of the LAST CHECK constraint written for `column` on the
    given table across the chain (inline CREATE TABLE CHECKs and
    ALTER TABLE ... ADD CONSTRAINT CHECKs both match; last wins).

    Table attribution is positional: the nearest ALTER TABLE <t> /
    CREATE TABLE <t> declaration BEFORE the CHECK match owns it. Before
    #35 this scan was table-blind — two tables carrying a same-named
    constrained column (orders.status vs payouts.status) silently
    shadowed each other by filename order, mis-attributing the payouts
    queue vocabulary to orders (d1/d2/d6 false DRIFTs).
    """
    vocab: set[str] = set()
    table_decl = re.compile(
        r"(?:ALTER\s+TABLE|CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?)\s+"
        r"(?:public\.)?([A-Za-z_][A-Za-z0-9_]*)",
        re.IGNORECASE,
    )
    pattern = re.compile(
        r"CHECK\s*\(\s*" + re.escape(column) + r"\s+IN\s*\((.*?)\)",
        re.DOTALL | re.IGNORECASE,
    )
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        decls = list(table_decl.finditer(sql))
        for m in pattern.finditer(sql):
            if column == "status" and "payment_status" in m.group(0)[:40]:
                continue  # payment_status CHECK matched by loose prefix
            owner = None
            for d in decls:
                if d.end() <= m.start():
                    owner = d.group(1).lower()
                else:
                    break
            if owner != table:
                continue
            vocab = set(re.findall(r"'([A-Za-z_]+)'", m.group(1)))
    return vocab


def _order_status_enum(repo_root: Path) -> set[str] | None:
    src = _read(repo_root, ORDER_STATUS_ENUM)
    if src is None:
        return None
    m = re.search(r"export\s+enum\s+OrderStatus\s*\{(.*?)\}", src, re.DOTALL)
    if not m:
        return set()
    return set(re.findall(r"=\s*'([A-Za-z_]+)'", m.group(1)))


# --------------------------------------------------------------------- #
# D1 — DB status vocabulary covers the app enum
# --------------------------------------------------------------------- #

def test_d1_db_status_check_covers_app_enum(repo_root: Path, migrations_dir: Path) -> None:
    enum_vals = _order_status_enum(repo_root)
    if enum_vals is None:
        pytest.skip("apps/shared-logic/src/order-status.ts not on this branch")
    vocab = _final_check_vocabulary(migrations_dir, "status")
    assert vocab, "D1 VERIFY: no orders.status CHECK found in the chain"
    missing = enum_vals - vocab
    assert not missing, (
        f"D1 DRIFT: orders.status CHECK vocabulary {sorted(vocab)} is missing "
        f"app-enum values {sorted(missing)} — any write of those statuses "
        "violates the constraint, and UI branches for them are dead."
    )


# --------------------------------------------------------------------- #
# D2 / D8 — RPC whitelist: real vocabulary, pinned to the UI set
# --------------------------------------------------------------------- #

def test_d2_rpc_whitelist_is_real_and_pinned(repo_root: Path, migrations_dir: Path) -> None:
    body, source = _final_function_body(migrations_dir, CANCEL_RPC)
    assert body, "D2 VERIFY: cancel RPC not found in the chain"

    m = re.search(
        r"v_status\s+NOT\s+IN\s*\(([^)]*)\)", body, re.IGNORECASE
    ) or re.search(
        r"status\s+IN\s*\(([^)]*?)\)\s*\n?\s*RETURNING", body, re.IGNORECASE
    )
    assert m, "D2 DRIFT: cancellable whitelist not found in the final RPC body"
    whitelist = set(re.findall(r"'([A-Za-z_]+)'", m.group(1)))
    assert whitelist == UI_CANCELLABLE, (
        f"D2/D8 DRIFT: RPC cancellable set {sorted(whitelist)} != the UI "
        f"cancellable set {sorted(UI_CANCELLABLE)} ({source})"
    )

    vocab = _final_check_vocabulary(migrations_dir, "status")
    phantoms = whitelist - vocab
    assert not phantoms, (
        f"D2 DRIFT: RPC whitelist compares statuses that the DB CHECK can "
        f"never hold: {sorted(phantoms)} ({source})"
    )


def test_d2b_rpc_body_has_no_phantom_status_literals(migrations_dir: Path) -> None:
    body, source = _final_function_body(migrations_dir, CANCEL_RPC)
    assert body, "D2b VERIFY: cancel RPC not found in the chain"
    stripped = _strip_comments(body)
    for phantom in ("'DELIVERED'", "'REFUNDED'", "'PENDING'"):
        assert phantom not in stripped, (
            f"D2 DRIFT: final cancel RPC body ({source}) compares phantom "
            f"orders.status literal {phantom} — vocabulary drift"
        )


# --------------------------------------------------------------------- #
# D3 — RPC ownership check + least privilege
# --------------------------------------------------------------------- #

def test_d3_rpc_ownership_and_least_privilege(migrations_dir: Path) -> None:
    body, source = _final_function_body(migrations_dir, CANCEL_RPC)
    assert body, "D3 VERIFY: cancel RPC not found in the chain"

    sql = ""
    for migration in sorted(migrations_dir.glob("*.sql")):
        if migration.name == source:
            sql = migration.read_text(encoding="utf-8", errors="replace")
    assert sql, "D3 VERIFY: source migration text unavailable"

    stripped = _strip_comments(sql)
    assert "auth.uid()" in stripped, (
        "D3 DRIFT: SECURITY DEFINER cancel RPC has no auth.uid() ownership "
        "check — direct PostgREST callers bypass route-level IDOR checks"
    )
    assert "public.customers" in stripped, (
        "D3 DRIFT: ownership must resolve orders.customer_id -> "
        "customers.user_id (orders has no user_id column)"
    )
    assert re.search(
        r"REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\." + re.escape(CANCEL_RPC)
        + r".*FROM.*authenticated",
        stripped, re.IGNORECASE | re.DOTALL,
    ), (
        "D3 DRIFT: EXECUTE is still granted to authenticated — the RPC is "
        "callable via PostgREST by any logged-in user"
    )


# --------------------------------------------------------------------- #
# D4 — payment_status vocabulary covers the refund lock
# --------------------------------------------------------------------- #

def test_d4_payment_status_covers_refund_lock(migrations_dir: Path) -> None:
    vocab = _final_check_vocabulary(migrations_dir, "payment_status")
    assert vocab, "D4 VERIFY: no payment_status CHECK found in the chain"
    assert "REFUND_INITIATED" in vocab, (
        f"D4 DRIFT: payment_status CHECK {sorted(vocab)} lacks "
        "REFUND_INITIATED — the admin refund route's optimistic-lock UPDATE "
        "violates the constraint on every call (refund flow dead)"
    )


# --------------------------------------------------------------------- #
# D5 — cancel route ownership via the REAL column contract
# --------------------------------------------------------------------- #

def test_d5_cancel_route_ownership_via_customers(repo_root: Path) -> None:
    src = _read(repo_root, CANCEL_ROUTE)
    assert src, "D5 VERIFY: cancel route not found"
    nc = _strip_comments(src)

    assert "order.user_id" not in nc, (
        "D5 DRIFT: cancel route reads orders.user_id — that column does not "
        "exist (ownership is orders.customer_id -> customers.user_id), so "
        "PostgREST errors and every cancel attempt 404s (route dead)"
    )
    assert ".from('customers')" in nc, (
        "D5 DRIFT: cancel route must resolve ownership through the "
        "customers table"
    )
    assert "user_id !== user.id" in nc, (
        "D5 DRIFT: cancel route must compare customers.user_id against the "
        "session user id"
    )


# --------------------------------------------------------------------- #
# D6 — weekly route status filter uses real vocabulary
# --------------------------------------------------------------------- #

def test_d6_weekly_route_status_filter_vocabulary(repo_root: Path, migrations_dir: Path) -> None:
    src = _read(repo_root, WEEKLY_ROUTE)
    assert src, "D6 VERIFY: weekly route not found"
    nc = _strip_comments(src)

    m = re.search(r"\.in\(\s*'status'\s*,\s*\[([^\]]*)\]", nc)
    assert m, "D6 VERIFY: weekly route status filter not found"
    literals = set(re.findall(r"'([A-Za-z_]+)'", m.group(1)))
    vocab = _final_check_vocabulary(migrations_dir, "status")
    phantoms = literals - vocab
    assert not phantoms, (
        f"D6 DRIFT: weekly route filters statuses the DB CHECK can never "
        f"hold: {sorted(phantoms)} — silent dead filter branch"
    )


# --------------------------------------------------------------------- #
# D7 — refund route payment_status vocabulary
# --------------------------------------------------------------------- #

def test_d7_refund_route_payment_status_vocabulary(repo_root: Path) -> None:
    src = _read(repo_root, REFUND_ROUTE)
    assert src, "D7 VERIFY: refund route not found"
    nc = _strip_comments(src)

    assert "'COMPLETED'" not in nc, (
        "D7 DRIFT: refund route compares payment_status against an "
        "order.status value — dead branch (payment_status has no such value)"
    )
    assert "payment_status: 'REFUND_INITIATED'" in nc, (
        "D7 VERIFY: refund route no longer locks REFUND_INITIATED"
    )
    assert "payment_status !== 'PAID'" in nc, (
        "D7 VERIFY: refund eligibility check (PAID only) not found"
    )


# --------------------------------------------------------------------- #
# D8 — OrdersTab cancellable set matches the RPC whitelist
# --------------------------------------------------------------------- #

def test_d8_orders_tab_cancellable_set_matches_rpc(repo_root: Path, migrations_dir: Path) -> None:
    src = _read(repo_root, ORDERS_TAB)
    if src is None:
        pytest.skip("OrdersTab.tsx (customer app) not on this branch")
    referenced = set(re.findall(r"OrderStatus\.([A-Za-z_]+)", src))
    assert UI_CANCELLABLE <= referenced, (
        f"D8 DRIFT: OrdersTab must reference the cancellable statuses "
        f"{sorted(UI_CANCELLABLE)}; found {sorted(referenced)}"
    )
    # and every referenced status must exist in the app enum
    enum_vals = _order_status_enum(repo_root)
    if enum_vals is not None:
        phantoms = referenced - enum_vals
        assert not phantoms, (
            f"D8 DRIFT: OrdersTab references OrderStatus members absent "
            f"from the shared enum: {sorted(phantoms)}"
        )


# --------------------------------------------------------------------- #
# DB-backed behavioral probes (skip honestly without a database)
# --------------------------------------------------------------------- #

@pytest.fixture
def _db_shape(real_postgres: str, migration_failures) -> str:
    """Require the orders chain to exist, and require THIS migration to
    have applied cleanly."""
    import psycopg2

    mine = [f for f, _s, _e in migration_failures
            if f.startswith("20260826")]
    assert not mine, (
        f"20260826 migration failed to apply: {mine[:2]}"
    )

    conn = psycopg2.connect(real_postgres)
    cur = conn.cursor()
    cur.execute("SELECT to_regclass('public.orders') IS NOT NULL")
    ok = cur.fetchone()[0]
    cur.close()
    conn.close()
    if not ok:
        pytest.skip(
            "public.orders unavailable (init schema needs auth.users; "
            "run against `supabase start` or a Supabase-shaped database)"
        )
    return real_postgres


@pytest.fixture
def _auth_shim(_db_shape: str) -> str:
    """On vanilla Postgres create an auth schema shim (auth.users table +
    auth.uid() backed by a claims table). On real Supabase, use the real
    auth schema and request.jwt.claims."""
    import psycopg2

    conn = psycopg2.connect(_db_shape)
    cur = conn.cursor()
    # to_regprocedure, NOT to_regproc: for zero-argument schema-qualified
    # functions to_regproc('auth.uid()') resolves to NULL on vanilla Postgres
    # (regproc's positional-args parser quirk) — a false "no auth schema"
    # signal that silently switched the whole suite onto the shim path.
    cur.execute("SELECT to_regprocedure('auth.uid()') IS NOT NULL")
    has_real = cur.fetchone()[0]
    if not has_real:
        cur.execute("CREATE SCHEMA IF NOT EXISTS auth")
        cur.execute(
            "CREATE TABLE IF NOT EXISTS auth.users "
            "(id UUID PRIMARY KEY, email TEXT)"
        )
        cur.execute(
            "CREATE TABLE IF NOT EXISTS _eval_jwt_claims (sub UUID)"
        )
        cur.execute(
            "CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID "
            "LANGUAGE sql STABLE AS "
            "$$ SELECT COALESCE((SELECT sub FROM _eval_jwt_claims LIMIT 1), NULL) $$"
        )
        # grant execute to authenticated on the shim so role switching works
        cur.execute(
            "GRANT USAGE ON SCHEMA auth TO authenticated, PUBLIC"
        )
        cur.execute(
            "GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, PUBLIC"
        )
        # orders/ RPC visibility for the authenticated role
        cur.execute("GRANT SELECT ON public.orders TO authenticated, PUBLIC")
    conn.commit()
    cur.close()
    conn.close()
    return _db_shape


@pytest.fixture
def _seeded(_auth_shim: str) -> dict:
    """Seed auth.users x2, farmer, product (qty 100), coupon, owner
    customer, and one PENDING_HARVEST order with one item. Returns ids."""
    import psycopg2

    owner_uid, attacker_uid = uuid.uuid4(), uuid.uuid4()
    customer_id, farmer_id = uuid.uuid4(), uuid.uuid4()
    product_id, order_id = uuid.uuid4(), uuid.uuid4()
    coupon_code = f"R7EVAL{uuid.uuid4().hex[:8].upper()}"

    conn = psycopg2.connect(_auth_shim)
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO auth.users (id, email) VALUES (%s, %s), (%s, %s)",
        (owner_uid, "r7owner@eval.test", attacker_uid, "r7attacker@eval.test"),
    )
    cur.execute(
        "INSERT INTO public.customers (id, user_id, full_name, phone_number) "
        "VALUES (%s, %s, 'R7 Owner', %s)",
        (customer_id, owner_uid, f"9{uuid.uuid4().int % 90000000000000:014d}"[:10]),
    )
    cur.execute(
        "INSERT INTO public.farmers (id, user_id, name, phone) "
        "VALUES (%s, %s, 'R7 Farmer', '9876543211')",
        (farmer_id, attacker_uid),
    )
    cur.execute(
        "INSERT INTO public.products (id, farmer_id, name, price_per_unit, "
        "available_quantity, unit) VALUES (%s, %s, 'R7 Tomatoes', 5000, 100, 'kg')",
        (product_id, farmer_id),
    )
    cur.execute(
        "INSERT INTO public.coupons (code, discount_type, discount_value, "
        "current_uses) VALUES (%s, 'fixed', 1000, 3)",
        (coupon_code,),
    )
    cur.execute(
        "INSERT INTO public.orders (id, customer_id, customer_name, "
        "customer_phone, customer_address, status, total_amount, coupon_code) "
        "VALUES (%s, %s, 'R7 Owner', '9999999999', 'R7 Address', "
        "'PENDING_HARVEST', 10000, %s)",
        (order_id, customer_id, coupon_code),
    )
    cur.execute(
        "INSERT INTO public.order_items (order_id, product_id, product_name, "
        "quantity, price_locked) "
        "VALUES (%s, %s, 'R7 Tomatoes', 5, 5000)",
        (order_id, product_id),
    )
    conn.commit()
    cur.close()
    conn.close()
    return {
        "url": _auth_shim,
        "owner_uid": str(owner_uid),
        "attacker_uid": str(attacker_uid),
        "customer_id": str(customer_id),
        "product_id": str(product_id),
        "order_id": str(order_id),
        "coupon_code": coupon_code,
    }


def _rpc_cancel(url: str, order_id: str, as_uid: str | None = None,
                persist: bool = False) -> dict:
    """Call the cancel RPC. If as_uid is set, run as the authenticated role
    with that JWT subject (simulates a direct PostgREST caller). If persist
    is True, COMMIT the effects; otherwise ROLLBACK (pure probe)."""
    import psycopg2

    shim = False
    conn = psycopg2.connect(url)
    cur = conn.cursor()
    # to_regprocedure for the same zero-arg resolution reason as _auth_shim.
    cur.execute("SELECT to_regprocedure('auth.uid()') IS NOT NULL")
    has_real = cur.fetchone()[0]
    cur.close()
    conn.close()
    shim = not has_real

    if shim and as_uid is not None:
        conn = psycopg2.connect(url)
        cur = conn.cursor()
        cur.execute("DELETE FROM _eval_jwt_claims")
        cur.execute(
            "INSERT INTO _eval_jwt_claims (sub) VALUES (%s)", (as_uid,)
        )
        conn.commit()
        cur.close()
        conn.close()

    conn = psycopg2.connect(url)
    cur = conn.cursor()
    try:
        cur.execute("BEGIN")
        if as_uid is not None:
            # Least-privilege probe in BOTH modes: run as the authenticated
            # role regardless of shim vs real auth.uid(). The old code only
            # SET ROLE on the real-Supabase path — on the shim path the call
            # silently ran as the superuser, so the T3a InsufficientPrivilege
            # assertion could never fire (the test never executed pre-harness
            # fix, so the defect was invisible).
            cur.execute("SET LOCAL ROLE authenticated")
            if not shim:
                cur.execute(
                    "SELECT set_config('request.jwt.claims', %s, true)",
                    (json.dumps({"sub": as_uid}),),
                )
        cur.execute(
            "SELECT public." + CANCEL_RPC + "(%s)", (order_id,)
        )
        result = cur.fetchone()[0]
        cur.execute("COMMIT" if persist else "ROLLBACK")
        return result
    finally:
        conn.rollback()
        cur.close()
        conn.close()
        if shim and as_uid is not None:
            conn = psycopg2.connect(url)
            cur = conn.cursor()
            cur.execute("DELETE FROM _eval_jwt_claims")
            conn.commit()
            cur.close()
            conn.close()


def test_db_state_machine(_seeded: dict) -> None:
    """End-to-end cancel contract on a live database."""
    import psycopg2
    import psycopg2.errors as pg_errors

    url = _seeded["url"]
    order_id = _seeded["order_id"]

    # T3a: least privilege — the authenticated role cannot execute the RPC
    # at all (direct PostgREST surface closed by the REVOKE)
    with pytest.raises(pg_errors.InsufficientPrivilege):
        _rpc_cancel(url, order_id, as_uid=_seeded["attacker_uid"])

    # T3b: defense layer 2 — even with EXECUTE re-granted (e.g. by a future
    # regression), a foreign authenticated caller is rejected with an
    # opaque reason (in-RPC ownership check)
    conn = psycopg2.connect(url)
    cur = conn.cursor()
    cur.execute(
        "GRANT EXECUTE ON FUNCTION public." + CANCEL_RPC + "(UUID) "
        "TO authenticated"
    )
    conn.commit()
    cur.close()
    conn.close()
    try:
        result = _rpc_cancel(url, order_id, as_uid=_seeded["attacker_uid"])
        assert result == {"success": False, "reason": "order_not_found"}, (
            f"D3 BYPASS: foreign authenticated caller got {result} — the "
            "in-RPC ownership check must reject non-owners opaquely"
        )
    finally:
        conn = psycopg2.connect(url)
        cur = conn.cursor()
        cur.execute(
            "REVOKE EXECUTE ON FUNCTION public." + CANCEL_RPC + "(UUID) "
            "FROM authenticated"
        )
        conn.commit()
        cur.close()
        conn.close()

    # T2: terminal status rejection
    conn = psycopg2.connect(url)
    cur = conn.cursor()
    cur.execute(
        "UPDATE public.orders SET status = 'COMPLETED' WHERE id = %s",
        (order_id,),
    )
    cur.execute(
        "SELECT available_quantity FROM public.products WHERE id = %s",
        (_seeded["product_id"],),
    )
    qty_before = float(cur.fetchone()[0])
    cur.execute(
        "SELECT current_uses FROM public.coupons WHERE code = %s",
        (_seeded["coupon_code"],),
    )
    uses_before = cur.fetchone()[0]
    conn.commit()
    cur.close()
    conn.close()

    result = _rpc_cancel(url, order_id)  # service-role semantics
    assert result == {"success": False, "reason": "order_not_cancellable"}, (
        f"D2 BYPASS: completed order was cancellable ({result}) — refund + "
        "stock restore on delivered orders"
    )

    # T6: OUT_FOR_DELIVERY also rejected
    conn = psycopg2.connect(url)
    cur = conn.cursor()
    cur.execute(
        "UPDATE public.orders SET status = 'OUT_FOR_DELIVERY' WHERE id = %s",
        (order_id,),
    )
    conn.commit()
    cur.close()
    conn.close()
    result = _rpc_cancel(url, order_id)
    assert result == {"success": False, "reason": "order_not_cancellable"}

    # T1: owner (service role) cancels a PENDING_HARVEST order —
    # stock restored, coupon released, status flipped
    conn = psycopg2.connect(url)
    cur = conn.cursor()
    cur.execute(
        "UPDATE public.orders SET status = 'PENDING_HARVEST' WHERE id = %s",
        (order_id,),
    )
    conn.commit()
    cur.close()
    conn.close()

    result = _rpc_cancel(url, order_id, persist=True)  # service-role cancel
    assert result == {"success": True}, f"T1 FAIL: {result}"

    conn = psycopg2.connect(url)
    cur = conn.cursor()
    cur.execute(
        "SELECT status, cancelled_at IS NOT NULL FROM public.orders "
        "WHERE id = %s", (order_id,)
    )
    status, cancelled_at_set = cur.fetchone()
    assert (status, cancelled_at_set) == ("CANCELLED", True)
    cur.execute(
        "SELECT available_quantity FROM public.products WHERE id = %s",
        (_seeded["product_id"],),
    )
    assert float(cur.fetchone()[0]) == qty_before + 5, "stock not restored"
    cur.execute(
        "SELECT current_uses FROM public.coupons WHERE code = %s",
        (_seeded["coupon_code"],),
    )
    assert cur.fetchone()[0] == uses_before - 1, "coupon not released"
    cur.close()
    conn.close()


def test_db_new_vocabularies_are_writable(_db_shape: str) -> None:
    """D1/D4: the extended vocabularies accept the new values."""
    import psycopg2

    conn = psycopg2.connect(_db_shape)
    cur = conn.cursor()
    order_id = uuid.uuid4()
    try:
        cur.execute(
            "INSERT INTO public.orders (id, customer_name, "
            "customer_phone, customer_address, status, total_amount) "
            "VALUES (%s, 'R7 Vocab', '9888777766', 'R7 Addr', "
            "'IN_VERIFICATION', 10000)",
            (order_id,),
        )
    except Exception as e:
        conn.rollback()
        assert False, f"D1 DRIFT: IN_VERIFICATION rejected by CHECK: {e}"
    try:
        cur.execute(
            "UPDATE public.orders SET payment_status = 'REFUND_INITIATED' "
            "WHERE id = %s", (order_id,)
        )
    except Exception as e:
        conn.rollback()
        assert False, f"D4 DRIFT: REFUND_INITIATED rejected by CHECK: {e}"
    conn.rollback()  # probe only; do not persist
    cur.close()
    conn.close()
