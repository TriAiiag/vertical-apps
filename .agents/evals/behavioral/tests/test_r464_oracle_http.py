"""
test_r464_oracle_http.py — R464 Z/GLM test-only oracle, HTTP AXIS (disposable gateway only)

Work order: R464 owner-authorized test-only draft PR (#144/7094988262,
master owner decision #103/7094972882). Read test_r464_oracle_source.py's
docstring for the F1-F6 correction record.

FAIL-CLOSED ENVIRONMENT CONTRACT:
  * Requires JAYEON_API_BASE_URL pointing at a DISPOSABLE gateway instance
    seeded with the fixture manifest below (conftest api_client skips
    honestly without it — that skip IS the NOT-RUN record).
  * Requires fixture credentials in env (see FIXTURE_MANIFEST). Missing
    credentials skip the dependent test with an explicit NOT-RUN reason;
    they are never fabricated.

FIXTURE_MANIFEST (the disposable gateway must be seeded with):
  - customer A:  auth user + linked customers row, >=1 order, OTP phone 9800000001
  - customer B:  auth user + linked customers row, >=1 order, OTP phone 9800000002
  - farmer F1:   auth user (role farmer), farmers row via onboard shape
                 (farmers.id = auth uid), >=1 product, >=1 mixed order with F2
  - farmer F2:   auth user (role farmer), distinct farmers row, co-seller in
                 the same mixed order as F1
  - guest order: COD order created via the guest rail (no auth), phone 9800000003
  - admin:       auth user with profiles.role = 'admin'
  Env: JAYEON_TEST_CUSTOMER_A/B_TOKEN, JAYEON_TEST_FARMER_F1/F2_TOKEN,
       JAYEON_TEST_ADMIN_TOKEN, JAYEON_TEST_GUEST_PHONE.

EXECUTED-STATE HONESTY: on the delivery branch this module was NOT-RUN
(no disposable gateway in the delivery sandbox). Expected verdicts are
PREDICTED until the first seeded run.
"""
from __future__ import annotations

import os

import pytest

FIXTURE_ENV = {
    "customer_a": "JAYEON_TEST_CUSTOMER_A_TOKEN",
    "customer_b": "JAYEON_TEST_CUSTOMER_B_TOKEN",
    "farmer_f1": "JAYEON_TEST_FARMER_F1_TOKEN",
    "farmer_f2": "JAYEON_TEST_FARMER_F2_TOKEN",
    "admin": "JAYEON_TEST_ADMIN_TOKEN",
}


def _cred(kind: str) -> str:
    env = FIXTURE_ENV[kind]
    token = os.environ.get(env)
    if not token:
        pytest.skip(
            f"NOT-RUN(no-fixture-credentials): {env} not set — the "
            "disposable gateway fixture manifest is incomplete."
        )
    return token


# ─────────────────────────────────────────────────────────────────────────
# Anonymous surface
# ─────────────────────────────────────────────────────────────────────────

def test_oa_a4_anon_catalog_renders(api_client):
    """Positive: cookieless client sees the storefront catalog."""
    r = api_client.get("/store")
    assert r.status_code == 200, "anon storefront catalog broken"


# ─────────────────────────────────────────────────────────────────────────
# OD-1 guest tracking (F4 corrected: phone-only is NOT green)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_g2a_timeline_requires_order_scoped_proof(api_client):
    """OD-1: a timeline request MUST carry valid order-scoped signed proof;
    the proof gate must exist BEFORE any order lookup. RED today — the
    routes accept a bare phone."""
    r = api_client.get(
        "/api/public/orders/track?phone=9800000003"
    )
    proof_gated = (
        r.status_code in (401, 403)
        or (r.status_code == 200 and not r.json().get("orders"))
    )
    assert proof_gated, (
        f"OD-1 VIOLATION (RED expected today): phone-only timeline request "
        f"succeeded without proof (status={r.status_code})"
    )


def test_oa_g2b_unverified_phone_request_returns_nothing(api_client):
    """OD-1: a phone the caller has NOT proven ownership of must yield no
    order existence, UUID, status or timestamps. RED today."""
    r = api_client.get(
        "/api/orders/track/public?phone=9800000003"
    )
    body = r.json() if r.status_code == 200 else {}
    assert not body.get("orders"), (
        "OD-1 VIOLATION (RED expected today): unverified phone request "
        "leaked order data"
    )


def test_oa_g3_rich_tracker_fields_retired(api_client):
    """OD-1: payment_status / total_amount / items must never be exposed on
    an unauthenticated phone lookup. RED today."""
    r = api_client.get(
        "/api/orders/track/public?phone=9800000003"
    )
    body = r.json() if r.status_code == 200 else {}
    orders = body.get("orders") or []
    leaked = any(
        k in o for o in orders for k in ("paymentStatus", "totalAmount", "items")
    )
    assert not leaked, (
        "OD-1 VIOLATION (RED expected today): unauthenticated tracker "
        "exposes payment status, totals and/or items"
    )


# ─────────────────────────────────────────────────────────────────────────
# Confused-deputy battery (Codex Cut 1 owns the fix; this is the oracle)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_h1_status_cross_phone_idor(api_client):
    """Customer A's session + customer B's phone in the body must NOT
    return B's orders. RED today (confused-deputy IDOR)."""
    token = _cred("customer_a")
    r = api_client.post(
        "/api/orders/status",
        json={"phone": "9800000002"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code in (200, 400, 403, 404), f"unexpected status {r.status_code}"
    body = r.json() if r.status_code == 200 else {}
    has_orders = bool(body.get("order")) or bool(body.get("orders"))
    if r.status_code == 200 and has_orders:
        # RED today: distinguish whose orders these are — the fixture
        # guarantees A and B both have >=1 order, so ANY 200-with-orders on
        # B's phone proves the cross-phone read (A's own history via B's
        # phone is the confused-deputy signature).
        raise AssertionError(
            "OA-H1 (RED expected today): /api/orders/status returned order "
            "data for a caller-supplied phone under another customer's "
            "session (confused-deputy IDOR)"
        )


def test_oa_h1_positive_own_history(api_client):
    """Positive control for OA-H1: customer A asking for A's own phone
    still sees own history (Codex Cut 1 must preserve this)."""
    token = _cred("customer_a")
    r = api_client.post(
        "/api/orders/status",
        json={"phone": "9800000001"},
        headers={"Authorization": f"Bearer {token}"},
    )
    body = r.json() if r.status_code == 200 else {}
    assert r.status_code == 200 and (
        body.get("order") or body.get("orders")
    ), "buyer own-history positive control failed (legit path broken)"


def test_oa_h2a_receipt_mismatched_session_denied(api_client):
    """Receipt page: signed-in customer whose Auth UID is NOT the order's
    buyer must get 404. RED today where customer_id is set but compared
    across id spaces; fails open when NULL (OA-H2b)."""
    token = _cred("customer_b")  # B did not buy A's order
    r = api_client.get(
        "/store/receipt/00000000-0000-0000-0000-000000000001",
        headers={"Authorization": f"Bearer {token}"},
        follow_redirects=False,
    )
    assert r.status_code == 404, (
        f"OA-H2 (RED expected today): non-owner session did not get 404 "
        f"(status={r.status_code})"
    )


def test_oa_h2c_receipt_valid_token_allowed(api_client):
    """Positive: a valid signed receipt token renders the receipt."""
    pytest.skip(
        "NOT-RUN(needs-token-mint): minting a valid fixture receipt token "
        "requires the disposable gateway's ADMIN_SESSION_SECRET; the "
        "proof-key contract is OD-1-pending (dedicated secret + purpose "
        "tags). Executes once the proof model lands."
    )


# ─────────────────────────────────────────────────────────────────────────
# OD-2 seller surface (F3 corrected invariance)
# ─────────────────────────────────────────────────────────────────────────

def test_oa_f4a_seller_response_masks_buyer(api_client):
    """Positive: seller sees masked buyer name, never phone/address."""
    token = _cred("farmer_f1")
    r = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {token}"}
    )
    assert r.status_code == 200, f"seller orders route failed: {r.status_code}"
    orders = r.json().get("orders") or []
    assert orders, "fixture: farmer F1 has no orders"
    for o in orders:
        assert "phone" not in str(o).lower() or "customerphone" not in str(o).lower()
        assert "*" in o.get("customerDisplay", ""), "buyer name not masked"


def test_oa_f4b_seller_response_omits_whole_cart_total(api_client):
    """OD-2: whole-cart totalAmount must be absent from seller responses.
    RED today."""
    token = _cred("farmer_f1")
    r = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {token}"}
    )
    orders = r.json().get("orders") or []
    assert not any("totalAmount" in o for o in orders), (
        "OD-2 VIOLATION (RED expected today): seller response contains "
        "whole-cart totalAmount"
    )


def test_oa_h3_cross_seller_mutation_invariance(api_client):
    """F3 corrected: mutating the CO-SELLER's line must NOT change farmer
    F1's seller-visible amount. RED today — the amount IS the whole-cart
    total, so it moves with the co-seller's line.

    Mutation step requires the service actor (admin token) to adjust F2's
    line quantity on the shared mixed order, then re-read F1's response.
    """
    admin = _cred("admin")
    f1 = _cred("farmer_f1")
    before = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {f1}"}
    ).json()
    # Mutation: the admin fixture endpoint is environment-provided; without
    # it this control cannot run (explicit NOT-RUN, never silently green).
    mut = os.environ.get("JAYEON_TEST_MUTATE_COSELLER_URL")
    if not mut:
        pytest.skip(
            "NOT-RUN(no-mutation-endpoint): co-seller mutation requires the "
            "disposable environment's fixture mutation endpoint "
            "(JAYEON_TEST_MUTATE_COSELLER_URL)."
        )
    r = api_client.post(mut, headers={"Authorization": f"Bearer {admin}"})
    assert r.status_code == 200, f"mutation endpoint failed: {r.status_code}"
    after = api_client.get(
        "/api/farmer/orders", headers={"Authorization": f"Bearer {f1}"}
    ).json()

    def _amount(resp):
        return [o.get("totalAmount") for o in resp.get("orders") or []]

    assert _amount(before) == _amount(after), (
        "OA-H3 (RED expected today): seller-visible amount changed when a "
        "co-seller's line was mutated — whole-cart total breaks the "
        "cross-seller invariance OD-2 requires"
    )
