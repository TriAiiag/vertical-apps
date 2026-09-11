"""
test_O7_webhook_fail_open.py

P0 ID
-----
- O-7 : Razorpay webhook handler returns HTTP 200 on internal errors,
        so Razorpay never retries and the customer's payment event is
        silently dropped.

        Specifically, the bug is at webhook/route.ts:102-105:
            if (fetchError || !order) {
                return NextResponse.json({ success: true }); // 200
            }
        — this branch fires on BOTH a genuinely-missing order AND a
        transient DB error during the SELECT. The customer's
        `payment.captured` event is silently dropped, the order is stuck
        in PENDING forever, no DLQ entry is created, and Razorpay never
        retries because the gateway already returned 200.

Exploit
-------
1. Send a webhook for a non-existent order — should return 200 (the
   permanent, "order genuinely missing" case — Razorpay should stop
   retrying).
2. Send a webhook while the DB is unreachable — should return 503 so
   Razorpay retries.
3. Verify a DLQ entry is written for transient failures.

Expected behavior AFTER fix
---------------------------
- Order genuinely missing           -> 200 (permanent error, no retry)
- DB error during SELECT            -> 503 (transient, Razorpay retries)
- DLQ entry created on transient    -> yes
- DLQ monitor cron                  -> present (or at least not silently
                                           accumulating)

Expected behavior BEFORE fix
----------------------------
- Both cases return 200 — transient DB errors silently drop the payment
  event and no DLQ entry is written.

Run
---
    pytest behavioral/tests/test_O7_webhook_fail_open.py -v
"""
from __future__ import annotations

import hashlib
import hmac
import json
import re
import uuid
from pathlib import Path
from typing import Any, Dict

import pytest

WEBHOOK_PATH = "/api/orders/webhook"


# --------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------- #

def _sign(body: str, secret: str) -> str:
    """Compute the Razorpay webhook signature (HMAC-SHA256 hex)."""
    return hmac.new(secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).hexdigest()


def _build_event(
    event_name: str,
    razorpay_order_id: str,
    razorpay_payment_id: str | None = None,
) -> Dict[str, Any]:
    payment_id = razorpay_payment_id or f"pay_{uuid.uuid4().hex[:14]}"
    return {
        "id": f"evt_{uuid.uuid4().hex[:14]}",
        "event": event_name,
        "payload": {
            "payment": {
                "entity": {
                    "id": payment_id,
                    "order_id": razorpay_order_id,
                    "amount": 10000,
                    "currency": "INR",
                    "status": "captured" if event_name == "payment.captured" else "failed",
                }
            }
        },
    }


def _post_webhook(client, secret: str, event: Dict[str, Any]):
    body = json.dumps(event)
    return client.post(
        WEBHOOK_PATH,
        content=body,
        headers={
            "Content-Type": "application/json",
            "x-razorpay-signature": _sign(body, secret),
        },
    )


# --------------------------------------------------------------------- #
# 1. Static — order-not-found path must NOT blanket-return 200
# --------------------------------------------------------------------- #

def test_order_not_found_branch_distinguishes_db_error(repo_root: Path) -> None:
    """O-7 (static): The order-not-found branch must check whether the
    error is a missing-order (404 → return 200) or a DB error
    (PGRST error → return 503).

    The bug: a single `if (fetchError || !order) return 200` covers both
    cases. After the fix, the branch should:
        if (!order && !fetchError)  return 200;  // genuinely missing
        if (fetchError)              return 503;  // transient DB error

    We detect the bug by checking that there is NO separate `fetchError`
    branch that returns 503 (or other 5xx) — meaning the route conflatues
    the two cases.
    """
    webhook_route = (
        repo_root
        / "apps" / "os-gateway"
        / "src" / "app" / "api" / "orders" / "webhook" / "route.ts"
    )
    assert webhook_route.is_file(), f"Webhook route not found: {webhook_route}"
    src = webhook_route.read_text(encoding="utf-8")

    # Strip comments to avoid false positives from explanatory comments.
    cleaned = re.sub(r"//.*$", "", src, flags=re.MULTILINE)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    # Bug signature: `if (fetchError || !order)` returns 200-style response
    # without separately handling fetchError.
    has_bug_pattern = bool(
        re.search(
            r"if\s*\(\s*fetchError\s*\|\|\s*!order\b",
            cleaned,
        )
    )

    # Fix signature: there is a separate `if (fetchError)` branch that
    # returns 5xx.
    has_separate_fetch_error_branch = bool(
        re.search(
            r"if\s*\(\s*fetchError\s*\)\s*\{[^}]*status:\s*50[0-9]",
            cleaned,
            re.DOTALL,
        )
    )

    assert not (has_bug_pattern and not has_separate_fetch_error_branch), (
        "O-7 BYPASS: The webhook route has `if (fetchError || !order)` "
        "returning 200 — this conflates a genuinely-missing order "
        "(permanent, return 200) with a transient DB error during the "
        "SELECT (should return 503). On DB error, Razorpay will not retry "
        "and the customer's payment.captured event is silently dropped."
    )


def test_dlq_writes_on_internal_error(repo_root: Path) -> None:
    """O-7 (static): The catch block must persist failed events to the
    `webhook_dead_letter` table so they can be replayed manually. And the
    catch block must return HTTP 503 (not 200) so Razorpay retries.
    """
    webhook_route = (
        repo_root
        / "apps" / "os-gateway"
        / "src" / "app" / "api" / "orders" / "webhook" / "route.ts"
    )
    src = webhook_route.read_text(encoding="utf-8")
    cleaned = re.sub(r"//.*$", "", src, flags=re.MULTILINE)
    cleaned = re.sub(r"/\*.*?\*/", "", cleaned, flags=re.DOTALL)

    has_dlq_insert = "webhook_dead_letter" in cleaned and ".insert(" in cleaned
    assert has_dlq_insert, (
        "O-7 BYPASS: The webhook catch block does not insert into "
        "webhook_dead_letter. Failed events are not recoverable."
    )

    # The catch block must return 503 (not 200). We look for `status: 503`
    # anywhere in the file. The only legitimate use of 503 in this route
    # is the catch-block return — there are no other 503 returns.
    has_503 = bool(re.search(r"status:\s*503", cleaned))
    assert has_503, (
        "O-7 BYPASS: The webhook route does not return HTTP 503 anywhere. "
        "Razorpay will not retry transient failures — the customer's "
        "payment.captured event is silently dropped."
    )


# --------------------------------------------------------------------- #
# 2. Behavioral — order genuinely missing → 200
# --------------------------------------------------------------------- #

def test_webhook_for_missing_order_returns_200(
    api_client, webhook_secret: str
) -> None:
    """O-7: A webhook for an order that genuinely does not exist in the
    DB (404) must return 200 so Razorpay stops retrying.

    This is the legitimate "permanent error" path — the order was never
    created on our side, so re-delivering the event will not help.
    """
    event = _build_event("payment.captured", f"order_{uuid.uuid4().hex[:14]}")
    response = _post_webhook(api_client, webhook_secret, event)

    assert response.status_code == 200, (
        f"O-7 REGRESSION: A webhook for a genuinely-missing order returned "
        f"{response.status_code} (expected 200). If the gateway returns "
        f"5xx for permanent errors, Razorpay will retry forever and waste "
        f"both sides' quota."
    )


def test_webhook_for_missing_order_does_not_create_dlq_entry(
    api_client, real_postgres: str, webhook_secret: str
) -> None:
    """O-7: A webhook for a genuinely-missing order must NOT create a DLQ
    entry (otherwise the DLQ grows with non-replayable noise).
    """
    import psycopg2

    event = _build_event("payment.captured", f"order_{uuid.uuid4().hex[:14]}")
    event_id = event["id"]

    response = _post_webhook(api_client, webhook_secret, event)
    assert response.status_code == 200

    conn = psycopg2.connect(real_postgres)
    conn.autocommit = True
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT count(*) FROM webhook_dead_letter WHERE event_id = %s",
            (event_id,),
        )
        count = cur.fetchone()[0]
        cur.close()
    finally:
        conn.close()

    assert count == 0, (
        f"O-7 REGRESSION: A webhook for a genuinely-missing order created "
        f"{count} DLQ entries. The DLQ should only hold TRANSIENT failures, "
        f"not permanent 404s."
    )


# --------------------------------------------------------------------- #
# 3. Behavioral — transient DB error → 503
# --------------------------------------------------------------------- #

def test_webhook_returns_503_on_db_error(
    api_client, real_postgres: str, webhook_secret: str
) -> None:
    """O-7: A webhook that hits a DB error during the SELECT must return
    503 (not 200) so Razorpay retries.

    We simulate the transient DB error by inserting a real Razorpay order
    id, then revoking permissions on the orders table so the SELECT
    raises. After the test, we restore permissions and delete the test
    order.
    """
    import psycopg2

    test_order_id = f"order_{uuid.uuid4().hex[:14]}"
    test_payment_id = f"pay_{uuid.uuid4().hex[:14]}"

    # Insert a real order so the SELECT path is exercised.
    conn = psycopg2.connect(real_postgres)
    conn.autocommit = True
    try:
        cur = conn.cursor()
        # Insert minimal orders row (other columns have defaults).
        cur.execute(
            "INSERT INTO orders (razorpay_order_id, payment_status, total_amount, "
            "farmer_tip, payment_method) VALUES (%s, 'PENDING', 100, 0, 'RAZORPAY')",
            (test_order_id,),
        )
        conn.commit()
    finally:
        conn.close()

    event = _build_event(
        "payment.captured",
        test_order_id,
        razorpay_payment_id=test_payment_id,
    )

    # Revoke SELECT on orders from PUBLIC to simulate a DB error.
    # We grant back after the request to restore the fixture.
    conn = psycopg2.connect(real_postgres)
    conn.autocommit = True
    try:
        cur = conn.cursor()
        cur.execute("REVOKE SELECT ON orders FROM PUBLIC;")
        cur.execute("REVOKE SELECT ON orders FROM anon;")
        cur.execute("REVOKE SELECT ON orders FROM authenticated;")
        conn.commit()
    finally:
        conn.close()

    try:
        response = _post_webhook(api_client, webhook_secret, event)
    finally:
        # Restore permissions and clean up the test row.
        conn = psycopg2.connect(real_postgres)
        conn.autocommit = True
        try:
            cur = conn.cursor()
            cur.execute("GRANT SELECT ON orders TO PUBLIC;")
            cur.execute("GRANT SELECT ON orders TO anon;")
            cur.execute("GRANT SELECT ON orders TO authenticated;")
            cur.execute("DELETE FROM orders WHERE razorpay_order_id = %s", (test_order_id,))
            cur.execute("DELETE FROM webhook_dead_letter WHERE event_id = %s", (event["id"],))
            cur.close()
        finally:
            conn.close()

    assert response.status_code == 503, (
        f"O-7 BYPASS: A webhook that hit a DB error during the SELECT "
        f"returned {response.status_code} (expected 503). The handler is "
        f"silently dropping the customer's payment.captured event — "
        f"Razorpay will not retry because the gateway already returned 200. "
        f"The order will be stuck in PENDING forever."
    )


def test_dlq_entry_created_on_transient_error(
    api_client, real_postgres: str, webhook_secret: str
) -> None:
    """O-7: A transient failure must create a DLQ entry so it can be
    replayed manually if Razorpay gives up.
    """
    import psycopg2

    test_order_id = f"order_{uuid.uuid4().hex[:14]}"
    event = _build_event("payment.captured", test_order_id)
    event_id = event["id"]

    # Revoke SELECT on webhook_events so the idempotency insert fails.
    conn = psycopg2.connect(real_postgres)
    conn.autocommit = True
    try:
        cur = conn.cursor()
        cur.execute("REVOKE INSERT ON webhook_events FROM PUBLIC;")
        cur.execute("REVOKE INSERT ON webhook_events FROM anon;")
        cur.execute("REVOKE INSERT ON webhook_events FROM authenticated;")
        conn.commit()
    finally:
        conn.close()

    try:
        _post_webhook(api_client, webhook_secret, event)
    finally:
        conn = psycopg2.connect(real_postgres)
        conn.autocommit = True
        try:
            cur = conn.cursor()
            cur.execute("GRANT INSERT ON webhook_events TO PUBLIC;")
            cur.execute("GRANT INSERT ON webhook_events TO anon;")
            cur.execute("GRANT INSERT ON webhook_events TO authenticated;")
            cur.execute("DELETE FROM webhook_dead_letter WHERE event_id = %s", (event_id,))
            cur.close()
        finally:
            conn.close()

    # Verify a DLQ entry was created (we delete it AFTER checking).
    conn = psycopg2.connect(real_postgres)
    conn.autocommit = True
    try:
        cur = conn.cursor()
        cur.execute(
            "SELECT count(*) FROM webhook_dead_letter WHERE event_id = %s",
            (event_id,),
        )
        count = cur.fetchone()[0]
        cur.close()
    finally:
        conn.close()

    assert count >= 1, (
        f"O-7 BYPASS: A transient failure did NOT create a webhook_dead_letter "
        f"entry. The event is permanently lost — there is no way to replay it "
        f"manually if Razorpay gives up retrying."
    )


# --------------------------------------------------------------------- #
# 4. Behavioral — signature verification (negative control)
# --------------------------------------------------------------------- #

def test_webhook_with_bad_signature_returns_403(
    api_client, webhook_secret: str
) -> None:
    """O-7 negative control: A webhook with a bad signature must return
    403 (not 200, not 503). This guards against an over-fix that disables
    signature verification.
    """
    event = _build_event("payment.captured", f"order_{uuid.uuid4().hex[:14]}")
    body = json.dumps(event)
    bad_signature = "0" * 64

    response = api_client.post(
        WEBHOOK_PATH,
        content=body,
        headers={
            "Content-Type": "application/json",
            "x-razorpay-signature": bad_signature,
        },
    )
    assert response.status_code == 403, (
        f"O-7 REGRESSION: A webhook with a forged signature returned "
        f"{response.status_code} (expected 403). Signature verification is "
        f"broken — an attacker could inject forged payment events."
    )
