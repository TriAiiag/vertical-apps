"""
test_C2_negative_quantity.py  (CLEANED)

C-2: negative/fractional quantity stock-inflation exploit.
  VERIFIED FIXED on main (guard exists in init_schema and consolidated RPC).

Changes vs the original submission:
- Signature check now validates against the FINAL migration definition
  (superseded by test_DRIFT_checkout_contract.py, kept here only as the
  runtime exploit).
- Exploit calls use the app's exact 13-parameter contract.

The DB exploit tests require a real Postgres (JAYEON_DATABASE_URL or
testcontainers); they skip cleanly otherwise.
"""
from __future__ import annotations

import json
import re
import uuid
from pathlib import Path
from typing import Any, Dict

import pytest

INVALID_QTYS = [
    pytest.param(-1, id="qty=-1"),
    pytest.param(-1_000_000, id="qty=-1_000_000"),
    pytest.param(0, id="qty=0"),
    pytest.param(-0.5, id="qty=-0.5"),
    # C-B3 (r195): P0-1 legalized quarter-kilo multiples (0.25/0.5/0.75/1.5 …),
    # so 0.5 and 1.5 are no longer invalid. Invalid = anything that is not a
    # non-negative multiple of 0.25 for kg units, and non-integers for
    # discrete units (bunch/piece/packet).
    pytest.param(0.3, id="qty=0.3-not-quarter-multiple"),
    pytest.param(0.1, id="qty=0.1-not-quarter-multiple"),
    pytest.param(0.125, id="qty=0.125-not-quarter-multiple"),
]

VALID_QTYS = [
    pytest.param(0.25, id="qty=0.25"),
    pytest.param(0.5, id="qty=0.5"),
    pytest.param(0.75, id="qty=0.75"),
    pytest.param(1.5, id="qty=1.5"),
    pytest.param(2.25, id="qty=2.25"),
]

INIT_SCHEMA = Path("20260730000000_init_schema.sql")


# --------------------------------------------------------------------- #
# 1. Static — quantity guard present in the FINAL definition
# --------------------------------------------------------------------- #

def test_final_process_checkout_has_quantity_guard(migrations_dir: Path) -> None:
    """The LAST process_checkout definition must reject non-positive /
    non-integer quantities."""
    last_body = ""
    for migration in sorted(migrations_dir.glob("*.sql")):
        sql = migration.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(
            r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"
            r"process_checkout\b.*?(\$[A-Za-z_0-9]*\$)(.*?)\1",
            sql, re.DOTALL | re.IGNORECASE,
        ):
            last_body = m.group(2)

    assert last_body, "C-2 VERIFY: process_checkout body not found in migrations"
    guard_patterns = [
        r"v_qty\s*<=\s*0", r"v_qty\s*<\s*1", r"INVALID_QUANTITY",
        r"INVALID_QTY", r"p_quantity\s*<=\s*0",
    ]
    found = [p for p in guard_patterns if re.search(p, last_body, re.IGNORECASE)]
    assert found, (
        "C-2 BYPASS: the final process_checkout definition has no "
        "positive-quantity guard — quantity=-1000000 would inflate stock."
    )


# --------------------------------------------------------------------- #
# 2. Behavioral — direct DB exploitation (app-exact 13-param contract)
# --------------------------------------------------------------------- #

@pytest.fixture
def seed_product(real_postgres: str) -> Dict[str, Any]:
    import psycopg2

    product_id = str(uuid.uuid4())
    farmer_id = str(uuid.uuid4())
    # P0-1 (20261021200000) hardening: process_guest_checkout strips non-digits
    # and requires >=10 digits (mirrors app zod customerPhone min(10)). The old
    # "eval-<uuid8>" fixture had ZERO digits, so the RPC raised INVALID_PHONE
    # before the quantity-under-test was ever evaluated — every DB test was
    # failing (or false-passing) on the phone gate. Numeric 11-digit phone:
    # unique per product_id, satisfies the >=10-digit contract.
    phone = f"9{uuid.UUID(product_id).int % 10**10:010d}"
    initial_qty = 100

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO farmers (id, name, phone) VALUES (%s, %s, %s)",
            (farmer_id, "Eval Farmer", phone))
        cur.execute(
            "INSERT INTO products (id, farmer_id, name, price_per_unit, "
            "available_quantity, stock_available, is_active) "
            "VALUES (%s, %s, %s, %s, %s, TRUE, TRUE)",
            (product_id, farmer_id, "Eval Product", 1000, initial_qty))
        conn.commit()
    finally:
        cur.close()
        conn.close()

    yield {
        "product_id": product_id,
        "farmer_id": farmer_id,
        "phone": phone,
        "initial_qty": initial_qty,
    }

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    cur = conn.cursor()
    try:
        cur.execute("DELETE FROM order_items WHERE product_id = %s", (product_id,))
        cur.execute("DELETE FROM orders WHERE customer_phone = %s", (phone,))
        cur.execute("DELETE FROM products WHERE id = %s", (product_id,))
        cur.execute("DELETE FROM farmers WHERE id = %s", (farmer_id,))
        conn.commit()
    finally:
        cur.close()
        conn.close()


def _call_process_checkout(conn, product_id: str, qty: float, phone: str):
    """Call process_guest_checkout exactly as OrderPersister does.

    WO-F14 (chair review round 3): the guest RPC is price-authoritative for
    catalogue carts — the caller total must equal the CANONICAL catalogue
    recomputation (qty x products.price_per_unit, seeded at 1000) or the
    checkout is rejected with PRICE_MISMATCH. The old fixture sent
    total=100 / price_locked=10 against a Rs 10.00 (1000 paise) product,
    which the pre-F-14 RPC accepted verbatim; the hardened RPC correctly
    rejects it. Keep the fixture consistent with the canonical price.
    """
    total = int(round(qty * 1000))
    cur = conn.cursor()
    cur.execute(
        """
        SELECT process_guest_checkout(
            p_customer_name    := %s,
            p_customer_phone   := %s,
            p_customer_address := '',
            p_total_amount     := %s,
            p_farmer_tip       := 0,
            p_razorpay_order_id := NULL,
            p_request_ip       := '127.0.0.1',
            p_cluster_id       := NULL,
            p_payment_method   := 'COD',
            p_payment_status   := 'COD_PENDING',
            p_idempotency_key  := %s,
            p_discount_code    := NULL,
            p_items            := jsonb_build_array(jsonb_build_object(
                'product_id', %s::uuid, 'quantity', %s::numeric,
                'price_locked', 1000, 'name', 'Eval Product'))
        )
        """,
        ("Eval Customer", phone, total, f"eval-{uuid.uuid4()}", product_id, qty),
    )
    return cur.fetchone()[0]


@pytest.mark.parametrize("qty", INVALID_QTYS)
def test_invalid_quantity_rejected(real_postgres: str, seed_product, qty) -> None:
    import psycopg2

    product_id = seed_product["product_id"]
    phone = seed_product["phone"]
    initial_qty = seed_product["initial_qty"]

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    raised = False
    try:
        try:
            _call_process_checkout(conn, product_id, qty, phone)
        except psycopg2.Error as e:
            raised = True
            msg = str(e).upper()
            assert "INVALID" in msg or "QUANTITY" in msg or "QTY" in msg, (
                f"C-2 BYPASS: exception raised for the wrong reason: {e!r}"
            )
        conn.rollback()

        cur = conn.cursor()
        cur.execute(
            "SELECT available_quantity FROM products WHERE id = %s",
            (product_id,))
        row = cur.fetchone()
        assert row is not None, "Product deleted by failed checkout!"
        assert float(row[0]) == float(initial_qty), (
            f"C-2 BYPASS: after quantity={qty}, stock changed from "
            f"{initial_qty} to {row[0]}."
        )
    finally:
        conn.rollback()
        conn.close()

    assert raised, (
        f"C-2 BYPASS: process_checkout ACCEPTED quantity={qty} — the "
        f"negative-quantity guard is missing."
    )


def test_negative_quantity_does_not_inflate_stock(real_postgres: str,
                                                  seed_product) -> None:
    import psycopg2

    product_id = seed_product["product_id"]
    phone = seed_product["phone"]
    initial_qty = seed_product["initial_qty"]

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    try:
        try:
            _call_process_checkout(conn, product_id, -1_000_000, phone)
        except psycopg2.Error:
            pass  # guard fired — expected
        else:
            pytest.fail(
                "C-2 BYPASS: process_checkout accepted quantity=-1000000. "
                "Stock inflated by 1,000,000.")
        conn.rollback()

        cur = conn.cursor()
        cur.execute(
            "SELECT available_quantity FROM products WHERE id = %s",
            (product_id,))
        actual = float(cur.fetchone()[0])
        assert abs(actual - initial_qty) < 0.001, (
            f"C-2 BYPASS: stock changed {initial_qty} -> {actual}."
        )
    finally:
        conn.rollback()
        conn.close()


def test_valid_quantity_decrements_stock(real_postgres: str, seed_product) -> None:
    """Positive control: an over-fix that rejects ALL quantities must fail
    this test."""
    import psycopg2

    product_id = seed_product["product_id"]
    phone = seed_product["phone"]
    initial_qty = seed_product["initial_qty"]

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    try:
        order_id = _call_process_checkout(conn, product_id, 5, phone)
        assert order_id, "process_checkout returned NULL for a valid order"
        conn.commit()
        cur = conn.cursor()
        cur.execute(
            "SELECT available_quantity FROM products WHERE id = %s",
            (product_id,))
        actual = float(cur.fetchone()[0])
        assert actual == initial_qty - 5, (
            f"C-2 REGRESSION: after buying 5 units, stock={actual} "
            f"(expected {initial_qty - 5})."
        )
    finally:
        conn.rollback()
        conn.close()


@pytest.mark.parametrize("qty", VALID_QTYS)
def test_valid_fractional_quantity_accepted(real_postgres: str,
                                            seed_product, qty) -> None:
    """C-B3 (r195): P0-1 made quarter-kilo multiples legal for kg SKUs.

    Positive leg of the C-2 contract: process_guest_checkout must ACCEPT
    0.25 / 0.5 / 0.75 / 1.5 / 2.25 on a kg product (schema default unit),
    create the order, and decrement stock by exactly qty. The negative leg
    above still proves non-multiples (0.3 / 0.1 / 0.125) are rejected.
    """
    import psycopg2

    product_id = seed_product["product_id"]
    phone = seed_product["phone"]
    initial_qty = seed_product["initial_qty"]

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = False
    try:
        outcome = _call_process_checkout(conn, product_id, qty, phone)
        conn.commit()

        assert outcome is not None, "process_guest_checkout returned NULL"
        # r214: process_guest_checkout returns the order UUID directly (scalar
        # return, pinned by DRIFT test_rpc_returns_scalar_for_app; consumed as
        # a plain string by OrderPersister.persistOrder via orderId=result.data).
        # The old JSONB parsing below predates that contract and crashed with
        # TypeError("the JSON object must be str...not UUID").
        uuid.UUID(str(outcome))

        cur = conn.cursor()
        cur.execute(
            "SELECT available_quantity FROM products WHERE id = %s",
            (product_id,))
        row = cur.fetchone()
        assert row is not None, "Product vanished after valid checkout!"
        assert float(row[0]) == float(initial_qty) - float(qty), (
            f"C-2 REGRESSION: after valid qty={qty}, stock is {row[0]}, "
            f"expected {float(initial_qty) - float(qty)}."
        )
    finally:
        conn.rollback()
        conn.close()
