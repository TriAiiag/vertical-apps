"""
test_DRIFT_checkout_contract.py  (NEW — the real bugs)

These tests verify the app<->schema CONTRACT across the final state of the
migration chain. They were the actual P0s missed by both the repo's grep
evals AND the original behavioral submission:

  DRIFT-1: OrderPersister calls process_checkout with 13 named params and
           treats the result as a string (orderId.slice(-6)), but the LAST
           migration defining process_checkout (20260818100004) drops all
           overloads and recreates an 11-param single-product JSONB variant.
           On any database built from the canonical chain, EVERY checkout
           fails with 'function public.process_checkout(...) does not
           exist' (PostgREST 40418).

  DRIFT-2: OrderPersister.cacheResponse writes checkout_idempotency.response_body;
           the table defines the column as `response` (init_schema:233).
           Every idempotency-cache insert fails at runtime.

  DRIFT-3: The consolidated process_checkout body references phantom
           columns (customers.name, customers.phone, order_items.unit_price)
           that the init_schema never created — it would fail even if the
           signature matched.

Falsifiability (Phase-10 rule — demonstrated in REVIEW-NOTES.md):
  - On unpatched main (migrations through 20260823): DRIFT-1/2/3 FAIL.
  - With 20260824000000_fix_process_checkout_contract_and_idempotency_columns.sql
    applied: all PASS.
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

PERSISTER_REL = Path(
    "apps/os-gateway/src/features/checkout/order-persister.ts")


def _read(repo_root: Path, rel: Path) -> str:
    p = repo_root / rel
    assert p.is_file(), f"Source not found: {p}"
    return p.read_text(encoding="utf-8")


# --------------------------------------------------------------------- #
# Helpers: final-state SQL contract extraction
# --------------------------------------------------------------------- #

def _final_function_definition(migrations_dir: Path, fn_name: str) -> tuple:
    """Return (params: list[str], body: str, returns: str) from the LAST
    migration that CREATEs the function (final state of the chain).

    Handles multiple CREATE statements within one file by keeping the last.
    """
    last_sig: str | None = None
    last_body: str = ""
    last_returns: str = ""
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        # find all CREATE ... FUNCTION fn_name( ... ) ... AS $tag$ body $tag$
        for m in re.finditer(
            (r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"
             + re.escape(fn_name)
             + r"\s*\((?P<sig>.*?)\)\s*(?:RETURNS\s+(?P<ret>[\w.]+))?.*?AS\s*"
               r"(?P<tag>\$[A-Za-z_0-9]*\$)(?P<body>.*?)(?P=tag)"),
            sql, re.DOTALL | re.IGNORECASE,
        ):
            last_sig = m.group("sig")
            last_body = m.group("body")
            last_returns = (m.group("ret") or "").strip()
    return (last_sig or "", last_body, last_returns)


def _extract_param_names(sig: str) -> set:
    params = set()
    for raw in sig.split(","):
        line = raw.strip()
        if not line:
            continue
        first = line.split()[0].lstrip("(")
        if first.startswith("p_"):
            params.add(first)
    return params


def _persister_rpc_keys(repo_root: Path) -> set:
    src = _read(repo_root, PERSISTER_REL)
    m = re.search(
        r"rpc\(\s*['\"]process_checkout['\"]\s*,\s*\{(.*?)\}\s*\)",
        src, re.DOTALL,
    )
    assert m, "process_checkout RPC call not found in order-persister.ts"
    return set(re.findall(r"\b(p_\w+)\s*:", m.group(1)))


def _table_columns(migrations_dir: Path, table: str) -> set:
    """Final-state columns for a table: CREATE TABLE + ALTER ADD/RENAME."""
    cols: set = set()
    renames: dict = {}
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        # CREATE TABLE
        m = re.search(
            rf"CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+(?:public\.)?{table}\s*\((.*?)\)\s*;",
            sql, re.DOTALL | re.IGNORECASE,
        )
        if m:
            body = m.group(1)
            # strip nested parens content (CHECK (...))
            depth = 0
            cleaned = []
            for ch in body:
                if ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                elif depth == 0:
                    cleaned.append(ch)
            flat = "".join(cleaned)
            for line in flat.split(","):
                line = line.strip()
                if not line:
                    continue
                tok = line.split()[0]
                if tok.upper() not in (
                    "PRIMARY", "FOREIGN", "UNIQUE", "CHECK", "CONSTRAINT",
                    "EXCLUDE",
                ):
                    cols.add(tok)
        # ALTER TABLE ... ADD COLUMN
        for am in re.finditer(
            rf"ALTER\s+TABLE\s+(?:public\.)?{table}\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+(\w+)",
            sql, re.IGNORECASE,
        ):
            cols.add(am.group(1))
        for am in re.finditer(
            rf"ALTER\s+TABLE\s+(?:public\.)?{table}\s+ADD\s+COLUMN\s+(\w+)",
            sql, re.IGNORECASE,
        ):
            cols.add(am.group(1))
        # RENAME COLUMN
        for rm in re.finditer(
            rf"ALTER\s+TABLE\s+(?:public\.)?{table}\s+RENAME\s+COLUMN\s+(\w+)\s+TO\s+(\w+)",
            sql, re.IGNORECASE,
        ):
            old, new = rm.group(1), rm.group(2)
            if old in cols:
                cols.discard(old)
            cols.add(new)
            renames[old] = new
    return cols


# --------------------------------------------------------------------- #
# DRIFT-1: signature + return-type contract
# --------------------------------------------------------------------- #

def test_orderpersister_params_match_final_rpc(migrations_dir: Path,
                                               repo_root: Path) -> None:
    sig, _body, _ret = _final_function_definition(migrations_dir, "process_checkout")
    assert sig, (
        "DRIFT-1 VERIFY: no CREATE FUNCTION process_checkout found in the "
        "migration chain — extraction broken or function deleted."
    )
    declared = _extract_param_names(sig)
    passed = _persister_rpc_keys(repo_root)
    assert passed, "DRIFT-1 VERIFY: no p_* keys found in OrderPersister RPC call"

    missing = passed - declared
    assert not missing, (
        f"DRIFT-1 P0: OrderPersister passes {sorted(passed)} but the FINAL "
        f"process_checkout definition (last CREATE in the migration chain) "
        f"declares only {sorted(declared)}. Missing: {sorted(missing)}. "
        f"PostgREST will reject EVERY checkout with 'function "
        f"public.process_checkout(...) does not exist' on any database "
        f"built from the canonical migrations. Align the migration to the "
        f"app contract (see 20260824000000_fix_process_checkout_contract_"
        f"and_idempotency_columns.sql)."
    )


def test_rpc_returns_scalar_for_app(migrations_dir: Path) -> None:
    """OrderPersister does orderId.slice(-6) — the RPC must return a scalar
    (UUID/TEXT), not JSONB."""
    _sig, _body, returns = _final_function_definition(
        migrations_dir, "process_checkout")
    assert returns.upper() in ("UUID", "TEXT", "VARCHAR"), (
        f"DRIFT-1 P0: final process_checkout RETURNS {returns!r}, but "
        f"order-persister.ts:60 calls orderId.slice(-6) — a JSONB object "
        f"would throw TypeError. The app contract requires UUID/TEXT."
    )


# --------------------------------------------------------------------- #
# DRIFT-2: checkout_idempotency column contract
# --------------------------------------------------------------------- #

def test_idempotency_columns_match_app(migrations_dir: Path,
                                       repo_root: Path) -> None:
    cols = _table_columns(migrations_dir, "checkout_idempotency")
    src = _read(repo_root, PERSISTER_REL)

    # Columns the app references by name in cache read/write
    app_cols = set()
    if "response_body" in src:
        app_cols.add("response_body")
    if re.search(r"status_code", src):
        app_cols.add("status_code")

    missing = app_cols - cols
    assert not missing, (
        f"DRIFT-2 P0: OrderPersister references "
        f"checkout_idempotency.{sorted(app_cols)} but the table's final "
        f"columns are {sorted(cols)}. Missing: {sorted(missing)}. Every "
        f"idempotency-cache write fails at runtime with 'column does not "
        f"exist', defeating double-submit protection."
    )


# --------------------------------------------------------------------- #
# DRIFT-3: the final RPC body must reference real columns
# --------------------------------------------------------------------- #

def test_rpc_body_columns_exist(migrations_dir: Path) -> None:
    _sig, body, _ret = _final_function_definition(
        migrations_dir, "process_checkout")
    assert body, "DRIFT-3 VERIFY: could not extract function body"

    checks = [
        ("customers", re.findall(
            r"INSERT\s+INTO\s+(?:public\.)?customers\s*\(([^)]+)\)", body)),
        ("order_items", re.findall(
            r"INSERT\s+INTO\s+(?:public\.)?order_items\s*\(([^)]+)\)", body)),
    ]
    problems = []
    for table, matches in checks:
        final_cols = _table_columns(migrations_dir, table)
        for col_list in matches:
            for col in re.split(r"[,\s]+", col_list):
                col = col.strip()
                if col and col not in final_cols:
                    problems.append(f"{table}.{col}")
    assert not problems, (
        f"DRIFT-3 P0: the final process_checkout body INSERTs into "
        f"non-existent columns: {problems}. The function would fail even "
        f"if the signature matched. Verify against information_schema on "
        f"a migration-built database."
    )


# --------------------------------------------------------------------- #
# Behavioral: live-DB contract verification
# --------------------------------------------------------------------- #

def test_process_checkout_callable_with_app_signature(
    real_postgres: str, migration_failures, repo_root: Path
) -> None:
    """End-to-end: the checkout RPCs are callable exactly as OrderPersister
    calls them, against a migration-built database.

    Post-S-4 (migration 20260825000001) the contract is TWO RPCs:
      * `process_checkout` — authenticated path, derives
        customer identity from auth.uid() IN THE DATABASE (caller-supplied
        customer fields would be an IDOR impersonation vector). WO-F14 adds
        the optional 11th param p_coupon_reservation_id (the server-created
        limited-use reservation UUID) — the app's exact call shape;
      * `process_guest_checkout` — guest COD "Pay on Harvest" path, 13
        params including the verified customer fields, service-role client.

    This test previously pinned the pre-S-4 13-param process_checkout —
    stale since 20260825000001 overwrote it, but invisible because the DB
    path never executed (harness connect bug). Now: (1) the authenticated
    RPC must exist with the app's exact 11-param WO-F14 signature (the
    optional p_coupon_reservation_id was pinned to the stale 10-arg
    identity in the chair's round-3 review — order-persister.ts sends all
    11 named params); (2) the guest RPC must return a UUID and decrement
    stock end-to-end (with a catalogue-authoritative total: F-5 makes the
    guest RPC reject a caller total that mismatches products.price_per_unit)."""
    import psycopg2
    import uuid as _uuid

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    product_id = str(_uuid.uuid4())
    farmer_id = str(_uuid.uuid4())
    # P0-1 (20261021200000) hardening: process_guest_checkout requires a
    # >=10-digit phone (same contract as app zod customerPhone min(10)).
    # Old "eval-<uuid8>" fixture had zero digits -> INVALID_PHONE raised
    # before the signature-under-test ran. See r214 fixture ruling.
    phone = f"9{_uuid.UUID(product_id).int % 10**10:010d}"
    try:
        cur = conn.cursor()

        # (1) Authenticated-path signature pin (the app's exact call shape:
        # order-persister.ts sends these 11 named params via supabaseUser —
        # WO-F14 added the optional p_coupon_reservation_id).
        cur.execute(
            "SELECT pg_get_function_identity_arguments("
            "  to_regprocedure('public.process_checkout("
            "    integer, integer, text, text, uuid, text, text, text, text,"
            "    jsonb, uuid)'))")
        row = cur.fetchone()
        assert row and row[0], (
            "DRIFT-1 P0 (live): process_checkout does not exist with the "
            "app's 11-param WO-F14 signature (order-persister.ts authenticated "
            "path) — checkout would 500 at runtime."
        )

        cur.execute(
            "INSERT INTO farmers (id, name, phone) VALUES (%s,%s,%s)",
            (farmer_id, "Eval Farmer", phone))
        cur.execute(
            "INSERT INTO products (id, farmer_id, name, price_per_unit, "
            "available_quantity, stock_available, is_active) "
            "VALUES (%s,%s,%s,%s,%s,TRUE,TRUE)",
            (product_id, farmer_id, "Eval Product", 1000, 100))

        # (2) Guest-path end-to-end (OrderPersister's guest COD call shape).
        cur.execute(
            """
            SELECT process_guest_checkout(
                p_customer_name    := %s,
                p_customer_phone   := %s,
                p_customer_address := '',
                p_total_amount     := 2000,
                p_farmer_tip       := 0,
                p_razorpay_order_id := NULL,
                p_request_ip       := '127.0.0.1',
                p_cluster_id       := NULL,
                p_payment_method   := 'COD',
                p_payment_status   := 'COD_PENDING',
                p_idempotency_key  := %s,
                p_discount_code    := NULL,
                p_items            := jsonb_build_array(jsonb_build_object(
                    'product_id', %s::uuid, 'quantity', 2,
                    'price_locked', 1000, 'name', 'Eval Product'))
            )
            """,
            ("Eval Customer", phone, f"eval-{_uuid.uuid4()}", product_id),
        )
        order_id = cur.fetchone()[0]
        assert order_id and isinstance(order_id, (_uuid.UUID, str)), (
            f"DRIFT-1 P0 (live): process_guest_checkout returned {order_id!r} — "
            f"expected a UUID scalar."
        )
        cur.execute(
            "SELECT available_quantity FROM products WHERE id = %s",
            (product_id,))
        qty = float(cur.fetchone()[0])
        assert qty == 98.0, f"Stock not decremented: {qty}"
        conn.commit()
    finally:
        # Roll back any aborted transaction before cleanup DELETEs —
        # an earlier failure used to cascade InFailedSqlTransaction here
        # and mask the real assertion.
        conn.rollback()
        cur = conn.cursor()
        cur.execute("DELETE FROM order_items WHERE product_id = %s", (product_id,))
        cur.execute(
            "DELETE FROM orders WHERE customer_phone = %s", (phone,))
        cur.execute("DELETE FROM products WHERE id = %s", (product_id,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (farmer_id,))
        conn.commit()
        conn.close()


def test_checkout_idempotency_cache_writable(real_postgres: str) -> None:
    """DRIFT-2 (live): insert into checkout_idempotency using exactly the
    columns OrderPersister writes."""
    import psycopg2
    key = f"eval-{__import__('uuid').uuid4()}"
    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    try:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO checkout_idempotency (key, response_body, status_code) "
            "VALUES (%s, %s::jsonb, 200) RETURNING key",
            (key, '{"order_id": "test"}'))
        assert cur.fetchone()[0] == key
        conn.commit()
    finally:
        cur = conn.cursor()
        cur.execute("DELETE FROM checkout_idempotency WHERE key = %s", (key,))
        conn.commit()
        conn.close()
